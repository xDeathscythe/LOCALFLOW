// A real host restart with no window flush, including edits to the same cell from elsewhere.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openApp } from './ui-harness.mjs';
import { seed } from './ui-database-fixture.mjs';

process.env.LOCALFLOW_TEST_LATE ||= '400';
const platform = process.argv.includes('--windows') ? 'windows' : 'mac';
const profile = mkdtempSync(join(tmpdir(), 'lf-field-drafts-')), folder = join(profile, 'note-drafts', 'database');
const drafts = () => !existsSync(folder) ? [] : readdirSync(folder).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(join(folder, name), 'utf8')));
let app;
const until = async (check, why) => {
  for (let at = 0; at < 200; at++) { if (await check()) return; await app.page.waitForTimeout(50); }
  assert.fail(why);
};
try {
  app = await openApp({ profile, platform });
  const db = await seed(app, { rows: 5 }), id = db.tasks.id;
  const read = async row => (await app.call('notes-databaseRow', { id, rowId: db.ids[row] })).rows[0].values;
  const cell = (page, row, key) => page.locator(`.dbGridRow[data-row="${db.ids[row]}"] [data-property="${key}"]`);
  const open = async () => {
    const page = await app.openWindow();
    await page.locator('[data-section="notes"]').first().click();
    await page.locator('.notesPageTreeRow').filter({ hasText: 'Garden plan' }).first().click();
    await page.locator('.dbGridRow').first().waitFor();
    return page;
  };
  await db.open(); await db.view('All');
  const page = app.page;
  await cell(page, 0, 'title').click(); await page.locator('.dbGridInput').fill('Discard me');
  await page.keyboard.press('Escape');
  await cell(page, 1, 'title').click(); await page.locator('.dbGridInput').fill('Saved after restart');
  await until(() => drafts().some(entry => entry.value === 'Saved after restart'), 'a cell reaches disk during typing');
  const rich = await open();
  await cell(rich, 2, 'notes').click(); await rich.locator('.dbRichField').fill('Recovered remarks');
  const panel = await open();
  await panel.getByRole('button', { name: 'Database actions' }).click();
  await panel.getByLabel('View description').fill('Recovered view description');
  const conflict = await open();
  await cell(conflict, 3, 'title').click(); await conflict.locator('.dbGridInput').fill('Conflicting text');
  await db.patch(id, { rows: [{ id: db.ids[3], values: { title: 'Newer saved text' } }] });
  await until(() => drafts().length === 4, 'each window owns its draft and Escape drops its draft');
  assert.equal((await read(1)).title, 'Water the seedlings');
  assert.deepEqual(await app.call('notes-call', 'databaseDraftRecover'), { restored: 0, review: [] });
  await app.close({ crash: true }); app = await openApp({ profile, platform });
  await app.section('notes');
  const notice = app.page.getByRole('status').filter({ hasText: 'Unsaved database edits were restored' });
  await notice.waitFor();
  assert.equal((await read(0)).title, 'Turn the compost');
  assert.equal((await read(1)).title, 'Saved after restart');
  assert.equal((await read(2)).notes, 'Recovered remarks');
  assert.equal((await read(3)).title, 'Newer saved text');
  assert.equal((await app.call('notes-databasePage', { id })).database.views.find(view => view.id === 'table').description, 'Recovered view description');
  assert.equal(await notice.locator('textarea').inputValue(), 'Conflicting text');
  await notice.getByRole('button', { name: 'Discard drafts' }).click();
  await until(() => !drafts().length, 'recovered and dismissed drafts are retired');
  assert.deepEqual(app.errors, []);
  console.log(`UI_DATABASE_RECOVERY_OK (${platform})`);
} finally {
  await app?.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
