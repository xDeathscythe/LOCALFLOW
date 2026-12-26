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
    const saved = await app.call('notes-read', note.id); assert.equal(saved.label, 'Garden 2', 'the new title stays'); assert.deepEqual(app.errors.filter(text => !/Failed to load resource|recorder state/.test(text)), []);
  } finally { await app.close(); }
};
// Undoing a paste takes several writes. What is pasted before the last one is through stays, and has its own undo step.
const undoes = async () => {
  const app = await openApp({ platform }), { page } = app, mod = platform === 'mac' ? 'Meta' : 'Control'; page.setDefaultTimeout(20_000);
  try {
    const db = await seed(app, { rows: 6 }), id = db.tasks.id, titles = async () => (await app.call('notes-databasePage', { id })).rows.map(row => row.values.title), before = await titles(); await db.open(); await db.view('All');
    const paste = text => page.evaluate(text => { const transfer = new DataTransfer(); transfer.setData('text/plain', text); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })); }, text), cell = page.locator(`.dbGridRow[data-row="${db.ids[1]}"] [data-property="title"]`);
    await page.locator(`.dbGridRow[data-row="${db.ids[0]}"] [data-property="title"]`).click(); await page.keyboard.press('Escape'); await paste(Array.from({ length: 12 }, (_, at) => `Pasted ${at}`).join('\n')); await until(page, async () => (await titles()).length === 12, 'twelve lines are rows');
    await cell.click(); await page.keyboard.press('Escape'); await page.keyboard.press(`${mod}+z`); await paste('Written during the undo'); await until(page, async () => (await titles()).length === 6, 'the paste is undone'); await page.waitForTimeout(1500);
    assert.deepEqual(await titles(), before.map((title, at) => at === 1 ? 'Written during the undo' : title), 'the new value is not overwritten by the undo'); await until(page, async () => /Written during the undo/.test(await cell.innerText()), 'and shown');
    await page.keyboard.press(`${mod}+z`); await until(page, async () => (await titles())[1] === before[1], 'it has its own undo step');
  } finally { await app.close(); }
};
await Promise.all([...[1, 2].map(starts), undoes()]);
console.log(`UI_LATE_ANSWERS_OK (${platform}): a page clicked during the start, text typed while the page is renamed, a paste during an undo`);
process.exit(0);
