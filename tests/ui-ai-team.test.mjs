// The Ask panel with people, days, charts and database changes; an agent that takes tasks from a board. With a stand-in for Codex.
//   node tests/ui-ai-team.test.mjs [screenshot folder] [theme] [width]
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openApp, removeFolder } from './ui-harness.mjs';

const [shots, theme = 'dark', width = '1280'] = process.argv.slice(2).filter(value => !['--mac', '--windows'].includes(value)), profile = mkdtempSync(join(tmpdir(), 'localflow-ui-team-'));
for (const folder of ['', 'niwa/writing', 'niwa/workspace']) { mkdirSync(join(profile, folder), { recursive: true }); copyFileSync(fileURLToPath(new URL('fixtures/codex-app-server.cjs', import.meta.url)), join(profile, folder, 'app-server')); }
writeFileSync(join(profile, 'niwa/connectors.json'), JSON.stringify({ weather: { command: 'nothing', args: [], enabled: true } }));
const app = await openApp({ profile, theme, viewport: { width: Number(width), height: 820 }, env: { LOCALFLOW_NIWA_CODEX_BIN: process.execPath, LOCALFLOW_CODEX_BIN: process.execPath, NODE_NO_WARNINGS: '1' } }), { page } = app;
const shot = async name => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(300); await page.screenshot({ path: join(shots, `${name}-${theme}-${width}.png`) }); } };
const panel = page.getByRole('complementary', { name: 'Ask AI' }), notes = (name, value) => app.call('notes-call', name, value), input = panel.getByRole('textbox', { name: 'Ask AI' });
page.on('dialog', dialog => void dialog.accept());
const ask = async text => { await input.fill(text); await panel.getByRole('button', { name: 'Send' }).click(); };
try {
  const { id } = await notes('databaseFromTable', { label: 'Tasks', header: true, table: [['Task', 'Hours'], ['Paint', '3'], ['Clean', '1'], ['Move', '5']] }), { database } = await app.call('notes-databasePage', { id }), hours = database.properties.find(item => item.name === 'Hours');
  await app.call('notes-databasePatch', { id, revision: database.revision, properties: [...database.properties.map(item => item === hours ? { ...item, type: 'number' } : item), { id: 'state', name: 'State', type: 'status', options: [{ name: 'Open', color: 'red', group: 'todo' }, { name: 'For Keeper', color: 'blue', group: 'todo' }, { name: 'Done', color: 'green', group: 'complete' }] }, { id: 'owner', name: 'Owner', type: 'person' }], rows: database.rows.map((row, index) => ({ id: row.id, values: { [hours.id]: [3, 1, 5][index], state: ['Open', 'Done', 'Open'][index], ...(index ? {} : { owner: [{ name: 'Bo' }] }) } })) });
  await app.section('notes'); await page.getByRole('treeitem', { name: /Tasks/ }).first().click(); await page.locator('.notesDatabasePage').getByText('Paint').first().waitFor();
  await page.getByRole('button', { name: 'Ask AI', exact: true }).click(); await page.waitForFunction(() => { const button = document.querySelector('.aiSuggestions button'); return button && !button.disabled; });
  // People and days as context.
  await input.pressSequentially('@'); await panel.getByRole('tab', { name: 'People' }).click(); await panel.getByRole('button', { name: 'Bo', exact: true }).click(); await panel.getByRole('tab', { name: 'Days' }).click(); await panel.getByRole('button', { name: 'This week' }).click(); await shot('context'); await page.keyboard.press('Escape');
  await panel.getByRole('button', { name: 'Leave out Bo' }).waitFor(); await panel.getByRole('button', { name: 'Leave out This week' }).waitFor(); await ask('What does this person do?'); await panel.getByText('Bo has 1 task.').waitFor();
  // A question answered with a chart, which can become a view.
  await ask('Show the hours as a chart'); const chart = panel.getByRole('region', { name: 'Chart: Hours by state' }); await chart.locator('.dbMark path').first().waitFor(); await shot('chart'); assert.equal(await chart.locator('.dbMark path').count(), 2);
  await chart.getByRole('button', { name: 'Keep as view' }).click(); await page.locator('.notesDatabasePage').getByRole('tab', { name: /Hours by state/ }).waitFor(); await shot('kept');
  // A change of a view in words: said first, made after a yes, taken back with undo.
  await ask('Show only the urgent ones'); const approval = panel.locator('.aiApproval'); await approval.getByText(/Change view Table: new name Open tasks · filter: State is Open · sorted by Hours ↓/).waitFor(); await shot('view-approval'); await approval.getByRole('button', { name: 'Allow', exact: true }).click(); await panel.getByText('The view shows open tasks now.').waitFor();
  assert.equal((await app.call('notes-databasePage', { id, metadataOnly: true })).database.views[0].name, 'Open tasks'); await panel.getByRole('button', { name: 'Undo' }).click(); await panel.getByText('Undone').waitFor(); assert.equal((await app.call('notes-databasePage', { id, metadataOnly: true })).database.views[0].name, 'Table');
  // Tools outside the notes are off until they are switched on.
  await panel.getByRole('button', { name: 'Tools outside the notes' }).click(); assert.equal(await panel.getByRole('checkbox', { name: /Browser/ }).isChecked(), false); await panel.getByRole('checkbox', { name: /weather/ }).check(); await shot('tools'); await panel.getByRole('button', { name: 'Tools outside the notes' }).click();
  // The talk gets an icon and becomes a page. Enter comes before the slowly loaded emoji list and still counts.
  let slowed = 0; await page.route(/\/assets\/emoji-[^/]*\.js$/, async route => { slowed++; await new Promise(resolve => setTimeout(resolve, 900)); await route.continue(); });
  await panel.locator('.askChatTitle').click(); await panel.getByRole('button', { name: /^Icon of/ }).click(); await page.getByRole('textbox', { name: 'Search emoji' }).fill('rocket'); await page.keyboard.press('Enter'); await panel.locator('.askHistoryRow .noteEmojiIcon').waitFor(); assert.equal(slowed, 1, 'the list was slow'); await shot('chats');
  await panel.getByRole('button', { name: /as a page$/ }).click(); await page.locator('.noteProse').getByRole('heading', { name: 'Show the hours as a chart' }).waitFor(); await page.locator('.noteProse table').first().waitFor(); await shot('talk-page'); await page.keyboard.press('Escape');
  // An agent that takes a row of the board as its task and answers on it.
  await panel.getByRole('tab', { name: 'Agents' }).click(); await panel.getByRole('button', { name: 'New agent' }).click(); await panel.getByLabel('Name', { exact: true }).fill('Keeper'); await panel.getByLabel('What it does').fill('Do the task.'); await panel.getByLabel('Trigger').selectOption('task'); await panel.getByRole('group', { name: 'Page to watch' }).getByRole('option', { name: /Tasks/ }).click();
  await panel.getByRole('combobox', { name: /^Property/ }).selectOption('state'); await panel.getByLabel('Is a task when').selectOption('For Keeper'); await panel.getByLabel('When it is done').selectOption('Done'); await panel.getByRole('radio', { name: 'All pages' }).check(); await panel.getByText('Change these pages').click(); await panel.getByRole('combobox', { name: 'Changes' }).selectOption('review'); await shot('agent-form'); await panel.getByRole('button', { name: 'Save agent' }).click(); await panel.getByText(/When a row of “Tasks” becomes “For Keeper”/).waitFor();
  const state = await app.call('notes-databasePage', { id }), row = state.database.rows.find(item => item.values.title === 'Move' || Object.values(item.values).includes('Move')); await app.call('notes-databasePatch', { id, revision: state.database.revision, rows: [{ id: row.id, values: { state: 'For Keeper' } }] });
  await panel.getByText('New task', { exact: true }).waitFor({ timeout: 15_000 }); await panel.getByText(/^Done ·/).waitFor({ timeout: 15_000 }); await shot('agent-task'); assert.equal((await app.call('notes-databaseRow', { id, rowId: row.id })).database.rows[0].values.state, 'Done'); assert.equal((await notes('commentsList', { pageId: row.pageId })).threads[0].comments[0].by, 'Keeper');
  assert((await notes('workspaceRead')).people.some(person => person.name === 'Keeper' && person.agent), 'agents can be mentioned with @');
  assert.deepEqual(app.errors, []); console.log('UI_AI_TEAM_OK: people, days, chart, view change, tools, icon, talk as page, board task');
} catch (error) { await shot('failed'); console.error(app.errors.slice(-5)); throw error; } finally { await app.close(); await removeFolder(profile); }
