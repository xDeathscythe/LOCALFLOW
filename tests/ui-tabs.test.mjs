// Tab groups, chosen tabs, split view, page previews on hover, slides, own emoji, smart quotes and page views, in a hidden
// browser with the real host. Needs a built interface (npm run build:release). --windows shows the Windows form.
// LOCALFLOW_SHOTS=<folder> keeps screenshots.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { openApp } from './ui-harness.mjs';

const platform = process.argv.includes('--windows') ? 'win' : 'mac', mod = platform === 'mac' ? 'Meta' : 'Control', shots = process.env.LOCALFLOW_SHOTS;
const app = await openApp({ platform, theme: platform === 'mac' ? 'dark' : 'light' }), { page } = app;
const notes = (method, value) => app.call('notes-call', method, value), tabs = page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab'), title = page.getByLabel('Note title');
const open = (id, detail = {}) => page.evaluate(detail => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail })), { id, ...detail });
const shot = async name => { if (shots) await page.screenshot({ path: join(shots, `${platform}-${name}.png`) }); };
const step = async (name, work) => { try { await work(); console.log(`ok ${name}`); } catch (error) { await page.screenshot({ path: join(shots || app.profile, `fail-${platform}-${name}.png`) }).catch(() => {}); console.error(`failed at ${name}; screenshot in ${shots || app.profile}`); throw error; } };
const restart = async () => { await page.reload(); await app.section('notes'); await page.locator('.notesTreePane').waitFor(); };
// The hidden browser runs on macOS, where Ctrl+click is a right click; the Windows form sends the click itself.
const modClick = locator => platform === 'mac' ? locator.click({ modifiers: [mod] }) : locator.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, button: 0 })));
const titled = text => page.waitForFunction(value => document.querySelector('[aria-label="Note title"]')?.value === value, text);
try {
  await app.section('notes'); await page.locator('.notesTreePane').waitFor();
  const create = value => page.evaluate(value => window.localflow.notesCreate(value), value);
  const alpha = await create({ label: 'Alpha plan', content: '# Goals\n\nShip the **first** version.\n\nSecond paragraph.' });
  const beta = await create({ label: 'Beta notes', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'See ' }, { type: 'mention', attrs: { kind: 'page', id: alpha.id, label: 'Alpha plan' } }, { type: 'text', text: ' for the goals.' }] }] } });
  const deck = await create({ label: 'Quarterly review', document: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Welcome everyone' }] },
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Results' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Revenue grew' }] },
    { type: 'details', attrs: { open: false }, content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'Notes' }] }, { type: 'detailsContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Thank the team first' }] }] }] },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Details' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Costs fell' }] },
    { type: 'horizontalRule' }, { type: 'paragraph', content: [{ type: 'text', text: 'Questions?' }] }] } });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await open(alpha.id); await titled('Alpha plan'); await open(beta.id, { newTab: true }); await titled('Beta notes'); await open(deck.id, { newTab: true }); await titled('Quarterly review');
  const count = await tabs.count();
  await step('active tab beside sidebar', async () => {
    await tabs.filter({ hasText: 'Beta notes' }).click();
    await titled('Beta notes');
    await page.waitForFunction(() => Math.abs(document.querySelector('.notePageTab[data-active=true]').getBoundingClientRect().left - document.querySelector('.sidebar').getBoundingClientRect().right) < 1);
    assert.equal(await page.locator('.wsHistoryButtons:visible').count(), 0);
    await tabs.filter({ hasText: 'Quarterly review' }).click();
    await titled('Quarterly review');
  });

  await step('group', async () => {
    await tabs.filter({ hasText: 'Alpha plan' }).click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Add tab to new group' }).click();
    const name = page.getByLabel('Group name'); await name.waitFor(); await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Group name'); await page.keyboard.type('Work'); await page.keyboard.press('Enter');
    const chip = page.getByRole('button', { name: /^Tab group Work, 1 tab$/ }); await chip.waitFor();
    await tabs.filter({ hasText: 'Beta notes' }).click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Add to Work' }).click(); await page.getByRole('button', { name: /^Tab group Work, 2 tabs$/ }).waitFor();
    await page.getByRole('button', { name: /^Tab group Work/ }).click({ button: 'right' }); await page.getByRole('radio', { name: 'Green' }).click(); await page.keyboard.press('Escape');
    assert.equal(await page.locator('.notePageTabGroup').getAttribute('data-group-color'), 'green'); await shot('tab-group');
    // Collapsed, only the open tab of the group stays visible.
    await page.getByRole('button', { name: /^Tab group Work/ }).click(); assert.equal(await page.getByRole('button', { name: /^Tab group Work/ }).getAttribute('aria-expanded'), 'false'); assert.equal(await tabs.count(), count - 2);
    await restart(); await page.getByRole('button', { name: /^Tab group Work, 2 tabs$/ }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Tab group Work/ }).getAttribute('aria-expanded'), 'false', 'kept over a restart');
    await page.getByRole('button', { name: /^Tab group Work/ }).click(); assert.equal(await tabs.count(), count);
  });

  await step('choose-tabs', async () => {
    await tabs.filter({ hasText: 'Alpha plan' }).click(); await titled('Alpha plan'); await tabs.filter({ hasText: 'Beta notes' }).click({ modifiers: ['Shift'] });
    await page.getByRole('status').filter({ hasText: '2 tabs chosen' }).waitFor(); await tabs.filter({ hasText: 'Beta notes' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Move to the end' }).click(); const labels = await tabs.allTextContents(); assert.ok(labels.at(-1).includes('Beta notes') && labels.at(-2).includes('Alpha plan'), labels.join('|'));
    await modClick(tabs.filter({ hasText: 'Alpha plan' })); await modClick(tabs.filter({ hasText: 'Beta notes' }));
    await tabs.filter({ hasText: 'Alpha plan' }).click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Close 2 tabs' }).click(); assert.equal(await tabs.count(), count - 2); assert.equal(await page.locator('.notePageTabGroup').count(), 0, 'an empty group goes');
    await page.keyboard.press(`${mod}+Shift+t`); await page.waitForFunction(n => document.querySelectorAll('[aria-label="Open pages"] [role=tab]').length === n, count - 1);
  });

  await step('preview', async () => {
    await open(beta.id); await titled('Beta notes');
    const row = page.locator('.notesPageTreeRow').filter({ hasText: 'Alpha plan' }).first(); await row.hover(); const card = page.locator('.notePagePreviewCard');
    await card.waitFor(); await card.getByText('Ship the').waitFor(); assert.ok((await card.textContent()).includes('Alpha plan')); await shot('preview-tree');
    await page.keyboard.press('Escape'); await card.waitFor({ state: 'detached' });
    await page.mouse.move(700, 700); await page.locator('.noteProse .noteMention').first().hover(); await card.waitFor(); await card.getByText('Goals').waitFor(); await shot('preview-mention');
    await page.mouse.move(700, 760); await card.waitFor({ state: 'detached' });
    await tabs.filter({ hasText: 'Quarterly review' }).hover(); await card.waitFor(); await card.getByText('Welcome everyone').waitFor(); await page.mouse.move(700, 760); await card.waitFor({ state: 'detached' });
    await notes('workspaceSave', { settings: { hoverPreview: false } }); await page.waitForTimeout(300); await row.hover(); await page.waitForTimeout(900); assert.equal(await card.count(), 0, 'off in Notes settings');
    await notes('workspaceSave', { settings: { hoverPreview: true, previewDelay: 250 } }); await page.mouse.move(700, 760);
  });

  await step('split', async () => {
    await tabs.filter({ hasText: 'Quarterly review' }).click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Open in split view' }).click();
    const pane = page.getByRole('region', { name: 'Split view: Quarterly review' }); await pane.waitFor(); await pane.getByText('Revenue grew').waitFor(); await shot('split');
    assert.ok(!(await tabs.allTextContents()).some(text => text.includes('Quarterly review')), 'the tab moved into the split view');
    await pane.getByRole('button', { name: 'Swap the two pages' }).click(); await titled('Quarterly review'); await page.getByRole('region', { name: 'Split view: Beta notes' }).waitFor();
    await restart(); await page.getByRole('region', { name: 'Split view: Beta notes' }).waitFor();
    await page.getByRole('button', { name: 'Close split view' }).click(); assert.equal(await page.locator('.noteSplitPane').count(), 0);
    // Dragging a tab to the right side of the page opens it there.
    await open(alpha.id, { newTab: true }); await titled('Alpha plan'); const main = page.locator('.wsMain'), box = await main.boundingBox();
    await tabs.filter({ hasText: 'Quarterly review' }).dragTo(main, { targetPosition: { x: box.width - 60, y: box.height / 2 } }); await page.getByRole('region', { name: 'Split view: Quarterly review' }).waitFor();
    await page.getByRole('button', { name: 'Close split view' }).click();
  });

  await step('slides', async () => {
    await open(deck.id); await titled('Quarterly review'); await page.getByRole('button', { name: 'Page actions' }).click(); await page.getByRole('menuitem', { name: /^Present/ }).click();
    const show = page.getByRole('dialog', { name: 'Presentation' }); await show.waitFor(); await show.getByRole('heading', { name: 'Quarterly review' }).waitFor(); assert.ok((await show.textContent()).includes('1 / 4'), 'title, intro, one at heading 1, one at the divider');
    await page.keyboard.press('ArrowRight'); await show.getByText('Welcome everyone').waitFor(); await page.keyboard.press('ArrowRight'); await show.locator('.notePresentationStage').getByText('Revenue grew').waitFor();
    assert.equal(await show.locator('.notePresentationStage').getByText('Thank the team first').count(), 0, 'speaker notes are not on the slide');
    await page.keyboard.press('n'); await show.getByRole('complementary', { name: 'Speaker notes' }).getByText('Thank the team first').waitFor(); await shot('slides-notes');
    await page.keyboard.press('h'); await page.waitForFunction(() => document.querySelector('.notePresentation footer span')?.textContent === '1 / 5'); await page.keyboard.press('n');
    await page.keyboard.press('End'); await show.getByText('Questions?').waitFor(); await page.keyboard.press('h'); await page.keyboard.press('Escape'); await show.waitFor({ state: 'detached' });
  });

  await step('emoji-and-quotes', async () => {
    await notes('emojiSave', { name: 'shipit', icon: 'https://example.com/shipit.png' }); await notes('workspaceSave', { settings: { smartQuotes: true } });
    await open(alpha.id); await titled('Alpha plan'); await page.locator('.noteProse').getByText('Second paragraph.').click(); await page.keyboard.press('End');
    await page.keyboard.type(' "Done" it\'s :shipit: '); await page.locator('.noteProse img[data-type="page-icon"]').waitFor();
    assert.ok((await page.locator('.noteProse').textContent()).includes('“Done” it’s'), 'curly quotes');
    await notes('workspaceSave', { settings: { smartQuotes: false } }); await page.waitForTimeout(800); await page.keyboard.type('"x"'); assert.ok((await page.locator('.noteProse').textContent()).includes('"x"'), 'straight when off');
    await page.getByRole('button', { name: 'Page actions' }).click(); await page.getByRole('menuitem', { name: 'Page information' }).click();
    const views = page.getByRole('region', { name: 'Page views' }); await views.waitFor(); assert.match(await views.textContent(), /\d+ views? on \d+ days?/); await shot('page-views'); await page.keyboard.press('Escape'); await views.waitFor({ state: 'detached' });
  });

  await step('settings', async () => {
    await open('view:settings'); const section = page.getByRole('region', { name: 'Emoji and typing' }); await section.waitFor(); await section.getByText(':shipit:').waitFor();
    await section.getByRole('radio', { name: 'Medium', exact: true }).click(); assert.equal(await page.evaluate(() => localStorage.getItem('localflow.notes.skin-tone')), '3');
    assert.equal((await notes('workspaceRead', {})).settings.skinTone, 3); await page.getByRole('region', { name: 'Tabs and previews' }).getByRole('switch').waitFor(); await shot('settings');
    await section.getByRole('button', { name: 'Delete :shipit:' }).click(); await section.getByText('No own emoji yet.').waitFor();
  });
  assert.deepEqual(app.errors, [], app.errors.join('\n'));
  console.log(`tabs and previews interface (${platform}): ok`);
} finally { await app.close(); }
