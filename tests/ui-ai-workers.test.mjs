// Hidden interface and feature host. All four programs are local stand-ins.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openApp, removeFolder } from './ui-harness.mjs';

const profile = realpathSync(mkdtempSync(join(tmpdir(), 'ui-workers-'))), folder = join(profile, 'work folder');
const cli = fileURLToPath(new URL('fixtures/board-worker.cjs', import.meta.url));
mkdirSync(folder);
for (const dir of ['', 'niwa/writing', 'niwa/workspace']) {
  mkdirSync(join(profile, dir), { recursive: true });
  copyFileSync(new URL('fixtures/codex-app-server.cjs', import.meta.url), join(profile, dir, 'app-server'));
}
const platform = process.argv.includes('--windows') ? 'windows' : 'mac', theme = process.argv.find(value => value.startsWith('--theme='))?.slice(8) || (platform === 'mac' ? 'dark' : 'light');
const app = await openApp({ profile, platform, theme, env: {
  HOME: profile, ...(process.platform === 'darwin' ? { SHELL: '/bin/sh' } : {}), USERPROFILE: profile, LOCALFLOW_NIWA_CODEX_BIN: process.execPath,
  LOCALFLOW_CLAUDE_BIN: cli, LOCALFLOW_CODEX_BIN: cli, LOCALFLOW_CURSOR_BIN: cli, NODE_NO_WARNINGS: '1',
} });
const { page } = app, panel = page.getByRole('complementary', { name: 'Ask AI' });
const action = name => panel.getByRole('button', { name, exact: true });
const input = panel.getByRole('textbox', { name: 'Ask AI' });
try {
  const { id } = await app.call('notes-call', 'databaseFromTable', { label: 'Work', header: true, table: [['Task'], ['Sketch']] });
  const { database } = await app.call('notes-databasePage', { id });
  await app.call('notes-databasePatch', { id, revision: database.revision, properties: [...database.properties,
    { id: 'state', type: 'status', name: 'State', options: ['Ready', 'Working', 'Done', 'Failed'].map(name => ({ name, color: 'blue', group: 'todo' })) }] });
  await app.section('notes');
  await page.getByRole('treeitem', { name: /Work/ }).first().click();
  await page.locator('.notesDatabasePage').getByText('Sketch').first().waitFor();
  await page.getByRole('button', { name: 'Ask AI', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.aiSuggestions button:enabled'));
  await input.fill('Show the launch date'); await action('Send').click();
  await panel.getByText(/The launch is on/).first().waitFor();
  await action('Send').waitFor();
  await action('Compare models').click();
  await page.locator('.aiModelCompare').getByText('1 answer', { exact: true }).waitFor();
  assert.match(await page.locator('.aiModelCompare').innerText(), /s to first words[\s\S]*words\/s/);
  await page.keyboard.press('Escape');
  await panel.getByRole('tab', { name: 'Agents' }).click(); await action('New agent').click();
  await panel.getByLabel('Name', { exact: true }).fill('Builder');
  await panel.getByLabel('What it does').fill('Sketch the change.');
  await panel.getByLabel('Trigger').selectOption('task');
  await panel.getByRole('group', { name: 'Page to watch' }).getByRole('option', { name: /Work/ }).click();
  await panel.getByRole('combobox', { name: /^Property/ }).selectOption('state');
  await panel.getByLabel('Is a task when').selectOption('Ready');
  const worker = panel.getByRole('combobox', { name: 'Worker', exact: true });
  assert.equal(await worker.inputValue(), '');
  await action('Check installed agents').click();
  await worker.locator('option[value=cursor]:enabled').waitFor({ state: 'attached' });
  await worker.selectOption('cursor');
  await panel.getByLabel('While it works').selectOption('Working');
  await panel.getByLabel('When it is done').selectOption('Done');
  await panel.getByLabel('If it fails or stops').selectOption('Failed');
  assert(await action('Save agent').isDisabled());
  app.answers['open-dialog'].push([folder]); await action('Choose working folder…').click();
  await action('Save agent').click();
  await panel.getByText(/Cursor Agent ·/).first().waitFor();
  const now = (await app.call('notes-databasePage', { id })).database;
  await app.call('notes-databasePatch', { id, revision: now.revision, rows: [{ id: now.rows[0].id, values: { state: 'Ready' } }] });
  await panel.locator('.aiRun').getByText('Completed by cursor', { exact: true }).first().waitFor({ timeout: 20000 });
  await panel.getByRole('tab', { name: 'Chat' }).click();
  const task = 'Check my project files';
  await input.fill(task); await action('Tools outside the notes').click();
  for (const accept of [false, true]) {
    const dialog = page.waitForEvent('dialog');
    const click = action('Send draft to Stormy…').click();
    const prompt = await dialog;
    assert(prompt.message().includes(task)); assert(prompt.message().includes('Only this text'));
    if (accept) await prompt.accept(); else await prompt.dismiss();
    await click;
    if (!accept) { assert.equal(await input.inputValue(), task); assert(!app.calls.some(([name]) => name === 'niwa-send')); }
  }
  await page.locator('.niwaPage').getByText(task, { exact: true }).waitFor();
  assert.deepEqual(app.calls.filter(([name]) => name === 'niwa-send'), [['niwa-send', task]]);
  assert.deepEqual(app.errors, []);
  console.log('UI_AI_WORKERS_OK', platform, theme);
} catch (error) { console.error(app.errors, (await page.locator('body').innerText()).slice(-1400)); throw error; }
finally { await app.close(); await removeFolder(profile); }
