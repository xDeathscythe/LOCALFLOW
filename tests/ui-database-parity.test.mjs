// The last database abilities, clicked through in the built interface: mentions in cells, dropping text and files,
// the archive, reactions and comments, wiki views, suggested properties, sub-item filter scope, nested timeline,
// a custom view, the map, and the smaller abilities that had no test of their own (filters by type, computed
// properties, visibility switches, formulas in buttons, rich formula results).
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openApp } from './ui-harness.mjs';
import { day, seed } from './ui-database-fixture.mjs';

const theme = process.argv.includes('--light') ? 'light' : 'dark', shots = process.env.SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const app = await openApp({ theme, viewport: { width: 1500, height: 900 } }), { page } = app; page.setDefaultTimeout(6000);
const db = await seed(app, { rows: 12 }), id = db.tasks.id, read = async row => (await app.call('notes-databaseRow', { id, rowId: db.ids[row] })).rows[0].values, meta = async () => (await app.call('notes-databasePage', { id, metadataOnly: true })).database, view = async name => (await meta()).views.find(value => value.name === name), notes = db.notes;
const until = async (check, text) => { let last; for (let i = 0; i < 80; i++) { try { if (await check()) return; } catch (error) { last = error; } await page.waitForTimeout(60); } await page.screenshot({ path: process.env.SHOT || 'ui-database-parity-fail.png' }).catch(() => {}); assert.fail(`${text}${last ? `: ${last.message}` : ''}`); };
const panel = page.locator('.dbPanel'), item = (name, role = 'menuitem') => page.getByRole(role, { name, exact: true }), choose = async (label, option, root = page) => { await root.getByRole('button', { name: label, exact: true }).last().click(); await page.getByRole('menuitemcheckbox', { name: option, exact: true }).click(); };
const settings = async pane => { if (!(await panel.count())) await page.getByRole('button', { name: 'Database actions' }).click(); while (await panel.getByRole('button', { name: 'Back' }).count()) await panel.getByRole('button', { name: 'Back' }).click(); if (pane) await panel.getByRole('button', { name: pane }).click(); }, close = async () => { if (await panel.count()) await panel.getByRole('button', { name: /^Close/ }).click(); };
const cell = (row, key) => page.locator(`.dbGridRow[data-row="${db.ids[row]}"] [data-property="${key}"]`), rows = () => page.locator('.dbGridRow').count(), shot = async name => { if (shots) await page.screenshot({ path: join(shots, `${theme}-${name}.png`) }); };
const rowMenu = async row => { await cell(row, 'title').hover(); await page.locator(`.dbGridRow[data-row="${db.ids[row]}"] .dbHandle`).click(); };
const total = async (filter, more = {}) => (await app.call('notes-databasePage', { id, view: { filter, ...more } })).total;
try {
  await db.open(); await db.view('All');

  // ---- mentions of pages, people and dates inside the text of a cell
  await cell(1, 'notes').dblclick(); const field = page.getByRole('textbox', { name: 'Remarks', exact: true }); await field.waitFor(); await page.keyboard.type('Ask @Greenh');
  await page.getByRole('listbox', { name: 'Mention' }).waitFor(); await page.getByRole('option', { name: 'Greenhouse' }).waitFor(); await page.keyboard.press('Enter'); await page.keyboard.type('about it @tomorrow'); await page.getByRole('option', { name: /Tomorrow|2026|2027/ }).first().waitFor(); await page.keyboard.press('Enter');
  await page.keyboard.type('with @Mira'); await page.getByRole('option', { name: 'Mira Test' }).click(); await page.keyboard.press('Enter');
  await until(async () => { const parts = (await read(1)).notes?.rich || []; return parts.some(part => part.mention?.page === db.projectIds[1]) && parts.some(part => part.mention?.date === day(1)) && parts.some(part => part.mention?.person === 'Mira Test'); }, 'a page, a date and a person are mentioned');
  await until(async () => await cell(1, 'notes').locator('.dbMention').count() === 3, 'mentions are shown in the cell'); assert.match(await cell(1, 'notes').innerText(), /Greenhouse/); await shot('mentions');
  await cell(1, 'notes').locator('.dbMention[data-kind=page]').click(); await page.getByText('€900.00').first().waitFor(); await page.getByRole('button', { name: 'Close', exact: true }).first().click();
  await db.open(); await db.view('All');

  // ---- dropping text blocks and files makes rows
  const before = (await app.call('notes-databasePage', { id })).total;
  await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/html', '<ul><li><p>Rake the leaves</p></li><li><p>Clean the pond</p></li></ul><p>Cut the hedge</p>'); data.setData('text/plain', 'Rake the leaves\nClean the pond\nCut the hedge'); const target = document.querySelector('.dbMain'); for (const type of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data })); });
  await until(async () => (await app.call('notes-databasePage', { id })).total === before + 3, 'three text blocks make three rows'); assert.equal((await app.call('notes-databasePage', { id, search: 'Clean the pond' })).total, 1);
  await page.evaluate(() => { const data = new DataTransfer(); data.items.add(new File(['made-up text'], 'Seed list.txt', { type: 'text/plain' })); document.querySelector('.dbMain').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); });
  await until(async () => { const found = (await app.call('notes-databasePage', { id, search: 'Seed list' })).rows[0]; return found?.values.files?.[0]?.name === 'Seed list.txt'; }, 'a dropped file makes a row with the file');

  // ---- archive apart from the trash: row menu, its own list, restore
  let count = -1; await until(async () => { const now = await rows(); if (now === count) return true; count = now; await page.waitForTimeout(400); return false; }, 'the rows are complete'); await rowMenu(2); await item('Archive').click(); await until(async () => await rows() === count - 1, 'an archived row leaves the view'); assert.equal((await app.call('notes-call', 'databaseArchived', { id })).length, 0, 'it is not in the trash');
  await settings(/^Database settings/); await panel.getByRole('button', { name: /^Archive/ }).click(); const archived = page.getByRole('list', { name: 'Archived rows' }); await archived.getByText('Order gravel').waitFor(); await shot('archive');
  await archived.getByRole('button', { name: 'Restore Order gravel' }).click(); await until(async () => await rows() === count, 'a row comes back from the archive'); await close();
  await page.locator(`.dbGridRow[data-row="${db.ids[3]}"] input[aria-label="Select row"]`).check(); await page.locator(`.dbGridRow[data-row="${db.ids[4]}"] input[aria-label="Select row"]`).check(); await page.getByRole('toolbar', { name: 'Selected rows' }).getByRole('button', { name: 'Archive' }).click();
  await until(async () => await rows() === count - 2, 'selected rows are archived together'); await page.locator('.dbToast').filter({ hasText: '2 rows archived' }).getByRole('button', { name: 'Undo' }).click(); await until(async () => await rows() === count, 'undo brings them back');

  // ---- comments on a property value and on a row, shown in cells
  await rowMenu(0); await item('Comment on property').click(); await page.getByRole('menuitem', { name: 'Priority', exact: true }).click(); const talk = page.getByRole('dialog', { name: 'Comments on Priority' }); await talk.waitFor();
  await talk.getByRole('textbox').first().fill('Is this really urgent?'); await page.keyboard.press('Enter'); await until(async () => (await app.call('notes-call', 'rowComments', { pageIds: [(await app.call('notes-databaseRow', { id, rowId: db.ids[0] })).rows[0].pageId] }))[(await app.call('notes-databaseRow', { id, rowId: db.ids[0] })).rows[0].pageId]?.properties.priority === 1, 'a comment on a property is saved'); await page.keyboard.press('Escape');
  await until(async () => await cell(0, 'priority').getByRole('button', { name: /^1 comment on Priority/ }).count(), 'the cell shows the comment'); await rowMenu(0); await item('Comment').click(); const rowTalk = page.getByRole('dialog', { name: 'Comments on this row' }); await rowTalk.getByRole('textbox').first().fill('Done next week'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  await until(async () => await cell(0, 'title').getByRole('button', { name: /^1 comment/ }).count(), 'the title cell shows the comment of the row'); await cell(0, 'priority').getByRole('button', { name: /^1 comment on Priority/ }).click(); await page.getByRole('dialog', { name: 'Comments on Priority' }).getByText('Is this really urgent?').waitFor(); await shot('comments'); await page.keyboard.press('Escape');
  await db.view('Board'); await until(async () => await page.locator(`.databaseCard[data-row="${db.ids[0]}"] .dbCommentMark`).count() >= 2, 'cards show comments of the row and of a value');

  // ---- reactions on feed posts
  await db.view('Feed'); const post = page.locator(`.dbFeed article[data-row="${db.ids[0]}"] .dbReactions`); await post.waitFor(); await post.scrollIntoViewIfNeeded(); await post.getByRole('button', { name: /^(Add reaction|React to this post)$/ }).click(); await page.getByRole('button', { name: 'React with 🎉' }).click();
  await until(async () => await post.getByRole('button', { name: '🎉 1' }).getAttribute('aria-pressed') === 'true', 'a post gets a reaction'); await shot('feed'); await post.getByRole('button', { name: '🎉 1' }).click(); await until(async () => !(await post.getByRole('button', { name: '🎉 1' }).count()), 'and loses it again');

  // ---- map: pins drawn on the built-in outline, zoom and pan, a card per pin
  await db.view('Places'); const map = page.getByRole('application', { name: /^Map of/ }); await map.waitFor(); await until(async () => await page.locator('.dbMapPin').count() >= 1, 'pins are drawn'); assert(await page.locator('.dbMapLand').getAttribute('d'));
  const transform = () => page.locator('.dbMap svg > g:not(.dbMapPin)').getAttribute('transform'), first = await transform(); await page.getByRole('button', { name: 'Zoom out' }).click(); await until(async () => await transform() !== first, 'zoom changes the map');
  const box = await map.boundingBox(), moved = await transform(); await page.mouse.move(box.x + 200, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 320, box.y + 260, { steps: 4 }); await page.mouse.up(); await until(async () => await transform() !== moved, 'dragging moves the map');
  await page.getByRole('button', { name: 'Show all places' }).click(); await until(async () => { if (await page.locator('.dbMapCard').count()) return true; await page.locator('.dbMapPin').first().click(); return false; }, 'a pin (three places at one spot zoom in first) shows its card'); assert.match(await page.locator('.dbMapCard').innerText(), /Old greenhouse/); await shot('map'); await page.getByRole('button', { name: 'Close place' }).click();
  await map.focus(); const keyed = await transform(); await page.keyboard.press('-'); await until(async () => await transform() !== keyed, 'the keyboard zooms');

  // ---- custom view: sandboxed code gets the rows and asks before it edits one
  await page.getByRole('button', { name: 'New database view' }).click(); await item('Custom').click(); await until(async () => (await meta()).views.some(value => value.type === 'custom'), 'a custom view is made');
  const frame = page.frameLocator('.dbCustom iframe'); await until(async () => /\d+ rows/.test(await frame.locator('#count').innerText({ timeout: 500 })), 'the code gets the rows'); await shot('custom');
  await settings(/^Layout/); const code = `<p id="state">waiting</p><script>localflow.onRows(({ rows }) => { const row = rows.find(row => row.text.Task === 'Fix the hose'); if (row && row.text.Status !== 'Done' && !window.asked) { window.asked = true; localflow.edit(row.id, { Status: 'Done' }).then(() => state.textContent = 'edited', error => state.textContent = error.message); } }); try { fetch('https://example.org/').then(() => state.dataset.net = 'yes', () => state.dataset.net = 'no'); } catch { state.dataset.net = 'no'; }</script>`;
  await panel.getByLabel('Code of the custom view').fill(code); await panel.getByRole('button', { name: 'Run' }).click(); await close();
  const ask = page.getByRole('alertdialog', { name: 'The view asks to edit a row' }); await ask.waitFor(); assert.match(await ask.innerText(), /Fix the hose[\s\S]*Status: Done/); assert.equal((await read(3)).status, 'Not started', 'nothing changes before it is allowed'); await shot('custom-ask');
  await ask.getByRole('button', { name: 'Allow', exact: true }).click(); await until(async () => (await read(3)).status === 'Done', 'an allowed edit is saved'); await until(async () => await frame.locator('#state').innerText() === 'edited', 'the code hears that it worked');
  await until(async () => await frame.locator('#state').getAttribute('data-net') === 'no', 'the code has no network');

  // ---- wiki: Owner, Verification and the views Home, All pages, Pages I own
  await settings(/^Database settings/); await panel.getByRole('button', { name: /^Turn into wiki/ }).click(); await until(async () => { const value = await meta(); return ['Home', 'All pages', 'Pages I own'].every(name => value.views.some(view => view.name === name)) && value.properties.some(property => property.name === 'Owner' && property.type === 'person'); }, 'the database becomes a wiki'); await close();
  const owner = (await meta()).properties.find(property => property.name === 'Owner').id; await app.call('notes-databasePatch', { id, revision: (await meta()).revision, rows: [{ id: db.ids[5], values: { [owner]: [{ id: 'me', name: 'Me' }] } }] });
  const mine = page.locator('.dbTabs').getByRole('tab', { name: 'Pages I own', exact: true });
  assert.equal(await mine.getAttribute('data-view'), (await meta()).views.find(item => item.name === 'Pages I own').id, 'the preview tab keeps its id when saved');
  await db.view('Pages I own'); await until(async () => await rows() === 1, 'Pages I own shows the pages of the person using this computer'); await db.view('Home'); await until(async () => await page.locator('.databaseCard').count() > 3, 'Home shows recent pages'); await shot('wiki');

  // ---- suggested properties when adding one
  await db.view('All'); await page.getByRole('button', { name: 'Add property' }).click(); const menu = page.getByRole('menu', { name: 'New property' }); await menu.getByText('Suggested').waitFor(); await menu.getByRole('menuitem', { name: /^Due date/ }).click();
  await until(async () => (await meta()).properties.some(property => property.name === 'Due date' && property.type === 'date'), 'a suggested property is added'); await page.keyboard.press('Escape');

  // ---- filters by type: every one shown filters the same as the store
  const rules = [['Tags', 'Is not empty'], ['When', 'Is within'], ['When', null, 'End date'], ['Ready'], ['Who', 'Is not empty'], ['Project', 'Is not empty'], ['Files', 'Is empty'], ['Double cost', '>'], ['Project budget', 'Is not empty'], ['Checked'], ['Place', 'Is not empty']];
  for (const [name, operator, part] of rules) {
    await settings(/^Filter/); await panel.getByRole('button', { name: 'Add filter rule' }).click(); await choose('Condition property', name, panel); if (operator) await choose('Condition operator', operator, panel); if (part) await choose('Condition date part', part, panel); if (operator === '>') { await panel.locator('input[aria-label="Condition value"]').fill('40'); await page.keyboard.press('Tab'); }
    await page.getByRole('button', { name: 'Save for this view' }).click(); await until(async () => (await view('All')).filter?.filters?.length === 1, `a filter on ${name} is saved`); const filter = (await view('All')).filter, expected = await total(filter);
    await until(async () => await rows() === expected, `${name} ${operator || part || ''}: ${expected} rows as in the store`); await panel.getByRole('button', { name: 'Condition actions' }).first().click(); await item('Delete').click(); await page.getByRole('button', { name: 'Save for this view' }).click(); await until(async () => !(await view('All')).filter?.filters?.length, 'the filter is removed');
  }
  await close();

  // ---- computed properties are shown and cannot be typed into; the ID has its prefix
  for (const key of ['made', 'edited', 'author']) { assert((await cell(0, key).innerText()).trim(), `${key} has a value`); await cell(0, key).dblclick(); assert.equal(await page.locator('.dbPopover').count(), 0, `${key} opens no editor`); await page.keyboard.press('Escape'); }
  assert.match(await cell(0, 'number').innerText(), /^GP-\d+$/);

  // ---- rich formula results, formulas inside button actions
  await app.call('notes-databasePatch', { id, revision: (await meta()).revision, properties: (await meta()).properties.map(property => property.id === 'double' ? { ...property, expression: 'style(prop("Task"), "b", "red")' } : property.id === 'finish' ? { ...property, actions: [{ type: 'edit_row', values: { cost: { kind: 'formula', expression: 'prop("Cost") + 100' } } }] } : property) });
  await until(async () => await cell(0, 'double').locator('.dbText-b.dbText-red').count(), 'a formula shows styled text'); const cost = (await read(0)).cost; await cell(0, 'finish').getByRole('button').click(); await until(async () => (await read(0)).cost === cost + 100, 'a button computes a value with a formula');

  // ---- view switches: page icons, open pages in
  await settings(/^Layout/); await panel.getByRole('switch', { name: 'Show page icon' }).click(); await until(async () => (await view('All')).showIcon === false, 'page icons are hidden'); await choose('Open pages in', 'Center peek', panel); await until(async () => (await view('All')).openIn === 'center', 'open pages in is saved'); await close();
  await cell(0, 'title').hover(); await cell(0, 'title').getByRole('button', { name: 'Open row page' }).click(); await until(async () => await page.locator('.dbPeek').getAttribute('data-mode') === 'center', 'a row opens in the middle'); await page.getByRole('button', { name: 'Close row' }).click();

  // ---- inside a page: text dropped on the database is not taken by the page editor; the title can be hidden
  const diary = await app.call('notes-create', { kind: 'note', label: 'Garden diary', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Before' }] }, { type: 'databaseEmbed', attrs: { id, label: 'Garden plan' } }] }, content: 'Before' });
  await page.locator('.notesPageTreeRow').filter({ hasText: 'Garden diary' }).first().click(); const embed = page.locator('.noteDatabaseEmbed'); await embed.locator('.dbGridRow').first().waitFor(); const inside = (await app.call('notes-databasePage', { id })).total;
  await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', 'Sweep the path'); document.querySelector('.noteDatabaseEmbed .dbMain').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); });
  await until(async () => (await app.call('notes-databasePage', { id })).total === inside + 1, 'text dropped on a database inside a page makes a row'); await page.waitForTimeout(500); assert(!/Sweep the path/.test(JSON.stringify((await app.call('notes-read', diary.id)).document || {})), 'the page editor does not take the drop');
  await settings(/^Layout/); await panel.getByRole('switch', { name: 'Show database title' }).click(); await until(async () => !(await embed.locator('.dbHeader').count()), 'the title of a database in a page is hidden'); await close();
  await db.open();

  // ---- sub-items: filter scope, and the timeline nests them
  await app.call('notes-call', 'databaseSubitems', { id, revision: (await meta()).revision, enabled: true }); const parent = (await meta()).subitems.parent; await app.call('notes-databasePatch', { id, revision: (await meta()).revision, rows: [{ id: db.ids[1], values: { [parent]: [db.ids[0]] } }] });
  await app.call('notes-databasePatch', { id, revision: (await meta()).revision, views: (await meta()).views.map(value => value.name === 'All' ? { ...value, filter: { operator: 'and', filters: [{ property: 'title', operator: 'contains', value: 'Water the' }] } } : value.name === 'Timeline' ? { ...value, timeline: { ...value.timeline, table: true } } : value) });
  await db.open(); await db.view('All'); await settings(/^Filter/); const scope = async (label, expected) => { await choose('Filter scope', label, panel); await until(async () => (await page.locator('.dbGridRow[data-row]').evaluateAll(list => list.map(row => row.dataset.row))).sort().join() === expected.map(row => db.ids[row]).sort().join(), `scope ${label}: rows ${expected}`); };
  assert.equal(await panel.getByRole('button', { name: 'Filter scope' }).innerText(), 'Parents and sub-items', 'the scope shows what the store does'); await scope('Parents', [9]); await scope('Sub-items', [1]); await scope('Parents and sub-items', [1, 9]); await close();
  await db.view('Timeline'); const line = row => page.locator(`.dbTimelineRow[data-row="${db.ids[row]}"]`); await line(1).waitFor(); const indent = async row => (await line(row).locator('.dbTimelineName > span').first().boundingBox()).width;
  await until(async () => await indent(1) > await indent(0), 'a sub-item is indented below its parent'); await line(0).getByRole('button', { name: 'Hide sub-items' }).click(); await until(async () => !(await line(1).count()), 'closing the parent hides its sub-items'); await line(0).getByRole('button', { name: 'Show sub-items' }).click(); await line(1).waitFor(); await shot('timeline');

  assert.deepEqual(app.errors.filter(error => !/meeting recorder|net::ERR|example\.org/.test(error)), []);
  console.log(`UI_DATABASE_PARITY_OK (${theme}): mentions, drops, archive, comments, reactions, map, custom view, wiki, suggestions, filters by type, computed values, rich formulas, view switches, sub-item scope, nested timeline`);
} catch (error) { await page.screenshot({ path: process.env.SHOT || 'ui-database-parity-fail.png' }).catch(() => {}); console.error(app.errors.slice(0, 5).join('\n')); throw error; } finally { await app.close(); }
