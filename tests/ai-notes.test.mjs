import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createNotesService } from '../host/notes-service.mjs';
import { createAiService } from '../host/notes/ai/service.mjs';
import { createNotesAccess, undoChanges } from '../host/notes/ai/access.mjs';
import { nextRun } from '../host/notes/ai/schedule.mjs';
import { readAttachment } from '../host/notes/ai/files.mjs';
import { openZip } from '../host/notes/zip.mjs';
import { toCsv, toDocx, toXlsx } from '../host/notes/ai/export.mjs';
import { FakeClient } from './ai-fixture.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-ai-'));
let service; const events = [], notes = createNotesService(directory, change => service?.notesChanged(change));
const until = async (check, name = 'condition') => { for (let i = 0; i < 400; i++) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 10)); } throw new Error(`Timed out: ${name}`); };
const create = () => createAiService({ directory, binary: () => '', getNotes: async () => notes, notify: (name, event) => events.push(event), native: async () => join(directory, 'answer.docx'), Client: FakeClient, getMemory: async () => ['Likes short answers'], timing: { agents: { settle: 30 }, autofill: { settle: 30 } } });
service = create(); const ai = service.methods;
const test = async (name, run) => { try { await run(); } catch (error) { error.message = `${name}: ${error.message}`; throw error; } };
try {
  const project = await notes.create({ label: 'Project Aurora', content: 'The launch is on 12 March. Budget 4000 EUR.' }), child = await notes.create({ label: 'Risks', parentId: project.id, content: 'Supplier may be late.' }), secret = await notes.create({ label: 'Diary', content: 'Private launch thoughts.' });

  await test('access: scope, search, rich text, undo', async () => {
    const journal = [], access = createNotesAccess({ notes, pages: [project.id], write: true, journal });
    assert.deepEqual((await access.search({ query: 'launch' })).results.map(item => item.id), [project.id]);
    assert.equal((await access.read({ id: `localflow-note://${child.id}#block-x` })).title, 'Risks');
    await assert.rejects(access.read({ id: secret.id }), /not shared/); await assert.rejects(access.create({ title: 'Loose' }), /parent/); await assert.rejects(access.trash({ id: project.id }), /shared itself/);
    await assert.rejects(createNotesAccess({ notes }).append({ id: project.id, markdown: 'x' }), /Only reading/);
    // A rich page keeps its other blocks and marks.
    const rich = { type: 'doc', content: [{ type: 'callout', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Due ' }, { type: 'text', marks: [{ type: 'bold' }], text: 'Mon' }, { type: 'text', text: 'day morning' }] }] }, { type: 'paragraph', content: [{ type: 'text', text: 'End' }] }] };
    const page = await notes.create({ label: 'Rich', parentId: project.id, content: 'Due **Mon**day morning\n\nEnd', document: rich });
    await access.replace({ id: page.id, find: 'Monday', replacement: 'Friday' }); await access.append({ id: page.id, markdown: '## Next\n\n- [ ] Call' });
    const now = await notes.read(page.id); assert.equal(now.document.content[0].type, 'callout'); assert.deepEqual(now.document.content[0].content[0].content.map(run => run.text), ['Due ', 'Friday', ' morning']); assert.deepEqual(now.document.content[0].content[0].content[1].marks, [{ type: 'bold' }]);
    assert.equal(now.document.content.at(-1).type, 'taskList'); assert.match(now.content, /Next/);
    await undoChanges(notes, journal); assert.deepEqual((await notes.read(page.id)).document, rich);
    await access.append({ id: page.id, markdown: 'More' }); const entry = [journal.at(-1)]; const latest = await notes.read(page.id); await notes.save({ ...latest, label: 'Changed by hand' });
    await assert.rejects(undoChanges(notes, entry), /changed again later/);
  });

  let base;
  await test('databases: build, rows, options, undo', async () => {
    const journal = [], access = createNotesAccess({ notes, write: true, journal });
    base = await access.createDatabase({ title: 'Tasks', properties: [{ name: 'Task', type: 'title' }, { name: 'State', type: 'select', options: ['Open', 'Done'] }, { name: 'Due', type: 'date' }, { name: 'Hours', type: 'number' }, { name: 'Labels', type: 'multi_select' }], views: [{ name: 'Board', type: 'board', groupBy: 'State' }], rows: [{ title: 'Write plan', properties: { State: 'open', Due: '2026-12-25 → 2026-12-28', Hours: '1,250', Labels: ['home', 'urgent'] } }] });
    const { rows, total } = await access.query({ id: base.id }); assert.equal(total, 1);
    assert.deepEqual(rows[0].properties, { Task: 'Write plan', State: 'Open', Due: '2026-12-25 → 2026-12-28', Hours: 1250, Labels: ['home', 'urgent'] });
    await access.editRow({ pageId: rows[0].pageId, properties: { State: 'Waiting', Hours: 3 } }); assert.equal((await access.read({ id: rows[0].pageId })).properties.State, 'Waiting');
    assert((await access.read({ id: base.id })).properties.find(item => item.name === 'State').options.includes('Waiting'));
    await assert.rejects(access.editRow({ pageId: rows[0].pageId, properties: { Due: 'tomorrow' } }), /needs a date/); await assert.rejects(access.addRow({ id: base.id, title: 'x', properties: { Nope: 1 } }), /no property/);
    await undoChanges(notes, [journal.at(-1)]); assert.equal((await access.read({ id: rows[0].pageId })).properties.State, 'Open');
    await access.changeSchema({ id: base.id, addProperties: [{ name: 'Summary', type: 'text' }], renameProperties: { Hours: 'Effort' } }); assert((await access.read({ id: base.id })).properties.some(item => item.name === 'Effort'));
  });

  await test('writing: tasks, stream, schema, off, not connected, cancel', async () => {
    FakeClient.play = async ({ say, input }) => { say('Short '); await new Promise(resolve => setTimeout(resolve, 80)); say('text'); return JSON.parse(input).sourceText ? 'Short text' : 'Draft'; };
    assert.equal(await ai.aiRun({ task: 'shorter', text: 'A long text', requestId: 'r1' }), 'Short text'); assert(events.some(event => event.type === 'run' && event.requestId === 'r1' && event.text.startsWith('Short')));
    const { thread } = FakeClient.calls.at(-1); assert.equal(thread.sandbox, 'read-only'); assert.equal(thread.ephemeral, true); assert.deepEqual(thread.dynamicTools, []); assert.equal(thread.config['features.shell_tool'], false); assert.equal(thread.config.web_search, 'disabled');
    assert.equal(await ai.aiRun({ task: 'draft', prompt: 'A letter' }), 'Draft'); await assert.rejects(ai.aiRun({ task: 'improve', text: '' }), /no text/); await assert.rejects(ai.aiRun({ task: 'translate', text: 'x' }), /language/); await assert.rejects(ai.aiRun({ task: 'constructor', text: 'x' }), /Unknown/);
    FakeClient.play = async () => '{"tags":["a"]}'; assert.deepEqual(await ai.aiRun({ task: 'ask', text: 'x', prompt: 'Tags', schema: { type: 'object' } }), { tags: ['a'] });
    FakeClient.play = () => new Promise(() => {}); const stopped = assert.rejects(ai.aiRun({ task: 'improve', text: 'x', requestId: 'r2' }), /Stopped/); await until(() => FakeClient.open === 1); assert.equal(await ai.aiCancel({ requestId: 'r2' }), true); await stopped; assert.equal(FakeClient.open, 0);
    await ai.aiSettingsSave({ enabled: false }); await assert.rejects(ai.aiRun({ task: 'improve', text: 'x' }), /turned off/); assert.equal((await ai.aiStatus()).enabled, false); await assert.rejects(ai.aiSettingsSave({ approval: 'never' }), /Invalid/); await ai.aiSettingsSave({ enabled: true });
    FakeClient.connected = false; await assert.rejects(ai.aiRun({ task: 'improve', text: 'x' }), /No AI account is connected/); assert.equal((await ai.aiStatus({ refresh: true })).connected, false); FakeClient.connected = true; assert.equal((await ai.aiStatus({ refresh: true })).models[0].label, 'Fixture model');
  });

  await test('a start that stops at once is repeated', async () => {
    let starts = 0; class Flaky extends FakeClient { async initialize() { if (++starts < 3) throw new Error('Codex service stopped. Reconnect Niwa.'); } }
    const { createAiClient } = await import('../host/notes/ai/client.mjs'), flaky = createAiClient({ directory, binary: () => '', Client: Flaky }); FakeClient.play = async () => 'Third start'; assert.equal(await flaky.run({ instructions: '', input: 'x' }), 'Third start'); assert.equal(starts, 3);
  });

  await test('chat: sources, approval, undo, retry, restart', async () => {
    await ai.aiSettingsSave({ instructions: 'Answer in one line.' });
    FakeClient.play = async ({ tool, thread, input }) => {
      assert.match(thread.developerInstructions, /Answer in one line/); assert.match(thread.developerInstructions, /Likes short answers/); assert.match(input, /<open_page/); assert.match(input, /<selected_text>/);
      const found = await tool('notes_search', { query: 'launch' }); await tool('notes_read', { id: found.value.results[0].id });
      const declined = await tool('notes_append', { id: project.id, markdown: 'Declined text' }), allowed = await tool('notes_append', { id: project.id, markdown: 'Added by AI' });
      return `${declined.ok} ${allowed.ok}. See [Project Aurora](localflow-note://${project.id}).`;
    };
    const file = join(directory, 'facts.csv'); writeFileSync(file, 'a,b\n1,2');
    const { chatId } = await ai.aiChatSend({ text: 'When is the launch?', pageId: project.id, selection: '12 March', files: [file] });
    const first = await until(() => events.find(event => event.type === 'approval' && event.chatId === chatId)); assert.equal(first.approval.after, 'Declined text'); assert.equal(first.approval.page.title, 'Project Aurora'); await ai.aiChatApprove({ chatId, id: first.approval.id, allow: false });
    const second = await until(() => events.find(event => event.type === 'approval' && event.approval.after === 'Added by AI')); await assert.rejects(ai.aiChatRemove({ id: 'nope' }), /not found/); await ai.aiChatApprove({ chatId, id: second.approval.id, allow: true });
    const chat = await until(async () => { const value = await ai.aiChatRead({ id: chatId }); return !value.running && value; }), answer = chat.messages.at(-1);
    assert.match(answer.text, /^false true/); assert.deepEqual(answer.sources, [{ id: project.id, title: 'Project Aurora' }]); assert.equal(answer.changes.length, 1); assert.equal(answer.changes[0].undo, undefined); assert.deepEqual(chat.messages[0].context.map(item => item.kind), ['open', 'selection', 'file']);
    assert.match((await notes.read(project.id)).content, /Added by AI/); await assert.rejects(ai.aiChatRetry({ chatId, messageId: chat.messages[0].id }), /Undo the changes/);
    await ai.aiChatUndo({ chatId, messageId: answer.id }); assert.doesNotMatch((await notes.read(project.id)).content, /Added by AI/);
    FakeClient.play = async ({ input }) => /<conversation>/.test(input) ? 'Follow-up' : 'Again'; await ai.aiChatRetry({ chatId, messageId: answer.id, text: 'Ask again' });
    const again = await until(async () => { const value = await ai.aiChatRead({ id: chatId }); return !value.running && value; }); assert.deepEqual(again.messages.map(message => message.text), ['Ask again', 'Again']);
    await ai.aiChatSend({ chatId, text: 'And now?' }); await until(async () => !(await ai.aiChatRead({ id: chatId })).running); assert.equal((await ai.aiChatRead({ id: chatId })).messages.at(-1).text, 'Follow-up');
    // Plan mode offers no writing tools.
    FakeClient.play = async ({ thread }) => { assert(!thread.dynamicTools.some(item => item.name === 'notes_create')); return 'Plan'; }; const plan = await ai.aiChatSend({ text: 'Tidy up', mode: 'plan' }); await until(async () => !(await ai.aiChatRead({ id: plan.chatId })).running); assert.equal((await ai.aiChatRead({ id: plan.chatId })).messages.at(-1).text, 'Plan');
    await ai.aiChatChange({ id: chatId, title: 'Launch', pinned: true }); assert.equal((await ai.aiChatList({ search: 'ask again' }))[0].title, 'Launch');
    service.close(); service = create(); assert.equal((await service.methods.aiChatList())[0].id, chatId); assert.equal((await service.methods.aiChatRead({ id: chatId })).messages.length, 4); Object.assign(ai, service.methods);
  });

  await test('skills and builders', async () => {
    const saved = await ai.aiPromptSave({ name: 'Weekly report', prompt: 'Write as a report.', favorite: true }); FakeClient.play = async ({ input }) => JSON.parse(input).request; assert.equal(await ai.aiRun({ task: 'ask', text: 'x', skillId: saved.id }), 'Write as a report.');
    const page = await notes.create({ label: 'House style', content: 'No jargon.' }); await ai.aiPromptSave({ ...saved, pageId: page.id, prompt: '' }); assert.match(await ai.aiPromptText({ id: saved.id }), /No jargon/); await ai.aiPromptRemove({ id: saved.id }); assert.equal((await ai.aiPrompts()).length, 0);
    const built = { title: 'Books', description: 'What I read', properties: [{ name: 'Book', type: 'title', options: [], formula: null, numberFormat: null }, { name: 'State', type: 'select', options: ['Reading'], formula: null, numberFormat: null }], views: [{ name: 'All', type: 'table', groupBy: null, dateProperty: null, sorts: [] }], rows: [{ title: 'Emma', values: [{ property: 'State', value: 'Reading' }] }] };
    FakeClient.play = async () => JSON.stringify(built); const value = await ai.aiBuild({ kind: 'database', prompt: 'My books' }), made = await ai.aiBuildApply({ kind: 'database', value }); assert.equal((await createNotesAccess({ notes }).query({ id: made.id })).rows[0].properties.State, 'Reading'); await ai.aiUndo({ id: made.undoId }); await assert.rejects(createNotesAccess({ notes }).read({ id: made.id }), /No page/);
  });

  await test('autofill: chosen rows, new rows, undo', async () => {
    const { database } = await notes.databasePage({ id: base.id, metadataOnly: true }), summary = database.properties.find(item => item.name === 'Summary');
    await assert.rejects(ai.autofillRun({ id: base.id, rowIds: ['x'], property: summary.id }), /Set what AI/);
    await notes.databasePatch({ id: base.id, revision: database.revision, properties: database.properties.map(item => item === summary ? { ...item, autofill: { kind: 'summary', onCreate: true } } : item) });
    FakeClient.play = async ({ input }) => JSON.stringify({ value: `About ${JSON.parse(input).title}` });
    const row = (await notes.databasePage({ id: base.id })).database.rows[0], result = await ai.autofillRun({ id: base.id, rowIds: [row.id, 'missing'], property: summary.id }); assert.equal(result.done, 1); assert.equal(result.failed.length, 1);
    const value = async id => (await notes.databaseRow({ id: base.id, rowId: id })).database.rows[0].values[summary.id]; assert.equal(await value(row.id), 'About Write plan'); await ai.aiUndo({ id: result.undoId }); assert.equal(await value(row.id), null);
    await service.start(); const added = await createNotesAccess({ notes, write: true }).addRow({ id: base.id, title: 'New task', markdown: 'Some text' }); await until(async () => await value(added.pageId) === 'About New task', 'automatic autofill');
  });

  await test('agents: grants, triggers, log, undo, loop guard', async () => {
    await assert.rejects(ai.agentSave({ name: 'A', instructions: 'x', pages: [] }), /Choose the pages/); await assert.rejects(ai.agentSave({ name: 'A', instructions: 'x', pages: 'all', trigger: { type: 'property_changed', targetId: base.id } }), /property/);
    FakeClient.play = async ({ tool, input }) => { const blocked = await tool('notes_read', { id: secret.id }), written = await tool('notes_append', { id: project.id, markdown: 'Agent note' }); return `${blocked.ok} ${written.ok} ${/New page/.test(input)}`; };
    const agent = await ai.agentSave({ name: 'Keeper', instructions: 'Keep a log', pages: [project.id], write: true, approval: 'auto', trigger: { type: 'page_added', targetId: project.id } });
    await notes.create({ label: 'Trigger page', parentId: project.id }); const [run] = await until(async () => { const runs = await ai.agentRuns({ id: agent.id }); return runs[0]?.status === 'done' && runs; }, 'agent run'); assert.equal(run.text, 'false true true'); assert.equal(run.reason, 'New page');
    await new Promise(resolve => setTimeout(resolve, 120)); assert.equal((await ai.agentRuns({ id: agent.id })).length, 1); await ai.agentUndo({ runId: run.id }); assert.doesNotMatch((await notes.read(project.id)).content, /Agent note/);
    await ai.agentPause({ id: agent.id, paused: true }); await notes.create({ label: 'Ignored', parentId: project.id }); await new Promise(resolve => setTimeout(resolve, 120)); assert.equal((await ai.agentRuns({ id: agent.id })).length, 1);
    const asking = await ai.agentSave({ name: 'Asker', instructions: 'Ask', pages: [project.id], write: true, trigger: { type: 'schedule', repeat: { every: 1, unit: 'day', start: '2026-01-01', time: '09:00' } } }); assert(asking.nextAt > Date.now()); await ai.agentRun({ id: asking.id });
    const waiting = await until(async () => { const [value] = await ai.agentRuns({ id: asking.id }); return value?.approvals.length && value; }); assert.equal(waiting.status, 'waiting'); await ai.agentApprove({ runId: waiting.id, id: waiting.approvals[0].id, allow: false }); await until(async () => (await ai.agentRuns({ id: asking.id }))[0].status === 'done'); assert.equal((await ai.agentRuns({ id: asking.id }))[0].text, 'false false false');
    const watcher = await ai.agentSave({ name: 'Watcher', instructions: 'Report', pages: 'all', trigger: { type: 'page_removed', targetId: project.id } }); FakeClient.play = async ({ input, tool }) => { assert.match((await tool('localflow_help', {})).value, /Ask AI/); return /Removed: Ignored/.test(input) ? 'Seen' : 'Missed'; };
    await notes.remove((await notes.list()).items.find(item => item.id === project.id).children.find(item => item.label === 'Ignored').id); await until(async () => (await ai.agentRuns({ id: watcher.id }))[0]?.text === 'Seen', 'removed page'); await ai.agentRemove({ id: watcher.id });
    assert.equal((await ai.agentDuplicate({ id: agent.id })).paused, true); await ai.agentRemove({ id: agent.id }); assert(!(await ai.agentList()).some(item => item.id === agent.id));
  });

  await test('schedule', () => {
    const at = (...parts) => new Date(...parts).getTime(), repeat = value => ({ every: 1, unit: 'day', start: '2026-01-05', time: '09:00', ...value });
    assert.equal(nextRun(repeat(), at(2026, 0, 1)), at(2026, 0, 5, 9)); assert.equal(nextRun(repeat(), at(2026, 0, 5, 9)), at(2026, 0, 6, 9)); assert.equal(nextRun(repeat({ every: 3 }), at(2026, 0, 6)), at(2026, 0, 8, 9));
    assert.equal(nextRun(repeat({ unit: 'week', every: 2, weekdays: [1, 5] }), at(2026, 0, 5, 10)), at(2026, 0, 9, 9)); assert.equal(nextRun(repeat({ unit: 'week', every: 2, weekdays: [1, 5] }), at(2026, 0, 9, 10)), at(2026, 0, 19, 9));
    assert.equal(nextRun(repeat({ unit: 'month', monthDay: 31 }), at(2026, 1, 1)), at(2026, 1, 28, 9)); assert.equal(nextRun(repeat({ unit: 'year' }), at(2026, 5, 1)), at(2027, 0, 5, 9)); assert.equal(nextRun(repeat({ end: '2026-01-06' }), at(2026, 0, 6, 9)), null); assert.throws(() => nextRun(repeat({ time: '9' }), 0), /Choose/);
    assert.equal(new Date(nextRun(repeat(), at(2026, 2, 28, 10))).getHours(), 9); assert.equal(new Date(nextRun(repeat(), at(2026, 9, 24, 10))).getHours(), 9);
  });

  await test('files in and out', async () => {
    const markdown = '# Report\n\nA **bold** [link](https://example.com) & more\n\n- [x] Done\n- Item\n  - Inner\n\n## Costs\n\n| Name | Amount |\n| --- | --- |\n| Čaj, green | 12.5 |\n| =1+1 | 007 |';
    writeFileSync(join(directory, 'a.docx'), toDocx('Report', markdown)); writeFileSync(join(directory, 'a.xlsx'), toXlsx(markdown));
    const word = (await readAttachment(join(directory, 'a.docx'))).text, sheet = (await readAttachment(join(directory, 'a.xlsx'))).text; assert.match(word, /A bold link & more/); assert.match(word, /Čaj, green \| 12\.5/); assert.match(sheet, /## Costs\nName,Amount\n"Čaj, green",12\.5\n=1\+1,007/);
    const zip = openZip(readFileSync(join(directory, 'a.xlsx'))); assert(!zip.read(zip.entries.find(item => item.name === 'xl/worksheets/sheet1.xml')).toString().includes('<f>')); zip.close(); assert.equal(toCsv(markdown), '\ufeffName,Amount\r\n"Čaj, green",12.5\r\n=1+1,007');
    assert.equal(await ai.aiExport({ title: 'Report', markdown, format: 'docx' }), join(directory, 'answer.docx')); writeFileSync(join(directory, 'x.bin'), Buffer.from([0, 1, 2])); await assert.rejects(readAttachment(join(directory, 'x.bin')), /not a file type/);
    const content = 'BT /F1 12 Tf 72 700 Td (Hello \\(PDF\\)) Tj 0 -14 Td [(Sec) 20 (ond) -300 (line)] TJ ET', pdf = `%PDF-1.4\n1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n2 0 obj <</Type /Pages /Kids [3 0 R] /Count 1>> endobj\n3 0 obj <</Type /Page /Parent 2 0 R /Contents 4 0 R /Resources <</Font <</F1 5 0 R>>>>>> endobj\n4 0 obj <</Length ${content.length}>>\nstream\n${content}\nendstream endobj\n5 0 obj <</Type /Font /Subtype /Type1 /BaseFont /Helvetica>> endobj\ntrailer <</Root 1 0 R>>`;
    writeFileSync(join(directory, 'a.pdf'), pdf); assert.equal((await readAttachment(join(directory, 'a.pdf'))).text, '[Page 1]\nHello (PDF)\nSecond line');
  });
  assert.equal(FakeClient.open, 0, 'every client was closed');
  console.log('AI_NOTES_OK: scoped access, undo, writing, chat, skills, builders, autofill, agents, schedule, files');
} finally { service.close(); await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
