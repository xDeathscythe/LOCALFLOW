// Last small rows through the interface, with a stand-in for the AI account (tests/fixtures/codex-app-server.cjs):
// fill right and peek keys, AI autofill and autofill by an agent, a formula from words, Ask AI from the search,
// the picture of the assistant, and the commands of the calendar in the search.
//   node tests/ui-small-rows.test.mjs [--windows] [--light]   (needs npm run build:release)
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openApp } from './ui-harness.mjs';
import { seed } from './ui-database-fixture.mjs';

const platform = process.argv.includes('--windows') ? 'windows' : 'mac', mod = platform === 'mac' ? 'Meta' : 'Control', theme = process.argv.includes('--light') ? 'light' : 'dark', shots = process.env.LOCALFLOW_SHOTS;
const profile = mkdtempSync(join(tmpdir(), 'localflow-ui-small-'));
for (const folder of ['', 'niwa/writing', 'niwa/workspace']) { mkdirSync(join(profile, folder), { recursive: true }); copyFileSync(fileURLToPath(new URL('fixtures/codex-app-server.cjs', import.meta.url)), join(profile, folder, 'app-server')); }
const app = await openApp({ profile, platform, theme, viewport: { width: 1500, height: 900 }, env: { LOCALFLOW_NIWA_CODEX_BIN: process.execPath, LOCALFLOW_CODEX_BIN: process.execPath, NODE_NO_WARNINGS: '1' } }), { page } = app; page.setDefaultTimeout(8000);
const until = async (check, text) => { for (let i = 0; i < 200; i++) { try { if (await check()) return; } catch { /* not yet */ } await page.waitForTimeout(60); } if (shots) await page.screenshot({ path: join(shots, `small-rows-fail-${platform}.png`) }).catch(() => {}); assert.fail(text); };
const shot = async name => { if (shots) { mkdirSync(shots, { recursive: true }); await page.waitForTimeout(200); await page.screenshot({ path: join(shots, `small-${name}-${platform}-${theme}.png`) }); } };
const key = keys => page.keyboard.press(keys), step = async (name, run) => { try { await run(); } catch (error) { error.message = `${name}: ${error.message}`; throw error; } };
const db = await seed(app, { rows: 4 }), id = db.tasks.id, read = async row => (await app.call('notes-databaseRow', { id, rowId: db.ids[row] })).rows[0].values;
const cell = (row, property) => page.locator(`.dbGridRow[data-row="${db.ids[row]}"] [data-property="${property}"]`);
const pick = async (row, property) => { await cell(row, property).click(); await until(() => page.locator('.dbGridInput[data-typing],.dbPopover').count(), `editor of ${property}`); await key('Escape'); await until(async () => !(await page.locator('.dbGridInput[data-typing],.dbPopover').count()), `editor of ${property} closes`); };
try {
  await db.open(); await db.view('All');
  await step('fill right', async () => {
    await pick(1, 'cost'); await key('Shift+ArrowRight'); await key(`${mod}+r`); await until(async () => (await read(1)).share === (await read(1)).cost, 'the cell on the right gets the value');
  });
  await step('peek keys', async () => {
    await cell(1, 'title').hover(); await page.locator(`.dbGridRow[data-row="${db.ids[1]}"]`).getByRole('button', { name: 'Open row page' }).click(); const peek = page.locator('.dbPeek'); await peek.waitFor();
    const title = async () => (await peek.getAttribute('aria-label')) || ''; const first = await title(); await peek.focus(); await key('Control+Shift+j'); await until(async () => await title() !== first, 'next row'); await key('Control+Shift+k'); await until(async () => await title() === first, 'previous row'); await key('Escape'); await peek.waitFor({ state: 'detached' });
  });
  await step('AI autofill', async () => {
    await page.locator('[role=columnheader][data-column="notes"]').click(); await page.getByRole('menuitem', { name: 'Edit property' }).click();
    const pane = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Filled by AI' }) }).last(); await pane.waitFor();
    const choose = async (label, option) => { await pane.getByRole('button', { name: label, exact: true }).click(); await page.locator('[role=menu],[role=listbox]').last().getByText(option, { exact: true }).click(); };
    await choose('AI autofill', 'Summary of the page');
    await until(async () => (await app.call('notes-databasePage', { id, metadataOnly: true })).database.properties.find(item => item.id === 'notes').autofill?.kind === 'summary', 'the setting is stored');
    await pane.getByRole('button', { name: /^Fill 4 rows now/ }).click(); await until(async () => (await read(0)).notes === 'Filled by AI' && (await read(3)).notes === 'Filled by AI', 'the column is filled by the stand-in model');
    await until(async () => (await cell(0, 'notes').innerText()).includes('Filled by AI'), 'and shown');
    // The same property, filled by an agent that also searches, again every week.
    await choose('Filled by', 'Agent with search'); await pane.getByRole('switch', { name: 'Search the web too' }).click(); await choose('Fill again', 'Every week');
    await until(async () => JSON.stringify((await app.call('notes-databasePage', { id, metadataOnly: true })).database.properties.find(item => item.id === 'notes').autofill?.agent) === JSON.stringify({ web: true, every: 'week' }), 'the agent setting is stored'); await shot('agent-autofill');
    await app.call('notes-databasePatch', { id, revision: (await app.call('notes-databasePage', { id, metadataOnly: true })).database.revision, rows: [{ id: db.ids[2], values: { notes: null } }] });
    await pane.getByRole('button', { name: /^Fill 4 rows now/ }).click(); await until(async () => (await read(2)).notes === 'Filled by AI', 'the agent fills too');
    await key('Escape');
  });
  await step('formula from words', async () => {
    await page.locator('[role=columnheader][data-column="double"]').click(); await page.getByRole('menuitem', { name: 'Edit property' }).click();
    await page.getByRole('button', { name: 'Edit formula' }).click();
    const dialog = page.locator('.dbFormula'); await dialog.waitFor(); await dialog.getByRole('textbox', { name: 'Describe the formula' }).fill('twice the pages'); await dialog.getByRole('button', { name: 'Write it' }).click();
    await until(async () => (await dialog.getByRole('textbox', { name: 'Formula expression' }).inputValue()) === 'prop("Pages") * 2', 'the stand-in model writes the formula'); await dialog.getByText('Twice the number of pages.').waitFor(); await shot('formula-ai');
    await dialog.getByRole('textbox', { name: 'Formula expression' }).press('Escape'); await dialog.waitFor({ state: 'detached' });
  });
  await step('Ask AI from the search', async () => {
    await key(`${mod}+k`); const input = page.getByRole('combobox', { name: 'Search pages and commands' }); await input.fill('When is the launch'); const ask = page.getByRole('option', { name: /Ask AI: “When is the launch”/ }); await ask.waitFor(); await shot('search-ask'); await ask.click();
    const panel = page.getByRole('complementary', { name: 'Ask AI' }); await until(async () => /12 March/.test(await panel.getByLabel('Answer', { exact: true }).last().innerText()), 'the answer comes in the panel');
  });
  await step('picture of the assistant', async () => {
    await app.call('notes-call', 'aiSettingsSave', { name: 'Robin', icon: '🦊' }); const panel = page.getByRole('complementary', { name: 'Ask AI' });
    await until(async () => (await panel.locator('.aiAnswerBy').last().innerText()).includes('Robin'), 'answers carry the name'); assert.equal(await panel.locator('.aiAnswerBy .aiFace').last().innerText(), '🦊'); await shot('assistant-face');
    await page.keyboard.press(`${mod}+j`);
  });
  await step('calendar commands', async () => {
    await app.call('notes-call', 'workspaceSave', { calendar: { ...(await app.call('notes-call', 'workspaceRead')).calendar, view: 'month', sources: [{ id, property: 'when', color: 'blue' }] } });
    await key(`${mod}+p`); await page.getByRole('combobox', { name: 'Search pages and commands' }).fill('>calendar'); await key('Enter'); await page.locator('.wsCalendar').waitFor();
    const input = page.getByRole('combobox', { name: 'Search pages and commands' }), heading = page.locator('.wsCalendar .wsHeading h2');
    await key(`${mod}+k`); await page.locator('.wsResultsLabel').filter({ hasText: 'Calendar' }).waitFor(); assert.match(await page.getByRole('option').first().innerText(), /Go to today/); await shot('calendar-commands');
    await input.fill('Week view'); await page.getByRole('option', { name: /Week view/ }).first().waitFor(); await key('Enter'); await until(async () => (await app.call('notes-call', 'workspaceRead')).calendar.view === 'week', 'the view changes');
    const before = await heading.innerText(); await key(`${mod}+k`); await input.fill('in 3 weeks'); await page.getByRole('option', { name: /^Go to / }).first().waitFor(); await key('Enter'); await until(async () => await heading.innerText() !== before, 'a date in words moves the calendar');
    await key(`${mod}+k`); await input.fill('Hide Garden'); await page.getByRole('option', { name: /Hide Garden plan/ }).waitFor(); await key('Enter'); await until(async () => (await app.call('notes-call', 'workspaceRead')).calendar.sources[0].hidden === true, 'a calendar is hidden');
    await key(`${mod}+k`); await input.fill('Show Garden'); await page.getByRole('option', { name: /Show Garden plan/ }).waitFor(); await key('Enter'); await until(async () => !(await app.call('notes-call', 'workspaceRead')).calendar.sources[0].hidden, 'and shown again');
    const rows = (await app.call('notes-databasePage', { id })).database.rows.length; await key(`${mod}+k`); await input.fill('Order seeds tomorrow 3pm'); await page.getByRole('option', { name: /New event “Order seeds”/ }).waitFor(); await key('Enter');
    await until(async () => (await app.call('notes-databasePage', { id })).database.rows.length === rows + 1, 'the event is made in the database');
    const made = (await app.call('notes-databasePage', { id })).database.rows.find(row => /Order seeds/.test(JSON.stringify(row.values.title))); assert.match(made.values.when.start, /T15:00$/);
  });
  assert.deepEqual(app.errors.filter(text => !/Failed to load resource/.test(text)), []);
  console.log(`UI_SMALL_ROWS_OK (${platform}, ${theme}): fill right, peek keys, AI and agent autofill, formula from words, Ask AI from search, assistant picture, calendar commands`);
} finally { await app.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
process.exit(0);
