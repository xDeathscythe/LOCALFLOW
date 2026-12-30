// A long day in Notes as someone who left Notion would spend it, in the hidden browser with the real host: import of a
// Notion export, a long page written by keyboard, very long, emoji and right-to-left titles, nesting and moving, tabs,
// split view and page windows, search, favorites, templates, comments, suggestions, versions, Trash, export of
// everything imported again and compared, backup and restore, reminders, a website in a folder, workspaces, keyboard
// only, and 2,000 pages with measured times. Needs a built interface (npm run build:release).
//   node tests/ui-notes-day.test.mjs [--windows] [--only step,step] [--shots folder]
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { openApp } from './ui-harness.mjs';
import { notionExport, writeNotionZip } from './fixtures/notion-export.mjs';

const argument = name => { const index = process.argv.indexOf(name); return index > 0 ? process.argv[index + 1] : ''; };
const platform = process.argv.includes('--windows') ? 'win' : 'mac', mod = platform === 'mac' ? 'Meta' : 'Control', shots = argument('--shots'), only = argument('--only').split(',').filter(Boolean);
if (shots) mkdirSync(shots, { recursive: true });
const app = await openApp({ platform, theme: platform === 'mac' ? 'dark' : 'light', env: { LOCALFLOW_TEST_NOTES_CLOCK: '1' } }), { page } = app; page.setDefaultTimeout(15000);
const notes = (method, value) => app.call('notes-call', method, value), flatten = items => items.flatMap(item => [item, ...flatten(item.children || [])]);
const open = (id, detail = {}) => page.evaluate(detail => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail })), { id, ...detail });
const title = page.getByRole('textbox', { name: 'Note title' }), dialog = () => page.getByRole('dialog').last(), button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
const row = name => page.locator('.notesPageTreeRow').filter({ has: page.getByText(name, { exact: true }) }).first();
const titled = text => page.waitForFunction(text => document.querySelector('[aria-label="Note title"]')?.value === text, text);
// One request must suffice even immediately after a restore.
const openPage = async (id, text) => { await open(id); await titled(text); };
const times = {}, measure = async (name, work) => { const start = performance.now(); const value = await work(); times[name] = Math.round(performance.now() - start); return value; };
// The long page keeps its twelve headings through everything that is done in its workspace.
const whole = async name => {
  const page = flatten((await app.call('notes-list')).items).find(item => item.label === 'Field journal'); if (!page || name === 'import') return;
  const { content } = await app.call('notes-read', page.id), days = [...content.matchAll(/^## Day (\d+)/gm)].map(match => Number(match[1]));
  if (days.length !== 12) throw new Error(`the long page has only the headings ${days.join(', ')}; around the gap: ${JSON.stringify(content.split('\n').filter(line => /Day|day \d+:/.test(line)).map(line => line.slice(0, 60)))}`);
};
const done = [], step = async (name, work) => {
  if (only.length && !only.includes(name)) return;
  try { await work(); await whole(name); done.push(name); if (shots) await page.screenshot({ path: join(shots, `${platform}-${name}.png`) }); }
  catch (error) { await page.screenshot({ path: join(shots || app.profile, `failed-${platform}-${name}.png`) }).catch(() => {}); error.message = `${platform} ${name}: ${error.message}`; throw error; }
};
// What a person sees in the sidebar row, the tab and the page of a title: nothing runs out of its box.
const fits = () => page.evaluate(() => {
  const wide = [];
  for (const element of document.querySelectorAll('.notesTreePane *, .notePageTab, .wsBreadcrumb, .workspaceHeader *')) {
    const box = element.getBoundingClientRect(); if (!box.width) continue;
    const pane = element.closest('.notesTreePane, .workspaceHeader, .notePageTabs')?.getBoundingClientRect();
    if (pane && box.right > pane.right + 1 && getComputedStyle(element).position !== 'fixed') wide.push(`${element.className} ${Math.round(box.right)} > ${Math.round(pane.right)}`);
  }
  return { wide: wide.slice(0, 5), page: document.documentElement.scrollWidth > innerWidth };
});

try {
  await app.section('notes'); await page.locator('.notesTreePane').waitFor().catch(async error => { // says what stood there instead
    throw new Error(`${error.message}\nscreen: ${(await page.locator('body').innerText()).slice(0, 600)}\nerrors: ${app.errors.join('\n')}\nlast calls: ${app.calls.slice(-12).map(call => JSON.stringify(call).slice(0, 120)).join('\n')}\nhost: ${String(app.logs()).slice(-1500)}`); });
  const sample = notionExport('html'), id = sample.ids;

  await step('import', async () => {
    const zip = join(app.profile, 'Export.zip'); await writeNotionZip(zip, sample.files); app.answers['open-dialog'].push([zip]);
    await app.place('Import'); await page.getByText('Choose files').click(); await button('Import', dialog()).click();
    await measure('import of the Notion export', () => page.getByText('The import is complete.').waitFor());
    await button('Open', dialog()).click(); await page.locator('.notesFolderHeading').filter({ hasText: 'Notion import' }).waitFor(); await openPage(id('home'), 'Home base');
  });

  await step('long-page', async () => {
    // Written by keyboard as in Notion: markdown shortcuts for headings, lists, to-dos and quotes (" and a space).
    await page.keyboard.press(`${mod}+n`); await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Note title');
    await page.keyboard.type('Field journal'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.closest('.noteProse'));
    const start = performance.now(); let typed = 0;
    for (let section = 1; section <= 12; section++) {
      for (const line of [`## Day ${section}`, `- Planted row ${section} with tomatoes and basil`, '- Watered the beds before noon', `[] Order seeds for bed ${section}`, `" The soil was dry under the mulch on day ${section}.`, `Plain notes for day ${section}: the weather was mild, the wind came from the west and the bees were busy around the lavender.`]) {
        await page.keyboard.type(line); typed += line.length;
        await page.keyboard.press('Enter'); if (/^[-["]/.test(line)) await page.keyboard.press('Enter'); // an empty list item ends the list
      }
    }
    times['typing, per character'] = Math.round((performance.now() - start) / typed * 10) / 10;
    await page.locator('.noteEditorHeader span[title]').filter({ hasText: /^Saved$/ }).first().waitFor();
    const saved = flatten((await app.call('notes-list')).items).find(item => item.label === 'Field journal');
    assert(saved, `Expected Field journal, current title is ${await title.inputValue()}`);
    const note = await app.call('notes-read', saved.id), types = JSON.stringify(note.document);
    assert.equal((types.match(/"heading"/g) || []).length, 12, 'twelve headings');
    assert.equal((types.match(/"taskItem"/g) || []).length, 12, 'twelve to-dos');
    assert.equal((types.match(/"blockquote"/g) || []).length, 12, 'twelve quotes');
    assert.match(note.content, /bees were busy around the lavender/);
    const search = await measure('search of a word just written', () => notes('search', { query: 'lavender' })); assert.equal(search.results[0]?.title, 'Field journal');
  });

  await step('titles', async () => {
    const long = 'A very long title about the garden plan for the whole of next year, with every bed, every seed and every tool that we still need to buy before the spring arrives in the valley '.repeat(2).slice(0, 300).trim(); // the longest title Notes keeps
    for (const text of [long, '🌱 Garden 🍅 plan 🐝', 'خطة الحديقة للربيع', 'תוכנית הגינה']) {
      const made = await app.call('notes-create', { label: text, content: text.startsWith('خ') ? 'نزرع الطماطم في الحوض الجنوبي.' : 'Body' }); await open(made.id); await titled(text);
      await row(text).waitFor(); await page.waitForTimeout(200);
      assert.deepEqual(await fits(), { wide: [], page: false }, `the title “${text.slice(0, 20)}” stays in its boxes`);
      if (/[\u0590-\u06ff]/.test(text)) assert.equal(await title.evaluate(element => getComputedStyle(element).direction), 'rtl', 'a right-to-left title is written from the right');
    }
    if (shots) await page.screenshot({ path: join(shots, `${platform}-titles-rtl.png`) });
  });

  const journal = async () => flatten((await app.call('notes-list')).items).find(item => item.label === 'Field journal');

  await step('nest', async () => {
    // Pages are dragged inside each other in the sidebar and moved with “Move to…” as in Notion.
    const garden = await app.call('notes-create', { label: 'Garden' }), beds = await app.call('notes-create', { label: 'Beds' });
    await open(garden.id); await titled('Garden'); await row('Beds').waitFor();
    await row('Beds').dragTo(row('Garden')); await page.getByRole('status').filter({ hasText: 'moved to “Garden”' }).waitFor();
    let tree = (await app.call('notes-list')).items; assert.equal(tree.find(item => item.id === garden.id).children[0]?.id, beds.id, 'Beds is inside Garden');
    await open((await journal()).id); await titled('Field journal');
    await page.keyboard.press(`${mod}+Shift+P`); await page.getByRole('combobox', { name: 'Search pages…' }).fill('Beds'); await page.keyboard.press('Enter');
    await page.getByRole('status').filter({ hasText: /moved/ }).waitFor();
    tree = flatten((await app.call('notes-list')).items); assert.equal(tree.find(item => item.id === beds.id).children?.[0]?.label, 'Field journal', 'the journal sits two levels down');
    await page.locator('.wsBreadcrumb').getByText('Garden').waitFor();
  });

  await step('tabs', async () => {
    const tabs = page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab');
    await open(id('home'), { newTab: true }); await titled('Home base'); assert.equal(await tabs.count(), 2);
    await tabs.first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Open in split view' }).click();
    await page.locator('.noteSplitPane').waitFor(); assert.match(await page.locator('.noteSplitPane').getAttribute('aria-label'), /Field journal/);
    await page.locator('.noteSplitPane').getByText('bees were busy').first().waitFor();
    if (shots) await page.screenshot({ path: join(shots, `${platform}-split.png`) });
    await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Open in new window' }).click(); await page.waitForTimeout(200);
    assert.equal(app.natives.filter(([method]) => method === 'notes-window').at(-1)?.[1]?.title, 'Home base', 'a page window asks the shell for its own window');
    const close = page.locator('.noteSplitPane').getByRole('button', { name: /Close/ }).first(); if (await close.count()) await close.click();
    // The same page open twice (here at the side) still presents once, and Escape ends it.
    await open(id('home'), { peek: 'side' }); await page.locator('.wsPeek').waitFor(); await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Present' }).click();
    await page.locator('.notePresentation').first().waitFor(); await page.waitForTimeout(300); assert.equal(await page.locator('.notePresentation').count(), 1, 'one presentation');
    await page.keyboard.press('Escape'); await page.locator('.notePresentation').waitFor({ state: 'detached' }); await button('Close', page.locator('.wsPeek')).click();
  });

  await step('search', async () => {
    if (only.length && !only.includes('long-page')) {
      const days = Array.from({ length: 12 }, (_, i) => `## Day ${i + 1}`);
      await app.call('notes-create', { label: 'Field journal', content: [...days, 'The bees were busy around the lavender.'].join('\n\n') });
      const other = await app.call('notes-create', { label: 'Other page', content: 'A page to switch from.' });
      await row('Other page').waitFor();
      await openPage(other.id, 'Other page');
      await page.locator('.noteProse').getByText('A page to switch from.').first().waitFor();
    }
    const before = app.calls.length;
    await page.keyboard.press(`${mod}+k`); const input = page.getByRole('combobox', { name: 'Search pages and commands' });
    await page.locator('.wsPreview > strong').filter({ hasText: await title.inputValue() }).waitFor();
    assert(!app.calls.slice(before).some(([, name]) => name === 'search'), 'recents need no search');
    assert(app.calls.slice(before).some(([, name]) => name === 'searchPreviewRead'), 'the preview reads only the text excerpt');
    await measure('search window: typed word to first result', async () => { await input.fill('lavender'); await page.getByRole('option').filter({ hasText: 'Field journal' }).locator('mark').first().waitFor(); });
    const beforeOpen = app.calls.length;
    await page.keyboard.press('Enter'); await titled('Field journal');
    await page.locator('.noteProse').getByText('bees were busy').first().waitFor();
    assert(!app.calls.slice(beforeOpen).some(([method]) => method === 'notes-list'), 'opening the next page reuses the tree');
  });

  await step('favorites', async () => {
    await button('Add to Favorites', page.locator('.notePageCommands')).click(); await page.locator('.wsLinkRow').filter({ hasText: 'Field journal' }).waitFor();
    assert((await notes('workspaceRead')).favorites.includes((await journal()).id));
  });

  await step('templates', async () => {
    await app.place('Templates'); await button('Use template Project').click(); await titled('Project');
    await page.locator('.noteProse').getByText('Open questions').waitFor();
  });

  await step('comments', async () => {
    await open((await journal()).id); await titled('Field journal');
    await page.locator('.noteProse p').filter({ hasText: 'Plain notes for day 1:' }).first().dblclick();
    await page.keyboard.press(`${mod}+Shift+M`); const box = page.getByRole('textbox', { name: /comment/i }).last(); await box.waitFor();
    await box.fill('Check the mulch again'); await page.keyboard.press('Enter');
    await page.waitForTimeout(600); const threads = await notes('commentsList', { pageId: (await journal()).id });
    assert.equal(JSON.stringify(threads).includes('Check the mulch again'), true, 'the comment is kept');
  });

  await step('suggestions', async () => {
    // “Suggest edits” in the page menu turns on suggestion mode, as in Notion; the AI version has its own name.
    await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Suggest edits with AI…' }).waitFor(); await page.getByRole('menuitem', { name: 'Suggest edits', exact: true }).click();
    await page.locator('.noteSuggestBar').getByText('Suggesting edits').waitFor();
    await page.locator('.noteProse p').filter({ hasText: 'Plain notes for day 2:' }).first().click(); await page.keyboard.press('End'); await page.keyboard.type(' Suggested by me.');
    await page.waitForTimeout(1200); const note = await app.call('notes-read', (await journal()).id);
    assert.match(JSON.stringify(note.document), /"insertion"/, 'the typed text is kept as a suggestion');
    await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Suggest edits', exact: true }).click(); await page.locator('.noteSuggestBar').getByText('Suggesting edits').waitFor({ state: 'detached' });
  });

  await step('versions', async () => {
    const page_ = (await journal()).id, before = (await app.call('notes-read', page_)).content;
    await page.locator('.noteProse h2').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' — rewritten'); await page.waitForTimeout(1500);
    await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Version history' }).click();
    const history = page.getByRole('dialog', { name: 'Version history' }); await history.waitFor();
    // A click on the preview takes the focus out of the list; Escape still closes.
    await history.locator('.noteVersionPage').click(); await page.keyboard.press('Escape'); await history.waitFor({ state: 'detached' });
    await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Version history' }).click(); await history.waitFor();
    await history.getByRole('combobox', { name: 'Group versions' }).selectOption('every'); await history.getByRole('listbox', { name: 'Versions' }).getByRole('option').nth(1).click(); await button('Restore', history).click(); await history.waitFor({ state: 'detached' });
    await page.waitForTimeout(600); const after = await app.call('notes-read', page_);
    assert(!after.content.includes('rewritten'), 'the older version is back'); assert(after.content.length < before.length + 20);
    if (after.label !== 'Field journal') { await title.fill('Field journal'); await page.waitForTimeout(900); }
  });

  await step('trash', async () => {
    const doomed = await app.call('notes-create', { label: 'Old shopping list', content: 'Twine, gloves' }); await open(doomed.id); await titled('Old shopping list');
    await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Move to Trash' }).click(); await page.getByRole('status').filter({ hasText: 'moved to Trash' }).waitFor();
    await app.place('Trash'); const item = page.locator('.wsTrash article').filter({ hasText: 'Old shopping list' }); await item.waitFor();
    await item.hover(); await item.getByRole('button', { name: /Restore/ }).click(); await row('Old shopping list').waitFor();
  });
  const settings = async query => { await app.place('Notes settings'); await page.getByRole('textbox', { name: 'Search settings' }).fill(query); };
  const titlesOf = async () => flatten((await app.call('notes-list')).items).map(item => item.label);

  const switchTo = async name => { await app.section('notes'); await page.getByRole('button', { name: /^Workspace / }).click(); await page.getByRole('menuitemradio', { name: new RegExp(name) }).click(); await page.getByRole('button', { name: new RegExp(`^Workspace ${name}`) }).waitFor({ timeout: 20000 }); await page.waitForTimeout(400); };
  const newWorkspace = async name => { await app.section('notes'); await page.getByRole('button', { name: /^Workspace / }).click(); await page.getByRole('menuitem', { name: 'New workspace…' }).click(); await page.getByRole('textbox', { name: 'Workspace name' }).fill(name); await button('Create and open').click(); await page.getByRole('button', { name: `Workspace ${name}` }).waitFor({ timeout: 20000 }); await page.waitForTimeout(400); };

  await step('export-import', async () => {
    // Everything leaves as Markdown & CSV and comes back through the import into an empty workspace: the same pages.
    const before = await titlesOf(), target = join(app.profile, 'everything.zip');
    await settings('export'); await button('Export everything…').click(); await page.getByRole('radio', { name: /Markdown/ }).click();
    app.answers['save-dialog'].push(target); await button('Export', dialog()).click(); await measure('export of everything', () => dialog().getByText('Finished.').waitFor({ timeout: 30000 })); await button('Done', dialog()).click();
    assert(existsSync(target), 'the export file is written');
    await newWorkspace('Round trip');
    app.answers['open-dialog'].push([target]); await app.place('Import'); await page.getByText('Choose files').click(); await button('Import', dialog()).click();
    await measure('import of that export', () => page.getByText('The import is complete.').waitFor({ timeout: 30000 })); assert.doesNotMatch(await dialog().textContent(), /was a formula/, 'the dialog reports this import, not the earlier one'); await button('Close dialog', dialog()).click();
    const after = await titlesOf(), missing = before.filter(label => !after.includes(label)), count = label => list => list.filter(other => other === label).length;
    assert.deepEqual(missing, [], 'every page comes back from the export');
    assert.deepEqual(before.filter(label => count(label)(after) < count(label)(before)), [], 'as often as it was there');
    const back = flatten((await app.call('notes-list')).items).find(item => item.label === 'Field journal'), text = (await app.call('notes-read', back.id)).content;
    assert.match(text, /bees were busy around the lavender/); assert.equal((text.match(/^## Day/gm) || []).length, 12, 'the headings of the long page come back');
    await switchTo('Notes');
  });

  await step('backup', async () => {
    const target = join(app.profile, 'day.localflow-backup'); await settings('backup');
    app.answers['save-dialog'].push(target); await button('Back up now').click(); await measure('backup', () => dialog().getByText('Finished.').waitFor({ timeout: 30000 })); await button('Done', dialog()).click();
    const count = (await titlesOf()).length; await app.call('notes-create', { label: 'Written after the backup' });
    app.answers['open-dialog'].push([target]); await button('Restore a backup…').click(); await dialog().getByText('It replaces all notes').waitFor();
    await button('Replace my notes', dialog()).click(); await measure('restore of the backup', () => page.getByText('The backup is restored.').waitFor({ timeout: 30000 })); await button('Done', dialog()).click();
    const after = await titlesOf(); assert(!after.includes('Written after the backup'), 'the restore brings back the state of the backup'); assert.equal(after.length, count);
  });

  await step('reminder', async () => {
    await openPage((await journal()).id, 'Field journal');
    await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Remind me…' }).click(); const remind = page.getByRole('dialog', { name: 'Remind me' });
    await remind.getByLabel('Note').fill('Turn the compost'); await button('Set reminder', remind).click(); await page.getByRole('status').filter({ hasText: 'Reminder set for' }).waitFor();
    const list = await notes('reminderList', { pageId: (await journal()).id, from: Date.now() }); assert.equal(list[0]?.text, 'Turn the compost');
  });

  await step('publish', async () => {
    // A website written into a folder; nothing leaves the computer.
    const folder = join(app.profile, 'site'); mkdirSync(folder);
    await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Export…' }).click(); await page.getByRole('radio', { name: /Website/ }).click();
    app.answers['open-dialog'].push([folder]); await button('Export', dialog()).click(); await measure('website of one page', () => dialog().getByText('Finished.').waitFor({ timeout: 30000 })); await button('Done', dialog()).click();
    assert(readdirSync(folder).includes('index.html'), 'the website has a start page');
  });

  await step('workspaces', async () => {
    await newWorkspace('Studio'); assert.equal(await row('Field journal').count(), 0, 'another workspace has its own pages');
    const made = await app.call('notes-create', { label: 'Studio plan' }); await open(made.id); await titled('Studio plan');
    await switchTo('Notes'); await row('Field journal').waitFor(); assert.equal(await row('Studio plan').count(), 0);
  });

  await step('keyboard', async () => {
    // Only keys: a new page, its text, search, moving it, closing and reopening its tab.
    await page.locator('.noteProse').first().click(); await page.keyboard.press(`${mod}+n`); await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Note title' && document.activeElement.value === 'Untitled');
    await page.keyboard.type('Typed without a mouse'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.closest('.noteProse'));
    await page.keyboard.type('Only keys were used here.'); await page.locator('.noteEditorHeader span[title]').filter({ hasText: /^Saved$/ }).first().waitFor();
    await page.keyboard.press(`${mod}+Shift+P`); await page.keyboard.type('Garden'); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.getByRole('status').filter({ hasText: /moved/ }).waitFor();
    await page.keyboard.press(`${mod}+k`); await page.keyboard.type('Field journal'); await page.getByRole('option').filter({ hasText: 'Field journal' }).first().waitFor(); await page.keyboard.press('Enter'); await titled('Field journal');
    await page.keyboard.press(`${mod}+[`); await titled('Typed without a mouse');
    await page.keyboard.press(`${mod}+w`); await page.keyboard.press(`${mod}+Shift+T`); await titled('Typed without a mouse');
    const garden = flatten((await app.call('notes-list')).items).find(item => item.label === 'Garden'); assert(garden.children.some(item => item.label === 'Typed without a mouse'));
  });

  await step('thousands', async () => {
    // 2,000 pages: 20 parents with 100 pages each. Opening, search and moving are measured.
    const parents = await Promise.all(Array.from({ length: 20 }, (_, index) => app.call('notes-create', { label: `Archive ${String(index + 1).padStart(2, '0')}` })));
    const eventsBefore = app.events.length;
    await measure('writing 2,000 pages through the host', async () => { for (const parent of parents) await Promise.all(Array.from({ length: 99 }, (_, index) => app.call('notes-create', { label: `Note ${parent.label.slice(-2)}-${index + 1}`, content: `Entry ${index + 1} of ${parent.label} about seeds number ${parent.label.slice(-2)}${index + 1}.`, parentId: parent.id }))); });
    assert(flatten((await app.call('notes-list')).items).length >= 2000);
    // While Notes is open every change used to reach the window and reload the whole tree (107 s for these pages); now
    // the changes are gathered. Counted rather than timed, so that a busy computer does not decide.
    const changes = app.events.slice(eventsBefore).filter(event => event.value?.type === 'notes-changed').length; times['change events for 2,000 pages'] = changes;
    assert(changes < 400, `${changes} change events reached the window for 2,000 new pages`);
    await page.reload({ waitUntil: 'commit', timeout: 60000 }); const start = performance.now(); await page.locator('[data-section="notes"]').first().waitFor({ timeout: 60000 }); times['window ready with 2,000 pages'] = Math.round(performance.now() - start); await page.waitForTimeout(300); await app.section('notes'); await row('Archive 20').waitFor({ timeout: 30000 }); times['opening Notes with 2,000 pages'] = Math.round(performance.now() - start);
    await measure('expanding a parent of 99 pages', async () => { await row('Archive 07').getByRole('button', { name: 'Expand Archive 07' }).click(); await row('Note 07-99').waitFor(); });
    await page.keyboard.press(`${mod}+k`); const input = page.getByRole('combobox', { name: 'Search pages and commands' });
    await measure('search among 2,000 pages', async () => { await input.fill('seeds number 1350'); await page.getByRole('option').filter({ hasText: 'Note 13-50' }).first().waitFor(); });
    await page.keyboard.press('Enter'); await titled('Note 13-50');
    await page.keyboard.press(`${mod}+Shift+P`); await page.getByRole('combobox', { name: 'Search pages…' }).fill('Archive 01');
    await measure('moving a page among 2,000', async () => { await page.keyboard.press('Enter'); await page.getByRole('status').filter({ hasText: /moved/ }).waitFor(); });
    const tree = (await app.call('notes-list')).items; assert(tree.find(item => item.label === 'Archive 01').children.some(item => item.label === 'Note 13-50'));
    await measure('opening a page among 2,000', async () => { await open(flatten(tree).find(item => item.label === 'Note 02-2').id); await titled('Note 02-2'); });
  });

  const report = Object.entries(times).map(([name, value]) => `${name}: ${value}${name.startsWith('change events') ? '' : ' ms'}`).join('\n  ');
  console.log(`  ${report}`);
  const errors = app.errors.filter(text => !/meeting recorder state|Failed to load resource|ERR_/.test(text)); assert.deepEqual(errors, []);
  console.log(`UI_NOTES_DAY_OK (${platform}): ${done.join(', ')}`);
} finally { await app.close(); }
process.exit();
