// The chat with people, days, databases, connectors, a browser and charts; agents that are mentioned, get tasks from a board and hand work on.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createNotesService } from '../host/notes-service.mjs';
import { createAiService } from '../host/notes/ai/service.mjs';
import { createExternalTools } from '../host/notes/ai/external.mjs';
import { createNotesAccess } from '../host/notes/ai/access.mjs';
import { FakeClient } from './ai-fixture.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-team-')); mkdirSync(join(directory, 'niwa'));
// A small MCP server started as a program, as the user's own connectors are.
const server = join(directory, 'server.cjs'); writeFileSync(server, `
const send = value => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\\n');
require('node:readline').createInterface({ input: process.stdin }).on('line', line => { const { id, method, params } = JSON.parse(line); if (id === undefined) return;
  if (method === 'initialize') return send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'weather', version: '1' } } });
  if (method === 'tools/list') return send({ id, result: { tools: [{ name: 'forecast', description: 'Weather', inputSchema: { type: 'object' } }] } });
  if (method === 'tools/call') return send({ id, result: { content: [{ type: 'text', text: 'Rain in ' + params.arguments.city }] } });
  send({ id, error: { code: -32601, message: 'Unknown method' } }); });`);
writeFileSync(join(directory, 'niwa/connectors.json'), JSON.stringify({ weather: { command: process.execPath, args: [server], enabled: true }, off: { command: 'nothing', args: [], enabled: false } }));
const visited = [], web = { tools: () => [{ name: 'browser', parameters: { type: 'object', properties: {} }, execute: async (_, args) => { visited.push(args.action); return { content: [{ type: 'text', text: JSON.stringify({ url: args.url || 'https://shop.example/cart', title: 'Shop' }) }] }; } }], closeSession: async () => {}, close: async () => {} };
const claudeTask = { id: 'c1', status: 'running', activity: 'Reading', approvals: [] }, claude = { every: 10, sent: '', start: async text => { claude.sent = text; claudeTask.status = 'running'; setTimeout(() => Object.assign(claudeTask, { status: 'done', result: 'Claude did it' }), 60); return claudeTask; }, read: async () => claudeTask, stop: async () => {} };
let service; const events = [], inbox = [], notes = createNotesService(directory, change => service?.notesChanged(change));
service = createAiService({ directory, binary: () => '', getNotes: async () => notes, notify: (_, event) => events.push(event), native: async () => null, Client: FakeClient, claude, inbox: async value => { inbox.push(value); }, calendar: async () => [{ title: 'Dentist', start: '2026-12-22T09:00' }], external: createExternalTools({ directory: join(directory, 'niwa'), web }), timing: { agents: { settle: 30 }, autofill: { settle: 30 } } });
const ai = service.methods, until = async (check, name = 'condition') => { for (let i = 0; i < 500; i++) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 10)); } throw new Error(`Timed out: ${name}`); }, pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const test = async (name, run) => { try { await run(); } catch (error) { error.message = `${name}: ${error.message}`; throw error; } };
const finished = chatId => until(async () => { const chat = await ai.aiChatRead({ id: chatId }); return !chat.running && chat; }, 'answer'), runsOf = (id, count = 1) => until(async () => { const runs = await ai.agentRuns({ id }); return runs.length >= count && runs.every(run => !['running', 'waiting'].includes(run.status)) && runs; }, 'agent runs');
try {
  const access = createNotesAccess({ notes, write: true }), page = await notes.create({ label: 'Plan', content: 'Ask [@Bo](localflow-person:Bo)' }), secret = await notes.create({ label: 'Diary' });
  const board = await access.createDatabase({ title: 'Board', properties: [{ name: 'Task', type: 'title' }, { name: 'State', type: 'status', options: ['Open', 'For Keeper', 'Working', 'Checked'] }, { name: 'Hours', type: 'number' }, { name: 'Due', type: 'date' }, { name: 'Owner', type: 'person' }], rows: [{ title: 'Paint', properties: { State: 'Open', Hours: 3, Due: '2026-12-22', Owner: ['Bo'] } }, { title: 'Clean', properties: { State: 'Checked', Hours: 1 } }] });

  await test('context: people, days, databases', async () => {
    FakeClient.play = async ({ input }) => { assert.match(input, /<person name="Bo">[^<]*Paint/); assert.match(input, /<days from="2026-12-22"[^<]*Dentist/); assert.match(input, /<chosen_page[^>]*kind="database">[^<]*firstRows[^<]*Clean/); return 'Read'; };
    const { chatId } = await ai.aiChatSend({ text: 'What about Bo?', pageIds: [board.id], people: ['Bo'], dates: [{ from: '2026-12-22', label: 'Tuesday' }] }), chat = await finished(chatId); assert.equal(chat.messages.at(-1).text, 'Read', chat.messages.at(-1).error); assert.deepEqual(chat.messages[0].context.map(item => item.kind), ['page', 'person', 'date']);
  });

  await test('charts in an answer, kept as a view, talk as a page', async () => {
    FakeClient.play = async ({ tool }) => { const chart = await tool('notes_chart', { id: board.id, type: 'bar', x: 'State', value: { aggregation: 'sum', property: 'Hours' }, title: 'Hours by state' }); assert(chart.ok, chart.value); return 'Most hours are **open**.'; };
    const { chatId } = await ai.aiChatSend({ text: 'Hours by state?' }), chat = await finished(chatId), answer = chat.messages.at(-1); assert.equal(answer.charts.length, 1, answer.error); assert.deepEqual(answer.charts[0].data.points.filter(point => point.value).map(point => point.value), [3, 1]); assert.equal(answer.sources[0].id, board.id);
    const kept = await ai.aiChartSave({ chart: answer.charts[0] }); assert.equal((await access.read({ id: board.id, setup: true })).views.at(-1).chart.x.property, 'State'); assert.equal(kept.databaseId, board.id);
    const saved = await ai.aiChatPage({ id: chatId }), text = (await notes.read(saved.id)).content; assert.match(text, /^## Hours by state\?\n\nMost hours are \*\*open\*\*\.\n\n\*\*Hours by state\*\*\n\n\| State \| Value \|/); assert.match(text, /\| Open \| 3 \|/);
  });

  await test('connectors and browser ask, and remember what is always allowed', async () => {
    assert.deepEqual((await ai.aiStatus()).connectors.map(item => item.id), ['weather', 'off']);
    FakeClient.play = async ({ thread }) => { assert(!thread.dynamicTools.some(tool => /connector|browser/.test(tool.name))); return 'Nothing outside'; }; const plain = await finished((await ai.aiChatSend({ text: 'Hi' })).chatId); assert.equal(plain.messages.at(-1).text, 'Nothing outside', plain.messages.at(-1).error);
    FakeClient.play = async ({ tool }) => { const list = await tool('connector_tools', { connector: 'weather' }), first = await tool('connector_call', { connector: 'weather', name: 'forecast', arguments: { city: 'Rome' } }), second = await tool('connector_call', { connector: 'weather', name: 'forecast', arguments: { city: 'Oslo' } }), off = await tool('connector_call', { connector: 'off', name: 'x', arguments: {} }); const site = await tool('browser', { action: 'open', url: 'https://shop.example/' }), click = await tool('browser', { action: 'click', selector: '#buy' }); return JSON.stringify([/forecast/.test(JSON.stringify(list.value)), first.value, second.value, off.ok, site.ok, click.ok]); };
    // "Make changes" is about notes: outside tools still ask.
    const { chatId } = await ai.aiChatSend({ text: 'Weather?', connectors: ['weather', 'off'], browser: true, approval: 'auto' }), asked = [];
    const answer = async allow => { const approval = await until(async () => (await ai.aiChatRead({ id: chatId })).approvals[0], 'approval'); asked.push(approval.title); await ai.aiChatApprove({ chatId, id: approval.id, allow }); };
    await answer('all'); await answer(true); await answer(false); const chat = await finished(chatId), text = chat.messages.at(-1).text; assert.deepEqual(asked, ['Use “forecast” of weather', 'Open shop.example in the browser', 'Click on shop.example'], chat.messages.at(-1).error);
    assert.deepEqual(JSON.parse(text), [true, 'Rain in Rome', 'Rain in Oslo', false, true, false]); assert.deepEqual(visited, ['open']); assert.equal(chat.allowAll, undefined);
  });

  await test('pictures only from an account that makes them', async () => {
    FakeClient.play = async ({ thread }) => String(Boolean(thread.config['features.image_generation'])); assert.equal((await finished((await ai.aiChatSend({ text: 'Draw' })).chatId)).messages.at(-1).text, 'false');
    FakeClient.images = true; const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(400, 1)]).toString('base64'); FakeClient.play = async ({ image }) => { image({ status: 'completed', revisedPrompt: 'A boat', result: png, failure: null }); return 'Here it is.'; };
    await ai.aiStatus({ refresh: true }); const chat = await finished((await ai.aiChatSend({ text: 'Draw a boat' })).chatId); assert.match(chat.messages.at(-1).text, /^Here it is\.\n\n!\[A boat\]\(localflow-asset:\/\/[a-f0-9]{32}\/picture-\d+\.png\)$/, chat.messages.at(-1).error); FakeClient.images = false;
  });

  let keeper;
  await test('an agent answers when it is mentioned', async () => {
    FakeClient.play = async ({ input }) => /Mentioned/.test(input) ? `Answer to ${/please check/.test(input) ? 'the comment' : 'the page'}. Ask [@Keeper](localflow-person:Keeper)` : 'Other';
    keeper = await ai.agentSave({ name: 'Keeper', instructions: 'Keep order', pages: [page.id, board.id], write: true, approval: 'auto', mention: true, trigger: { type: 'manual' } }); assert.deepEqual(service.people().map(person => person.name), ['Keeper']); await assert.rejects(ai.agentSave({ name: 'keeper', instructions: 'x', pages: 'all' }), /this name/);
    const thread = await notes.call('commentsSave', { pageId: page.id, thread: { id: 't1', kind: 'page', resolved: false, comments: [{ id: 'k1', text: '[@Keeper](localflow-person:Keeper) please check', by: 'Me' }] } });
    await runsOf(keeper.id); const { threads } = await notes.call('commentsList', { pageId: page.id }); assert.equal(threads.length, 1); assert.equal(threads[0].id, thread.id); assert.equal(threads[0].comments[1].by, 'Keeper'); assert.match(threads[0].comments[1].text, /Answer to the comment/); assert.equal(inbox.at(-1).title, 'Keeper');
    const now = await notes.read(page.id); await notes.save({ ...now, content: `${now.content}\n\n[@Keeper](localflow-person:Keeper) sum this up` }); await runsOf(keeper.id, 2); await pause(150); assert.equal((await ai.agentRuns({ id: keeper.id })).length, 2, 'its own comments start nothing'); assert.equal((await notes.call('commentsList', { pageId: page.id })).threads.length, 2);
    const other = await notes.read(secret.id); await notes.save({ ...other, content: '[@Keeper](localflow-person:Keeper)' }); await until(() => inbox.some(item => /cannot answer here/.test(item.title)), 'refusal'); assert.equal((await ai.agentRuns({ id: keeper.id })).length, 2);
    const [run] = await ai.agentRuns({ id: keeper.id }); await ai.agentUndo({ runId: run.id }); assert.equal((await notes.call('commentsList', { pageId: page.id })).threads.length, 1);
  });

  await test('tasks from a board', async () => {
    const property = (await notes.databasePage({ id: board.id, metadataOnly: true })).database.properties.find(item => item.name === 'State'), states = [];
    await assert.rejects(ai.agentSave({ ...keeper, trigger: { type: 'task', targetId: board.id, property: property.id } }), /Choose the value/);
    await ai.agentSave({ ...keeper, trigger: { type: 'task', targetId: board.id, property: property.id, value: 'For Keeper', working: 'Working', done: 'Checked' } });
    const { rows } = await access.query({ id: board.id }), state = async id => (await access.read({ id })).properties.State; FakeClient.play = async ({ input }) => { assert.match(input, /<task id="[^"]+" title="(Paint|Wash)">/); states.push(await state(input.match(/<task id="([^"]+)"/)[1])); await pause(40); return 'Painted.'; };
    await access.editRow({ pageId: rows[0].pageId, properties: { State: 'For Keeper' } }); await until(() => states.length === 1, 'first task'); const added = await access.addRow({ id: board.id, title: 'Wash', properties: { State: 'For Keeper' } });
    await runsOf(keeper.id, 4); assert.deepEqual(states, ['Working', 'Working']); assert.equal(await state(rows[0].pageId), 'Checked'); assert.equal(await state(added.pageId), 'Checked'); assert.equal((await notes.call('commentsList', { pageId: rows[0].pageId })).threads[0].comments[0].text, 'Painted.');
  });

  await test('agents hand work on, with an end', async () => {
    const make = (name, extra) => ai.agentSave({ name, instructions: `Work as ${name}`, pages: [page.id], write: true, approval: 'auto', trigger: { type: 'manual' }, ...extra }); const third = await make('Third'), second = await make('Second', { helpers: [third.id] }), first = await make('First', { helpers: [second.id] }); await ai.agentSave({ ...third, helpers: [first.id, keeper.id] });
    FakeClient.play = async ({ tool, thread }) => { const name = thread.developerInstructions.match(/agent “(\w+)”/)[1]; if (name === 'Keeper') return 'too deep'; if (name === 'Third') { const loop = await tool('agent_hand_over', { agent: 'First', task: 'Again' }), deep = await tool('agent_hand_over', { agent: 'Keeper', task: 'Deeper' }); return `${loop.value} ${deep.value}`; } const next = await tool('agent_hand_over', { agent: { First: 'Second', Second: 'Third' }[name], task: `From ${name}`, pageIds: [page.id] }); return `${name}: ${next.value.report}`; };
    await ai.agentRun({ id: first.id }); const [run] = await runsOf(first.id); assert.match(run.text, /^First: Second: “First” already works in this chain\. Work can be handed on at most 2 times/, run.error); assert.equal((await ai.agentRuns({ id: third.id }))[0].reason, 'Handed over by Second');
    FakeClient.play = async ({ tool, thread }) => /agent “Second”/.test(thread.developerInstructions) ? 'Second report' : (await tool('agent_hand_over', { agent: 'Second', task: 'Look' })).value.report; const { chatId } = await ai.aiChatSend({ text: 'Let Second look' }); const approval = await until(async () => (await ai.aiChatRead({ id: chatId })).approvals[0]); assert.equal(approval.title, 'Hand over to “Second”'); await ai.aiChatApprove({ chatId, id: approval.id, allow: true }); assert.equal((await finished(chatId)).messages.at(-1).text, 'Second report');
  });

  await test('review for me, Claude, meeting notes', async () => {
    const reviewed = await ai.agentSave({ name: 'Careful', instructions: 'Add a line', pages: [page.id], write: true, approval: 'review', trigger: { type: 'manual' } });
    FakeClient.play = async ({ tool, turn, input }) => turn.outputSchema ? JSON.stringify(/Good line/.test(input) ? { allow: true, reason: '' } : { allow: false, reason: 'Not part of the task' }) : `${(await tool('notes_append', { id: page.id, markdown: 'Good line' })).ok} ${(await tool('notes_append', { id: page.id, markdown: 'Odd line' })).ok}`;
    await ai.agentRun({ id: reviewed.id }); const waiting = await until(async () => { const [run] = await ai.agentRuns({ id: reviewed.id }); return run?.approvals.length && run; }); assert.equal(waiting.approvals[0].lines[0], 'The check says: Not part of the task'); await ai.agentApprove({ runId: waiting.id, id: waiting.approvals[0].id, allow: false }); const [run] = await runsOf(reviewed.id); assert.equal(run.text, 'true false', run.error); assert.match((await notes.read(page.id)).content, /Good line/);
    const outside = await ai.agentSave({ name: 'Claude helper', instructions: 'Do it', pages: [page.id], engine: 'claude', trigger: { type: 'manual' } }); await ai.agentRun({ id: outside.id, pageIds: [page.id] }); const [result] = await runsOf(outside.id); assert.equal(result.text, 'Claude did it', result.error); assert.match(claude.sent, /# Plan/);
    FakeClient.play = async ({ input }) => /Meeting notes finished/.test(input) ? 'Minutes read' : 'Wrong'; const minutes = await ai.agentSave({ name: 'Minutes', instructions: 'Read', pages: 'all', trigger: { type: 'meeting_finished' } }), meeting = await notes.create({ label: 'Call', content: 'AI summary pending' }); await pause(120); assert.equal((await ai.agentRuns({ id: minutes.id })).length, 0); const current = await notes.read(meeting.id); await notes.save({ ...current, content: `## Summary\n\n- Agreed [s1](localflow-note://${meeting.id}#block-meeting-segment-s1)` }); assert.equal((await runsOf(minutes.id))[0].text, 'Minutes read');
  });
  assert.equal(FakeClient.open, 0); console.log('AI_TEAM_OK: context, charts, connectors, browser, pictures, mentions, board tasks, hand-over, review, Claude, meetings');
} finally { service.close(); await notes.close(); await pause(100); rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
