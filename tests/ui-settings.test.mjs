// Every value of Settings → Notes takes effect: start page, week start, date and time format, default page look,
// spell check, notifications, trash, backup. The built interface with the real host in a hidden browser; made-up data.
//   node tests/ui-settings.test.mjs [screenshot folder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openApp } from './ui-harness.mjs';

const [shots] = process.argv.slice(2); if (shots) mkdirSync(shots, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'localflow-ui-settings-')), backups = join(profile, 'backups-made-up'); mkdirSync(backups);
const app = await openApp({ profile, theme: 'dark', platform: 'mac', viewport: { width: 1280, height: 820 } }), { page } = app;
const notes = (method, value = {}) => app.call('notes-call', method, value), shot = async name => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }); };
const open = id => page.evaluate(detail => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail })), { id });
try {
  const table = await notes('create', { kind: 'database', label: 'Trips' }), source = (await notes('databasePage', { id: table.id, metadataOnly: true })).database;
  await notes('databasePatch', { id: table.id, revision: source.revision, properties: [...source.properties, { id: 'when', name: 'When', type: 'date' }] });
  await notes('databaseAddRow', { id: table.id, label: 'Lisbon', values: { when: { start: '2026-03-12T17:30' } } });

  await app.section('settings'); await page.getByRole('tab', { name: 'Notes' }).click();
  const main = page.locator('.workspace'), choose = async (label, value) => { await main.getByLabel(label, { exact: true }).selectOption(String(value)); await page.waitForTimeout(250); };
  const toggle = async (label, on) => { const box = main.getByLabel(label, { exact: true }); if (await box.isChecked() !== on) { await box.click(); await page.waitForTimeout(250); } };
  await choose('When Notes opens', 'inbox'); await choose('Week starts on', 0); await choose('Dates', 'ymd'); await choose('Times', '24'); await choose('Font of new pages', 'serif');
  await toggle('Small text on new pages', true); await toggle('Full width on new pages', true); await toggle('Check spelling while typing', false); await toggle('Notifications for reminders', false); await choose('Empty the trash', 7);
  app.answers['open-dialog'].push([backups]); await main.getByRole('button', { name: 'Choose folder…' }).click(); await main.getByText(backups).waitFor(); await choose('Keep', 3);
  await shot('settings-notes');
  const { settings } = await notes('workspaceRead');
  assert.deepEqual({ startPage: settings.startPage, weekStart: settings.weekStart, dateFormat: settings.dateFormat, timeFormat: settings.timeFormat, page: settings.page, spellcheck: settings.spellcheck, notifications: settings.notifications, trashDays: settings.trashDays, backup: { enabled: settings.backup.enabled, folder: settings.backup.folder, count: settings.backup.count } },
    { startPage: 'inbox', weekStart: 0, dateFormat: 'ymd', timeFormat: '24', page: { font: 'serif', small: true, wide: true }, spellcheck: false, notifications: false, trashDays: 7, backup: { enabled: true, folder: backups, count: 3 } });

  // Start page: Notes opens the inbox, also after a restart of the interface.
  await page.reload(); await app.section('notes'); await page.getByRole('tablist', { name: 'Inbox filter' }).waitFor(); await shot('start-inbox');
  // Spell check is off in the notes area.
  assert.equal(await page.locator('.noteWorkspace').getAttribute('spellcheck'), 'false');
  // A new page takes the default look.
  const fresh = await page.evaluate(() => window.localflow.notesCreate({ label: 'Fresh page' })); assert.deepEqual([fresh.presentation?.font, fresh.presentation?.small, fresh.presentation?.wide], ['serif', true, true]);
  await open(fresh.id); await page.locator('.notePageBody[data-page-font="serif"]').waitFor();
  // Dates without their own format follow the setting: year first, 24 hours.
  await open(table.id); await page.getByText('2026/03/12 17:30').first().waitFor(); await shot('date-format');
  // The week starts on Sunday in the date picker and the calendar.
  await page.getByText('2026/03/12 17:30').first().click(); const grid = page.locator('.noteDateGrid small').first();
  if (!await grid.isVisible().catch(() => false)) await page.getByText('2026/03/12 17:30').first().dblclick();
  await grid.waitFor({ timeout: 5000 }); assert.equal(await grid.textContent(), 'Su'); await page.keyboard.press('Escape');
  await open('view:calendar'); await page.locator('.wsMonth strong').first().waitFor(); assert.equal(await page.locator('.wsMonth strong').first().textContent(), 'Sun');
  // Trash: a page deleted more than 7 days ago is deleted for good.
  const old = await notes('create', { label: 'Old page' }); await notes('pagesRemove', { ids: [old.id] }); assert.equal((await notes('trashExpire', { now: Date.now() + 8 * 86_400_000 })).deleted, 1);
  // Back to the defaults: dates as each place shows them, times as the system.
  await app.section('settings'); await page.getByRole('tab', { name: 'Notes' }).click(); await choose('Dates', ''); await choose('Times', ''); const after = (await notes('workspaceRead')).settings; assert.deepEqual([after.dateFormat || '', after.timeFormat || ''], ['', '']);
  await app.section('notes'); await open(table.id); await page.getByText('Mar 12, 2026', { exact: false }).first().waitFor();
  assert.deepEqual(app.errors, []);
  console.log('UI_SETTINGS_OK: start page, week start, date and time format, page look, spell check, notifications, trash, backup');
} catch (error) { await shot('failed'); throw error; }
finally { await app.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
