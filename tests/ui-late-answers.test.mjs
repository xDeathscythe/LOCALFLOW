// The interface when the answers of the store come late, as on a small or busy computer. What the user did last counts:
// a page clicked while Notes still starts opens and stays open; text typed in a page that is renamed elsewhere is saved.
//   node tests/ui-late-answers.test.mjs [--windows]   (needs npm run build:release)
import assert from 'node:assert/strict';
import { openApp } from './ui-harness.mjs';
import { seed } from './ui-database-fixture.mjs';

process.env.LOCALFLOW_TEST_LATE ||= '400';
const platform = process.argv.includes('--windows') ? 'windows' : 'mac', until = async (page, check, text) => { for (let i = 0; i < 150; i++) { if (await check()) return; await page.waitForTimeout(80); } assert.fail(text); };
const starts = async turn => {
  const app = await openApp({ platform }), { page } = app; page.setDefaultTimeout(20_000);
  try {
    await app.call('notes-create', { label: 'Other', content: 'x' }); const note = await app.call('notes-create', { label: 'Garden plan', content: 'Beans' }); // not the first page, which opens by itself
    await app.section('notes'); await page.locator('.notesPageTreeRow').filter({ hasText: 'Garden plan' }).first().click(); await page.waitForTimeout(1800);
    assert.equal(await page.locator('.richNoteEditor').first().getAttribute('data-note-id'), note.id, `start ${turn}: the clicked page is open`);
    // Renamed elsewhere, three times, while somebody types; every word is stored and the last title stays.
    await page.locator('.noteProse').first().getByText('Beans').click(); await page.keyboard.press('End');
    for (const [at, words] of [' and peas', ' and corn', ' and kale'].entries()) { await page.keyboard.type(words, { delay: 25 }); await app.call('notes-rename', { id: note.id, label: `Garden ${at}` }); await page.waitForTimeout(300); }
    await until(page, async () => (await app.call('notes-read', note.id)).content === 'Beans and peas and corn and kale', `start ${turn}: all words are saved`); await page.waitForTimeout(900);
    const saved = await app.call('notes-read', note.id); assert.equal(saved.label, 'Garden 2', 'the new title stays');
    if (turn === 1) {
      // Hold the refresh before it reaches the host, then remove the page under that read.
      await page.evaluate(id => {
        const invoke = window.__harnessInvoke;
        window.__harnessInvoke = async (command, value) => {
          if (value?.method !== 'notes-read' || value.args[0] !== id || window.resumeRead) return invoke(command, value);
          await new Promise(resolve => { window.resumeRead = resolve; });
          try { return await invoke(command, value); } finally { window.readFinished = true; }
        };
      }, note.id);
      await app.call('notes-rename', { id: note.id, label: 'Removed while reading' });
      await page.waitForFunction(() => !!window.resumeRead);
      await app.call('notes-remove', note.id);
      await page.evaluate(() => window.resumeRead());
      await page.waitForFunction(id => window.readFinished && !document.querySelector(`[data-note-id="${id}"]`), note.id);
      assert.equal(await page.locator('.errorBox').filter({ hasText: 'Note not found.' }).count(), 0);
    }
    assert.deepEqual(app.errors.filter(text => !/Failed to load resource|recorder state/.test(text)), []);
  } finally { await app.close(); }
};
// Undoing a paste takes several writes. What is pasted before the last one is through stays, and has its own undo step.
const undoes = async () => {
  const app = await openApp({ platform }), { page } = app, mod = platform === 'mac' ? 'Meta' : 'Control'; page.setDefaultTimeout(20_000);
  try {
    const db = await seed(app, { rows: 6 }), id = db.tasks.id, titles = async () => (await app.call('notes-databasePage', { id })).rows.map(row => row.values.title), before = await titles(); await db.open(); await db.view('All');
    const paste = text => page.evaluate(text => { const transfer = new DataTransfer(); transfer.setData('text/plain', text); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })); }, text), cell = page.locator(`.dbGridRow[data-row="${db.ids[1]}"] [data-property="title"]`);
    await page.locator(`.dbGridRow[data-row="${db.ids[0]}"] [data-property="title"]`).click(); await page.keyboard.press('Escape'); await paste(Array.from({ length: 12 }, (_, at) => `Pasted ${at}`).join('\n')); await until(page, async () => (await titles()).length === 12, 'twelve lines are rows');
    await cell.click(); await page.keyboard.press('Escape'); await page.keyboard.press(`${mod}+z`); await paste('Written during the undo'); await until(page, async () => (await titles()).length === 6, 'the paste is undone');
    await until(page, async () => (await titles())[1] === 'Written during the undo', 'what was pasted during the undo is stored'); await page.waitForTimeout(1500);
    assert.deepEqual(await titles(), before.map((title, at) => at === 1 ? 'Written during the undo' : title), 'the new value is not overwritten by the undo'); await until(page, async () => /Written during the undo/.test(await cell.innerText()), 'and shown');
    await page.keyboard.press(`${mod}+z`); await until(page, async () => (await titles())[1] === before[1], 'it has its own undo step');
    // Hold the acknowledgement for the inserted rows. A plain edit after Undo
    // must not be collected as another part of that still-open paste.
    await page.evaluate(() => {
      const invoke = window.__harnessInvoke;
      window.__harnessInvoke = async (command, value) => {
        const response = await invoke(command, value);
        if (value?.method === 'notes-databasePageAction' && value.args[0].rows) {
          await new Promise(resolve => { window.releasePaste = resolve; });
        }
        return response;
      };
    });
    await page.locator(`.dbGridRow[data-row="${db.ids[0]}"] [data-property="title"]`).click();
    await page.keyboard.press('Escape'); await paste(Array.from({ length: 9 }, (_, at) => `Again ${at}`).join('\n'));
    await page.waitForFunction(() => Boolean(window.releasePaste));
    await cell.click(); await page.keyboard.press('Escape'); await page.keyboard.press(`${mod}+z`);
    await page.keyboard.type('Plain edit'); await page.keyboard.press('Enter');
    await page.evaluate(() => window.releasePaste());
    await until(page, async () => { const all = await titles(); return all.length === 6 && all[1] === 'Plain edit'; }, 'the plain cell edit survives the queued undo');
    await page.keyboard.press(`${mod}+z`);
    await until(page, async () => (await titles())[1] === before[1], 'undo takes back just the plain edit');
    assert.deepEqual(await titles(), before);
    // Leave the table before the add answer reaches it. No render should be required to cancel.
    const removals = () => app.calls.filter(([name, method]) => name === 'notes-call' && method === 'databaseRowsRemove').length;
    const removed = removals();
    await page.locator('.dbNewRow button').last().click(); await page.keyboard.press('Escape');
    await page.keyboard.press(`${mod}+k`);
    await page.getByRole('combobox', { name: 'Search pages and commands' }).waitFor();
    await page.keyboard.press('Escape');
    await db.view('Board');
    await until(page, () => removals() > removed, 'Escape cancels the pending request');
    await until(page, async () => (await titles()).length === 6, 'the new empty row is gone');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
};
await Promise.all([...[1, 2].map(starts), undoes()]);
console.log(`UI_LATE_ANSWERS_OK (${platform}): a page clicked during the start, text typed while the page is renamed, paste and cell edits during undo, Escape during row creation`);
process.exit(0);
