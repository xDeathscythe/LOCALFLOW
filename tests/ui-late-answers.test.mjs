// The interface when the answers of the store come late, as on a small or busy computer. What the user did last counts:
// a page clicked while Notes still starts opens and stays open; text typed in a page that is renamed elsewhere is saved.
//   node tests/ui-late-answers.test.mjs [--windows]   (needs npm run build:release)
import assert from 'node:assert/strict';
import { openApp } from './ui-harness.mjs';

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
await Promise.all([1, 2, 3].map(starts));
console.log(`UI_LATE_ANSWERS_OK (${platform}): a page clicked during the start, text typed while the page is renamed`);
process.exit(0);
