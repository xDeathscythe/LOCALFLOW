// Real work in databases, done the way a demanding person moving from another notes app does it, a step beyond
// ui-database-quality: every check here was a defect once. Run with --windows for the Windows form.
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openApp } from './ui-harness.mjs';
import { seed, day } from './ui-database-fixture.mjs';

const platform = process.argv.includes('--windows') ? 'windows' : 'mac', mod = platform === 'mac' ? 'Meta' : 'Control';
const app = await openApp({ platform, viewport: { width: 1400, height: 880 } }), { page } = app, files = mkdtempSync(join(tmpdir(), 'localflow-work-'));
const until = async (check, text) => { let last; for (let i = 0; i < 120; i++) { try { if (await check()) return; } catch (error) { last = error; } await page.waitForTimeout(60); } await page.screenshot({ path: process.env.SHOT || 'ui-database-work-fail.png' }).catch(() => {}); assert.fail(`${text}${last ? `: ${last.message}` : ''}`); };
const tree = async () => { const result = await app.call('notes-list'); return Array.isArray(result) ? result : result.items; };
const rows = async id => (await app.call('notes-databasePage', { id, limit: 1000 })).rows, meta = async id => (await app.call('notes-databasePage', { id, metadataOnly: true })).database;
const paste = (data, target = page) => target.evaluate(data => { const transfer = new DataTransfer(); for (const [type, value] of Object.entries(data)) transfer.setData(type, value); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })); }, data);
const newDatabase = async name => {
  await page.keyboard.press(`${mod}+k`); await page.getByRole('dialog').waitFor(); await page.keyboard.type('New database'); await page.keyboard.press('Enter');
  await until(async () => ['Untitled', 'New database'].includes(await page.getByLabel('Database title').inputValue()), 'a new database opens');
  await page.getByLabel('Database title').fill(name); await page.getByLabel('Database title').press('Enter'); await page.locator('button').filter({ hasText: 'Empty table' }).first().click();
  await until(async () => (await tree()).some(note => note.label === name), `${name} is named`); return (await tree()).find(note => note.label === name);
};
const addProperty = async (name, type) => { await page.getByRole('button', { name: 'Add property' }).click(); await page.getByPlaceholder('Property name').fill(name); await page.getByPlaceholder('Search types…').fill(type); await page.keyboard.press('Enter'); };
try {
  await app.section('notes'); await page.locator('.notesTreePane').waitFor();

  // A small CRM from zero. The name typed into a new row stays when Escape ends the typing, also while the row is being made.
  const companies = await newDatabase('Companies'); await page.locator('.dbNewRow').getByRole('button', { name: 'New row' }).click();
  await page.keyboard.type('Acme Test'); await page.keyboard.press('Enter'); await page.keyboard.type('Globex Test'); await page.keyboard.press('Enter'); await page.keyboard.type('Initech Test'); await page.keyboard.press('Escape');
  const names = async id => (await rows(id)).map(row => row.values.title).sort().join(' | ');
  await until(async () => await names(companies.id) === 'Acme Test | Globex Test | Initech Test', 'Escape keeps the typed name of a new row');
  await page.locator('.dbNewRow').getByRole('button', { name: 'New row' }).click(); await page.keyboard.press('Escape');
  await page.waitForTimeout(400); await until(async () => (await rows(companies.id)).length === 3, 'an empty new row still goes with Escape');
  const deals = await newDatabase('Deals'); await addProperty('Company', 'relation'); await page.getByRole('button', { name: 'Relation database' }).click(); await page.getByRole('menuitemcheckbox', { name: 'Companies' }).click();
  await page.getByRole('switch', { name: /Show in both databases/ }).click(); await until(async () => (await meta(companies.id)).properties.some(property => property.type === 'relation'), 'the relation is two-way');
  await page.getByRole('button', { name: 'Close edit property' }).click(); await addProperty('Amount', 'number'); await page.keyboard.press('Escape');
  await page.locator('.dbNewRow').getByRole('button', { name: 'New row' }).click(); await page.keyboard.type('Big deal'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.keyboard.type('Acme'); await page.getByRole('menuitem', { name: 'Acme Test' }).or(page.getByRole('option', { name: 'Acme Test' })).first().waitFor(); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  await page.keyboard.press('Tab'); await page.keyboard.type('1200'); await page.keyboard.press('Enter'); await until(async () => (await rows(deals.id))[0]?.values[(await meta(deals.id)).properties.find(property => property.name === 'Amount').id] === 1200, 'the deal has its amount');
  // A sum is written like the numbers it adds: 1200 and 1200.5, not 1,200.50.
  const amount = (await meta(deals.id)).properties.find(property => property.name === 'Amount').id; await page.locator('.dbNewRow').getByRole('button', { name: 'New row' }).click(); await page.keyboard.type('Small deal'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.type('0.5'); await page.keyboard.press('Enter');
  await page.locator('.dbGridHead [role=columnheader]').filter({ hasText: 'Amount' }).first().click(); await page.getByRole('menuitem', { name: /^Calculate/ }).click(); await page.getByRole('menuitemcheckbox', { name: 'Sum' }).click();
  await until(async () => (await page.locator('.dbGridFoot').innerText()).includes('1200.5'), 'the sum looks like its numbers'); assert(amount);
  // A rollup that is not set up yet leaves its cells empty instead of "Error", and takes the only relation by itself.
  await page.locator('.notesPageTreeRow').filter({ hasText: 'Companies' }).first().click(); await page.waitForSelector('.dbGridRow'); await addProperty('Pipeline', 'rollup');
  await until(async () => (await meta(companies.id)).properties.find(property => property.name === 'Pipeline')?.relation, 'the rollup reads the only relation');
  assert.equal(await page.locator('.dbValueError').count(), 0, 'an unfinished rollup shows no error');
  await page.getByRole('button', { name: 'Rollup property' }).click(); await page.getByRole('menuitemcheckbox', { name: 'Amount' }).click(); await page.getByRole('button', { name: 'Rollup calculation' }).click(); await page.getByRole('menuitemcheckbox', { name: 'Sum' }).click(); await page.getByRole('button', { name: 'Close edit property' }).click();
  // A sum lines up on the right like the numbers it adds.
  const pipeline = (await meta(companies.id)).properties.find(property => property.name === 'Pipeline').id, sum = page.locator(`.dbGridRow [data-property="${pipeline}"]`).filter({ hasText: '1200' }).first();
  await until(async () => await sum.locator('.dbCellValue').evaluate(element => getComputedStyle(element).textAlign) === 'right', 'a rollup sum is right-aligned');

  // Lines pasted from a spreadsheet: many new rows in one write, one step to undo and redo.
  const db = await seed(app, { rows: 6 }), id = db.tasks.id; await db.open(); await db.view('All');
  const cell = (row, key) => page.locator(`.dbGridRow[data-row="${db.ids[row]}"] [data-property="${key}"]`), read = async row => (await app.call('notes-databaseRow', { id, rowId: db.ids[row] })).rows[0].values;
  await cell(0, 'title').click(); await page.keyboard.press('Escape');
  const lines = Array.from({ length: 300 }, (_, index) => [`Pasted ${index}`, ['Done', 'In progress'][index % 2], ['High', 'Low', 'Urgent'][index % 3]].join('\t')).join('\n');
  let started = Date.now(); await paste({ 'text/plain': lines }); await until(async () => (await rows(id)).length === 300, '300 pasted lines are rows'); const pasted = Date.now() - started;
  assert(pasted < 3000, `pasting 300 lines took ${pasted} ms`); assert((await meta(id)).properties.find(property => property.id === 'priority').options.some(option => option.name === 'Urgent'), 'a new option is made');
  await page.keyboard.press(`${mod}+z`); await until(async () => { const now = await rows(id); return now.length === 6 && now[0].values.title === 'Turn the compost'; }, 'one undo takes the whole paste back');
  await page.keyboard.press(`${mod}+Shift+z`); await until(async () => { const now = await rows(id); return now.length === 300 && now[0].values.title === 'Pasted 0'; }, 'and redo brings it again');
  await page.keyboard.press(`${mod}+z`); await until(async () => (await rows(id)).length === 6, 'undo once more');
  // A table copied from a web page or a document arrives as HTML without tabs; copied cells go out as an HTML table as well.
  await cell(1, 'title').click(); await page.keyboard.press('Escape');
  await paste({ 'text/plain': 'Rake the leaves Done', 'text/html': '<table><tr><td>Rake the leaves</td><td>Done</td></tr></table>' }); await until(async () => (await read(1)).title === 'Rake the leaves' && (await read(1)).status === 'Done', 'an HTML table is pasted cell by cell');
  await until(async () => /Rake the leaves/.test(await cell(1, 'title').innerText()), 'and shown');
  await page.keyboard.press('Shift+ArrowRight'); const copied = await page.evaluate(() => { const transfer = new DataTransfer(); document.activeElement.dispatchEvent(new ClipboardEvent('copy', { clipboardData: transfer, bubbles: true, cancelable: true })); return { plain: transfer.getData('text/plain'), html: transfer.getData('text/html') }; });
  assert.equal(copied.plain, 'Rake the leaves\tDone'); assert.match(copied.html, /<table><tr><td>Rake the leaves<\/td><td>Done<\/td><\/tr><\/table>/);
  await page.keyboard.press(`${mod}+z`); await until(async () => (await read(1)).title === 'Water the seedlings', 'the pasted HTML is undone');

  // Merging a CSV file is one step to undo: new rows go, updated values come back, the new column goes; redo brings all.
  const csv = join(files, 'merge.csv'); writeFileSync(csv, 'Task,Cost,Owner\nTurn the compost,99,Ana Test\nBrand new task,5,Bo Test\n');
  await page.getByRole('button', { name: 'Database actions' }).click(); await page.locator('.dbPanel').getByRole('button', { name: 'Database settings' }).click(); await page.getByRole('button', { name: /Merge with CSV/ }).click();
  await page.getByLabel('CSV file').setInputFiles(csv); await page.getByRole('button', { name: 'Match rows by' }).click(); await page.getByRole('menuitemcheckbox', { name: 'Task' }).click(); await page.locator('.dbCsv .dbPrimary').filter({ hasText: 'update 1' }).click();
  await until(async () => (await rows(id)).length === 7 && (await read(0)).cost === 99, 'the CSV is merged'); assert((await meta(id)).properties.some(property => property.name === 'Owner'));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press(`${mod}+z`); await until(async () => (await rows(id)).length === 6 && (await read(0)).cost === 7.5 && !(await meta(id)).properties.some(property => property.name === 'Owner'), 'undo takes the merge back');
  await page.keyboard.press(`${mod}+Shift+z`); await until(async () => { const all = await rows(id), owner = (await meta(id)).properties.find(property => property.name === 'Owner'); return all.length === 7 && (await read(0)).cost === 99 && owner && all.find(row => row.values.title === 'Brand new task')?.values[owner.id] === 'Bo Test'; }, 'redo merges again, with the new column');

  // The window closes or the app quits while a cell is being typed: the shell asks to save first, and the text is kept.
  await db.view('By priority'); await db.view('All'); await cell(2, 'title').click(); await until(() => page.locator('.dbGridInput[data-typing]').count(), 'the name is being typed'); await page.keyboard.press('End'); await page.keyboard.type(' before closing');
  await app.flush(); assert.equal((await read(2)).title, 'Order gravel before closing', 'a name being typed is saved before the window closes');
  await page.keyboard.press('Escape'); await cell(3, 'notes').click(); await page.keyboard.press('Escape'); await page.keyboard.type('Remark typed while closing'); await page.locator('.dbRichField').waitFor();
  await app.flush(); assert.equal(JSON.stringify((await read(3)).notes), '"Remark typed while closing"', 'a remark being typed is saved before the window closes'); await page.keyboard.press('Escape');

  // Two windows on the same database: what one writes the other shows, and typing in one survives a write from the other.
  const other = await app.openWindow(); await other.locator('[data-section="notes"]').first().click(); await other.locator('.notesPageTreeRow').filter({ hasText: 'Garden plan' }).first().click(); await other.waitForSelector('.dbGridRow');
  const otherCell = (row, key) => other.locator(`.dbGridRow[data-row="${db.ids[row]}"] [data-property="${key}"]`);
  await cell(4, 'cost').click(); await page.keyboard.press('Escape'); await page.keyboard.type('77'); await page.keyboard.press('Enter'); await until(async () => (await otherCell(4, 'cost').innerText()).includes('77'), 'the other window shows the change');
  await cell(5, 'title').click(); await until(() => page.locator('.dbGridInput[data-typing]').count(), 'typing'); await page.keyboard.press('End'); await page.keyboard.type(' now');
  await otherCell(5, 'cost').click(); await other.keyboard.press('Escape'); await other.keyboard.type('5'); await other.keyboard.press('Enter'); await until(async () => (await read(5)).cost === 5, 'the other window writes');
  await page.keyboard.press('Enter'); await until(async () => (await read(5)).title === 'Sharpen the shears now' && (await read(5)).cost === 5, 'both changes are kept'); await other.close();

  // Typing right after a linked view or a new database was put in a page goes below it, on the line after it.
  const plan = await app.call('notes-create', { kind: 'note', label: 'Weekly plan' }); await page.locator('.notesPageTreeRow').filter({ hasText: 'Weekly plan' }).first().click();
  await page.locator('.ProseMirror').first().click(); await page.keyboard.type('Plan for the week'); await page.keyboard.press('Enter');
  await page.keyboard.type('/linked'); await page.getByRole('menu').getByText('Linked view of a database').waitFor(); await page.keyboard.press('Enter'); await page.getByRole('listbox', { name: 'Pages' }).getByRole('option').first().waitFor(); await page.keyboard.press('Enter'); await page.keyboard.type('Typed right after'); await page.locator('.noteDatabaseEmbed').first().waitFor();
  await page.keyboard.press('Enter'); await page.keyboard.type('/database inline'); await page.getByRole('menu').locator('button').first().waitFor(); await page.keyboard.press('Enter'); await page.keyboard.type('After the new one');
  const blocks = async () => (await app.call('notes-read', plan.id)).document?.content.map(node => node.type === 'paragraph' ? node.content?.map(part => part.text).join('') || '' : node.type).join(' / ');
  await until(async () => await blocks() === 'Plan for the week / databaseEmbed / Typed right after / databaseEmbed / After the new one', 'the views take their lines and the text goes on below them').catch(async error => { console.log(await blocks()); throw error; });
  // In a page the text goes on right below a table, without an empty band.
  const band = await page.evaluate(() => { const table = document.querySelector('.dbInline .dbGrid').getBoundingClientRect(), content = document.querySelector('.dbInline .databaseContent').getBoundingClientRect(); return content.bottom - table.bottom; });
  assert(band < 20, `${band}px of empty space under a table in a page`);

  // Timeline: a bar too short for its name has the name beside it; rows without sub-items show no open arrow; the month stays in sight.
  await app.call('notes-call', 'databaseSubitems', { id, revision: (await meta(id)).revision, enabled: true }); await db.open();
  // Sub-items made from the row menu in a grouped view go into the group of their parent, in the order they were made.
  await db.view('By priority'); const parent = page.locator(`.dbGridRow[data-row="${db.ids[0]}"]`); await parent.hover(); await parent.getByRole('button', { name: 'Row actions' }).click(); await page.getByRole('menuitem', { name: 'Add sub-item' }).click();
  await until(() => page.locator('.dbGridInput[data-typing]').count(), 'a sub-item is being named'); await page.keyboard.type('Sub one'); await page.keyboard.press('Enter'); await page.keyboard.type('Sub two'); await page.keyboard.press('Escape');
  const subitems = (await meta(id)).subitems; await until(async () => { const below = (await app.call('notes-databasePage', { id, viewId: 'grouped', parentRow: db.ids[0], limit: 50 })).rows; return below.map(row => `${row.values.title}:${row.values.priority}`).join(' | ') === 'Sub one:High | Sub two:High'; }, 'both sub-items are in the group of their parent, in order');
  await until(async () => (await page.locator('.dbGridRow [data-type=title]').allInnerTexts()).join('|').includes('Sub one|Sub two'), 'they show in that order'); assert(subitems);
  await db.view('Timeline');
  await page.locator('.dbBarBox').first().waitFor(); const short = page.locator('.timelineBar[data-outside]').first(); await short.waitFor();
  const [barBox, nameBox] = [await short.boundingBox(), await short.locator(':scope > span').boundingBox()]; assert(nameBox.x >= barBox.x + barBox.width - 1, 'the name of a short bar starts after the bar');
  assert.equal(await page.locator('.dbTimelineName .dbArrow[aria-expanded]:not([data-has])').count(), 0, 'no open arrow on rows without sub-items');
  const month = await page.evaluate(() => { const label = [...document.querySelectorAll('.dbAxisTop b')].find(item => item.getBoundingClientRect().width > 0 && item.getBoundingClientRect().right > document.querySelector('.dbTimelineCorner').getBoundingClientRect().right + 4), corner = document.querySelector('.dbTimelineCorner').getBoundingClientRect(); return label && { left: label.getBoundingClientRect().left, corner: corner.right }; });
  assert(month && month.left >= month.corner - 1, `the first month name is in sight: ${JSON.stringify(month)}`);
  // Calendar: day numbers stand on the right under their right-aligned weekday names.
  await db.view('Calendar'); const today = page.locator(`[data-day="${day(0)}"]`); await today.waitFor(); const [dayBox, numberBox] = [await today.boundingBox(), await today.locator('span').boundingBox()];
  assert(dayBox.x + dayBox.width - (numberBox.x + numberBox.width) < 12, 'the day number is on the right of its day');

  // Templates: renaming one renames the page it shows; the default of a view is used there only; its actions open with the arrow key.
  await db.view('All'); await page.getByLabel('Templates', { exact: true }).click(); await page.getByRole('menuitem', { name: 'New template' }).click();
  const dialog = page.getByRole('dialog', { name: /^Template / }); await dialog.getByLabel('Template name').fill('Weekly review'); await dialog.getByLabel('Template name').press('Enter');
  const flat = items => items.flatMap(item => [item, ...flat(item.children || [])]); let template;
  await until(async () => { template = (await meta(id)).templates?.find(item => item.name === 'Weekly review'); return template && flat(await tree()).find(item => item.id === template.pageId)?.label === 'Weekly review'; }, 'the template page takes the new name');
  await dialog.getByText('Empty').first().click(); await page.keyboard.type('In progress'); await page.keyboard.press('Enter'); await until(async () => (await meta(id)).templates.find(item => item.id === template.id).values.status === 'In progress', 'the template has a status');
  await page.getByRole('button', { name: 'Close template' }).click(); await page.getByLabel('Templates', { exact: true }).click(); await page.getByRole('menuitem', { name: 'Weekly review' }).focus(); await page.keyboard.press('ArrowRight');
  await page.getByRole('menuitemcheckbox', { name: 'Default for this view' }).click(); await until(async () => (await meta(id)).views.find(view => view.id === 'table').defaultTemplate === template.id, 'the template is the default of this view');
  await page.keyboard.press('Escape'); const count = (await rows(id)).length; await page.locator('.dbNewRow').getByRole('button', { name: 'New row' }).click(); await page.keyboard.type('From the default'); await page.keyboard.press('Escape');
  await until(async () => (await rows(id)).find(row => row.values.title === 'From the default')?.values.status === 'In progress', 'a new row in this view uses its default template');
  await db.view('By priority'); await page.getByRole('button', { name: 'New row' }).first().click(); await page.keyboard.type('Plain row'); await page.keyboard.press('Escape');
  await until(async () => (await rows(id)).find(row => row.values.title === 'Plain row')?.values.status === 'Not started', 'another view does not use it'); assert.equal((await rows(id)).length, count + 2);

  // What a button did and what an automation did after an edit are undone with the edit, and undo starts no automation again.
  await db.view('All'); await page.locator('.databaseContent').evaluate(element => { element.scrollLeft = element.scrollWidth; }); await cell(0, 'finish').locator('button').click(); await page.getByRole('button', { name: 'Finish it' }).click();
  await until(async () => (await read(0)).status === 'Done', 'the button finished the task'); await page.keyboard.press('Escape'); await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press(`${mod}+z`); await until(async () => (await read(0)).status === 'Not started', 'undo takes back what the button did'); await page.keyboard.press(`${mod}+Shift+z`); await until(async () => (await read(0)).status === 'Done', 'redo does it again');
  await db.patch(id, { metadata: { automations: [{ id: 'follow', name: 'Follow up', enabled: true, match: 'any', triggers: [{ type: 'property_edited', property: 'priority' }], actions: [{ type: 'edit_row', values: { ready: { kind: 'value', value: true } } }, { type: 'add_row', databaseId: db.projects.id, values: { title: { kind: 'value', value: 'Review' } } }] }] } });
  const projects = async () => (await rows(db.projects.id)).length, before = await projects(); await page.locator('.databaseContent').evaluate(element => { element.scrollLeft = 0; });
  await cell(1, 'priority').click(); await page.keyboard.type('Low'); await page.keyboard.press('Enter'); await until(async () => (await read(1)).ready === true && await projects() === before + 1, 'the automation ran after the edit');
  await page.keyboard.press('Escape'); await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press(`${mod}+z`);
  await until(async () => (await read(1)).priority === 'Medium' && (await read(1)).ready !== true && await projects() === before, 'undo takes back the edit and what the automation did');
  await page.keyboard.press(`${mod}+Shift+z`); await until(async () => (await read(1)).priority === 'Low' && (await read(1)).ready === true && await projects() === before + 1, 'redo brings both, without a second run');
  await db.patch(id, { metadata: { automations: [] } });

  // Board by keyboard: the arrows go across columns, Alt + right arrow moves a card to the next column and keeps the focus on it.
  await db.view('Board'); const focused = () => page.evaluate(() => `${document.activeElement?.closest('[data-column-key]')?.dataset.columnKey}:${document.activeElement?.getAttribute('data-row')}`);
  const mover = (await rows(id)).find(row => row.values.status === 'Not started' && row.values.title !== 'Plain row'); await page.locator(`.databaseCard[data-row="${mover.id}"]`).focus(); await page.keyboard.press('ArrowRight');
  assert.match(await focused(), /^In progress:/, 'the right arrow goes to the next column'); await page.keyboard.press('ArrowLeft'); assert.match(await focused(), /^Not started:/);
  await page.locator(`.databaseCard[data-row="${mover.id}"]`).focus(); await page.keyboard.press('Alt+ArrowRight');
  await until(async () => (await app.call('notes-databaseRow', { id, rowId: mover.id })).rows[0].values.status === 'In progress' && await focused() === `In progress:${mover.id}`, 'the card moved and kept the focus');
  await page.keyboard.press(`${mod}+z`); await until(async () => (await app.call('notes-databaseRow', { id, rowId: mover.id })).rows[0].values.status === 'Not started', 'and undo moves it back');

  // Feed: the text of a post starts under its title. Chart: three bars in a wide chart are bars, not hairlines.
  await db.view('Feed'); await page.locator('.dbFeed article .ProseMirror').first().waitFor(); let indent; await until(async () => { indent = await page.locator('.dbFeed article').first().evaluate(article => article.querySelector('.ProseMirror p, .ProseMirror > *').getBoundingClientRect().left - article.querySelector('.dbFeedTitle').getBoundingClientRect().left); return Math.abs(indent) < 4; }, 'the text of a post starts under its title').catch(error => { error.message += ` (${indent}px off)`; throw error; });
  await db.view('Cost'); await page.locator('.dbMark path').first().waitFor(); const thickest = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.dbMark path')].map(path => path.getBoundingClientRect().width))); assert(thickest > 36, `bars are ${thickest}px wide`);

  // Opening a view loads its rows once.
  await db.view('All'); await page.evaluate(() => { const invoke = window.__harnessInvoke; window.__pages = 0; window.__harnessInvoke = (command, value) => { if (command === 'host_call' && value.method === 'notes-databasePage' && !value.args?.[0]?.metadataOnly && value.args?.[0]?.viewId === 'grouped') { window.__pages++; (window.__asked ||= []).push(JSON.stringify(value.args[0]).slice(0, 300)); } return invoke(command, value); }; });
  await db.view('By priority'); await page.waitForTimeout(800); assert.equal(await page.evaluate(() => window.__pages), 1, `a view is loaded once when it opens: ${await page.evaluate(() => window.__asked?.join('\n'))}`);

  assert.deepEqual(app.errors, []);
  console.log(`Database work checks passed (${platform}).`);
} catch (error) { await page.screenshot({ path: process.env.SHOT || 'ui-database-work-fail.png' }).catch(() => {}); throw error; } finally { await app.close(); rmSync(files, { recursive: true, force: true }); }
