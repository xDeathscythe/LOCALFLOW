// The Ask panel, agents, skills, builders and the settings of AI and connections, with a stand-in for Codex.
//   node tests/ui-ai.test.mjs [screenshot folder] [theme] [width]
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openApp, removeFolder } from './ui-harness.mjs';

const [shots, theme = 'dark', width = '1280'] = process.argv.slice(2).filter(value => !['--mac', '--windows'].includes(value)), profile = mkdtempSync(join(tmpdir(), 'localflow-ui-ai-'));
for (const folder of ['', 'niwa/writing', 'niwa/workspace']) { mkdirSync(join(profile, folder), { recursive: true }); copyFileSync(fileURLToPath(new URL('fixtures/codex-app-server.cjs', import.meta.url)), join(profile, folder, 'app-server')); }
const app = await openApp({ profile, theme, viewport: { width: Number(width), height: 820 }, env: { LOCALFLOW_NIWA_CODEX_BIN: process.execPath, LOCALFLOW_CODEX_BIN: process.execPath, NODE_NO_WARNINGS: '1' } }), { page } = app;
const shot = async name => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(250); await page.screenshot({ path: join(shots, `${name}-${theme}-${width}.png`) }); } };
const panel = page.getByRole('complementary', { name: 'Ask AI' }), notes = (name, value) => app.call('notes-call', name, value);
page.on('dialog', dialog => void dialog.accept());
try {
  const plan = await app.call('notes-create', { label: 'Launch plan', content: 'The launch is on 12 March.' }), folder = await app.call('notes-create', { kind: 'folder', label: 'Archive' });
  await app.section('notes'); await page.getByRole('treeitem', { name: /Launch plan/ }).first().click(); await page.locator('.noteProse').waitFor();
  await page.getByRole('button', { name: 'Ask AI', exact: true }).click(); await panel.getByRole('button', { name: 'Summarise this page' }).waitFor(); await page.waitForFunction(() => !document.querySelector('.aiSuggestions button').disabled); await shot('ask');
  // Compare models: what the account says, and Unknown for speed, intelligence and cost.
  await panel.getByRole('button', { name: 'Compare models' }).click(); const compare = page.getByRole('dialog', { name: 'Compare models' }).or(page.locator('.aiModelCompare'));
  await compare.getByText('Fixture 1').waitFor(); assert.match(await compare.innerText(), /Low, Medium, High[\s\S]*Default: Medium/); assert.equal(await compare.locator('.aiUnknown').count(), 4, 'Description, speed, intelligence and cost are unknown.'); await shot('models'); await page.keyboard.press('Escape');
  // A question with sources; the source opens the page.
  await panel.getByRole('textbox', { name: 'Ask AI' }).fill('When is the launch?'); await page.keyboard.press('Enter');
  await panel.getByLabel('Sources').getByRole('button', { name: 'Launch plan' }).waitFor(); assert.match(await panel.getByLabel('Answer', { exact: true }).innerText(), /12 March/); await shot('answer');
  // A change waits for the user, shows the text, and can be undone.
  await panel.getByRole('textbox', { name: 'Ask AI' }).fill('Please add a line to this page'); await page.keyboard.press('Enter'); const approval = panel.locator('.aiApproval'); await approval.getByText('A line written by AI.').waitFor(); await shot('approval'); assert.doesNotMatch((await app.call('notes-read', plan.id)).content, /written by AI/);
  await approval.getByRole('button', { name: 'Allow', exact: true }).click(); await panel.getByText('Added to “Launch plan”').waitFor(); await page.locator('.noteProse').getByText('A line written by AI.').waitFor(); await shot('changed');
  await panel.getByRole('button', { name: 'Undo' }).click(); await panel.getByText('Undone').waitFor(); assert.doesNotMatch((await app.call('notes-read', plan.id)).content, /written by AI/);
  // Selected text joins the question; stop ends an answer.
  // The open page reloads after the undo; selecting before that would pick a block that is about to be replaced.
  await page.locator('.noteProse').getByText('A line written by AI.').waitFor({ state: 'detached' });
  await page.locator('.noteProse p').first().selectText(); await panel.getByText('Selected text').waitFor(); await panel.getByRole('textbox', { name: 'Ask AI' }).fill('wait forever'); await panel.getByRole('button', { name: 'Send' }).click(); await panel.getByRole('button', { name: 'Stop answer' }).click(); await panel.getByText('Stopped').waitFor(); assert.equal((await notes('aiChatRead', { id: (await notes('aiChatList'))[0].id })).messages.at(-2).context.some(item => item.kind === 'selection'), true);
  // Chat list: rename and find.
  await panel.locator('.askChatTitle').click(); await panel.getByRole('button', { name: /^Rename/ }).click(); await panel.getByRole('textbox', { name: 'Chat name' }).fill('Launch questions'); await page.keyboard.press('Enter'); await panel.locator('.askHistoryOpen', { hasText: 'Launch questions' }).waitFor(); await shot('chats'); await page.keyboard.press('Escape');
  // Skills: made here, used with "/".
  await panel.getByRole('tab', { name: 'Skills' }).click(); await panel.getByRole('button', { name: 'New skill' }).click(); await panel.getByLabel('Name', { exact: true }).fill('Weekly report'); await panel.getByLabel('Instruction', { exact: true }).fill('Turn this into a weekly report.'); await panel.getByRole('button', { name: 'Save', exact: true }).click(); await panel.getByText('Weekly report', { exact: true }).waitFor(); await shot('skills');
  await panel.getByRole('tab', { name: 'Chat' }).click(); await panel.getByRole('textbox', { name: 'Ask AI' }).pressSequentially('/'); await panel.getByRole('option', { name: 'Weekly report' }).click(); await panel.getByRole('button', { name: 'Remove skill Weekly report' }).click();
  await panel.getByRole('textbox', { name: 'Ask AI' }).pressSequentially('@'); await panel.getByRole('combobox', { name: 'Search pages' }).fill('launch'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await panel.getByRole('button', { name: 'Leave out the open page' }).waitFor();
  // The list requested before creation can arrive after the saved agent event.
  await page.evaluate(() => {
    const invoke = window.__harnessInvoke;
    let release;
    const saved = new Promise(resolve => { release = resolve; });
    window.__harnessInvoke = async (command, value) => {
      const response = await invoke(command, value);
      if (value?.method === 'notes-call' && value.args[0] === 'agentList') await saved;
      if (value?.method === 'notes-call' && value.args[0] === 'agentSave') release();
      return response;
    };
  });
  // An agent on one page.
  await panel.getByRole('tab', { name: 'Agents' }).click(); await shot('agents-empty'); await panel.getByRole('button', { name: 'New agent' }).click(); await panel.getByLabel('Name', { exact: true }).fill('Keeper'); await panel.getByLabel('What it does').fill('Read the launch plan.'); await panel.getByLabel('Trigger').selectOption('schedule'); await panel.getByLabel('Unit').selectOption('week'); await panel.getByLabel('Fri').check(); await shot('agent-form'); await panel.getByRole('button', { name: 'Save agent' }).click();
  await panel.getByText(/Every week on Fri at 09:00/).waitFor(); await panel.getByRole('button', { name: 'Run now' }).click(); await panel.getByText(/Done ·/).waitFor(); await shot('agent-run'); assert.equal((await notes('agentList'))[0].pages[0], plan.id);
  // A database from a description: proposal first, then made and opened.
  await panel.getByRole('tab', { name: 'Chat' }).click(); await panel.getByRole('button', { name: 'New chat' }).click(); await panel.getByRole('button', { name: 'Build a database…' }).click(); const dialog = page.getByRole('dialog', { name: 'Build a database' }); await dialog.getByLabel('Description').fill('Books I want to read'); await dialog.getByRole('button', { name: 'Show a proposal' }).click(); await dialog.getByText('Reading list').waitFor(); await shot('build'); await dialog.getByRole('button', { name: 'Create database' }).click(); await dialog.waitFor({ state: 'detached' }); await page.locator('.notesDatabasePage').getByText('Middlemarch').first().waitFor(); await shot('built');
  await panel.getByRole('button', { name: 'Write a formula…' }).click(); const formula = page.getByRole('dialog', { name: 'Write a formula' }); await formula.getByLabel('Description').fill('Twice the pages'); await formula.getByRole('button', { name: 'Show a proposal' }).click(); await formula.getByText('prop("Pages") * 2').waitFor(); await page.keyboard.press('Escape'); await formula.waitFor({ state: 'detached' });
  for (const name of ['Floating window', 'Full page', 'Side panel']) { await panel.getByRole('button', { name }).click(); await shot(name.toLowerCase().replace(' ', '-')); }
  await page.keyboard.press(process.argv.includes('--windows') ? 'Control+j' : 'Meta+j'); await panel.waitFor({ state: 'hidden' }); await page.keyboard.press(process.argv.includes('--windows') ? 'Control+j' : 'Meta+j'); await panel.waitFor();
  // Settings: AI off is said in the panel; a token is shown once and works.
  await app.section('settings'); await page.getByRole('tab', { name: 'AI', exact: true }).click(); await page.getByLabel('Use AI in Notes').waitFor(); await page.getByText('Connected', { exact: true }).waitFor(); await shot('settings-notes'); await page.getByLabel('Standing instructions').fill('Answer briefly.'); await page.keyboard.press('Tab'); await page.waitForFunction(() => document.querySelector('.settingSaved')); assert.equal((await notes('aiSettings')).instructions, 'Answer briefly.');
  await page.getByLabel('Use AI in Notes').uncheck(); await page.waitForTimeout(200); await page.getByRole('tab', { name: 'Notes', exact: true }).click(); await page.getByLabel('Full width on new pages').check(); await page.waitForTimeout(200); assert.equal((await app.call('notes-create', { label: 'Wide one' })).presentation.wide, true);
  await page.getByRole('tab', { name: 'Connections' }).click(); await notes('connectionsConfigure', { port: 20000 + process.pid % 20000 }); await page.getByText('Allow connections').click(); await page.getByText(/Running at http/).waitFor(); await page.getByRole('button', { name: 'New token' }).click(); await page.getByLabel('Name of the program').fill('Script'); await page.getByRole('radio', { name: 'All pages' }).check(); await page.getByRole('button', { name: 'Create token' }).click(); const secret = await page.locator('.localSecret code').innerText(); await page.getByText('How to connect').click(); await shot('connections');
  const { url } = await notes('connectionsState'); assert.equal((await fetch(`${url}/v1/pages/${plan.id}`, { headers: { Authorization: `Bearer ${secret}` } })).status, 200); await page.getByRole('button', { name: 'Done' }).click(); assert.equal(await page.getByText(secret).count(), 0);
  await app.section('notes'); await panel.getByText('AI is turned off').first().waitFor(); assert.equal(await panel.getByRole('button', { name: 'Send' }).isDisabled(), true); await shot('off');
  assert(folder.id); const errors = app.errors; assert.deepEqual(errors, []);
  console.log('UI_AI_OK: chat, sources, approval, undo, stop, skills, agents, builders, layouts, settings, connections');
} catch (error) { await shot('failed'); console.error(app.errors.slice(-5)); throw error; } finally { await app.close(); await removeFolder(profile); }
