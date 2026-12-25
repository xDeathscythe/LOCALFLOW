import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import codex from '../host/codex-client.cjs';
import { createClaudeTasks, permissionOptions } from '../host/claude-tasks.mjs';
import { createNiwaAgent } from '../host/niwa-agent.mjs';
import { TestClient } from './agent-client-fixture.mjs';

mkdirSync('runtime/claude-tests', { recursive: true });
const directory = mkdtempSync(resolve('runtime/claude-tests/run-'));
const until = async check => { for (let i = 0; i < 400; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 5)); } throw new Error('Timed out'); };

// A scripted SDK: each query waits for the test to push messages and to end it.
const queries = [];
const sdk = { query({ prompt, options }) {
  const pending = []; let wake = () => {}, ended = false;
  const query = { prompt, options, closed: false, interrupted: false,
    push: (...messages) => { pending.push(...messages); wake(); }, end: () => { ended = true; wake(); },
    async interrupt() { query.interrupted = true; query.push({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['interrupted'], session_id: options.resume || options.sessionId }); query.end(); },
    close() { query.closed = true; query.end(); },
    async *[Symbol.asyncIterator]() { for (;;) { while (pending.length) yield pending.shift(); if (ended) return; await new Promise(resolve => { wake = resolve; }); } },
  };
  query.finish = text => { query.push({ type: 'assistant', session_id: 's', parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } }, { type: 'result', subtype: 'success', is_error: false, result: text, session_id: 's' }); query.end(); };
  queries.push(query); return query;
} };
const ready = async () => ({ ready: true, message: '' });
const common = { sdkFile: 'unused', binary: () => '/usr/bin/true', loadSdk: async () => sdk, inspect: ready };
const model = { model: 'claude-opus-5-6', effort: 'high' };

// Access mapping: nothing below full access may skip permissions or load settings that could add some.
assert.equal(permissionOptions('full').permissionMode, 'bypassPermissions');
for (const access of ['read', 'workspace']) {
  const options = permissionOptions(access, 'darwin');
  assert.deepEqual(options.settingSources, []); assert.equal(options.strictMcpConfig, true);
  assert(!options.allowDangerouslySkipPermissions && options.permissionMode !== 'bypassPermissions');
}
assert(!permissionOptions('read').tools.some(tool => ['Bash', 'Edit', 'Write', 'NotebookEdit', 'Agent'].includes(tool)));
assert.equal(permissionOptions('workspace', 'darwin').sandbox.failIfUnavailable, true);
assert.equal(permissionOptions('workspace', 'win32').sandbox.enabled, false);
assert(permissionOptions('workspace', 'win32').tools.includes('PowerShell')); assert(!permissionOptions('workspace', 'darwin').tools.includes('PowerShell'));
assert(!permissionOptions('read', 'win32').tools.includes('PowerShell'));

const events = [], attention = [], access = { chat: 'workspace' };
const create = extra => createClaudeTasks({ directory, ...common, notify: event => events.push(structuredClone(event)), attention: value => attention.push(value.kind), accessFor: id => access[id], ...extra });
let tasks = create();
const start = extra => tasks.start({ text: 'Do it', chatId: 'chat', cwd: directory, access: 'workspace', ...model, ...extra });
const status = id => tasks.read(id).status;

// Streaming, tool activity and the result.
const first = start(); await until(() => queries.length === 1);
assert.equal(queries[0].options.model, 'claude-opus-5-6'); assert.equal(queries[0].options.effort, 'high');
assert.equal(queries[0].options.sessionId, tasks.read(first.id).sessionId);
assert(!Object.keys(queries[0].options.env).some(key => /^(LOCALFLOW|ANTHROPIC|CODEX|PYTHON|OPENAI)/.test(key)), 'LocalFlow values stay out of the task environment');
queries[0].push({ type: 'stream_event', session_id: 's', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Loo' } } }, { type: 'stream_event', session_id: 's', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'king' } } });
await until(() => events.some(event => event.entries?.some(entry => entry.text === 'Looking' && entry.status === 'running')));
queries[0].push({ type: 'assistant', session_id: 's', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Looking.' }, { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }] } },
  { type: 'user', session_id: 's', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'a.txt' }] } });
await until(() => tasks.read(first.id).entries.find(entry => entry.id === 't1')?.status === 'completed');
assert.deepEqual(tasks.read(first.id).entries.map(entry => entry.role), ['user', 'assistant', 'tool']);
if (process.platform === 'win32') assert(queries[0].options.env.TEMP && queries[0].options.env.SystemRoot, 'programs on Windows need these');
queries[0].push({ type: 'assistant', session_id: 's', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 't2', name: 'PowerShell', input: { command: 'Get-ChildItem' } }, { type: 'tool_use', id: 't3', name: 'Edit', input: { file_path: join(directory, 'src', 'a.txt') } }] } });
await until(() => tasks.read(first.id).entries.some(entry => entry.id === 't3'));
assert.equal(tasks.read(first.id).entries.find(entry => entry.id === 't2').title, 'Get-ChildItem');
assert.equal(tasks.read(first.id).entries.find(entry => entry.id === 't3').title, `Edit · ${join('src', 'a.txt')}`);

// Approvals reach the user; the answer decides.
const ask = queries[0].options.canUseTool;
const declined = ask('Write', { file_path: '/etc/x', content: 'x' }, {});
assert.equal(tasks.list()[0].approvals.length, 1); assert(attention.includes('approval'));
tasks.respond(first.id, tasks.list()[0].approvals[0].id, false);
assert.equal((await declined).behavior, 'deny');
const allowed = ask('SandboxNetworkAccess', { host: 'example.com' }, {});
assert.match(tasks.list()[0].approvals[0].title, /example\.com/);
tasks.respond(first.id, tasks.list()[0].approvals[0].id, true);
assert.equal((await allowed).behavior, 'allow');
const question = ask('AskUserQuestion', { questions: [{ question: 'Which?', header: 'Pick', options: [{ label: 'A', description: '' }] }] }, {});
tasks.respond(first.id, tasks.list()[0].approvals[0].id, { 0: { answers: ['A'] } });
assert.deepEqual((await question).updatedInput.answers, { 'Which?': 'A' });
assert.throws(() => tasks.respond(first.id, 'missing', true), /no longer pending/);

// A follow-up during the turn waits, then resumes the same session with the chat's current access.
tasks.message(first.id, 'And more');
assert.equal(tasks.read(first.id).entries.at(-1).status, 'queued');
assert.equal(tasks.exceeds('chat', 'read'), true); assert.equal(tasks.exceeds('chat', 'full'), false); assert.equal(tasks.exceeds('other', 'read'), false);
access.chat = 'read';
queries[0].finish('Done one'); await until(() => queries.length === 2);
assert.equal(queries[1].prompt, 'And more'); assert.equal(queries[1].options.resume, tasks.read(first.id).sessionId);
assert.equal(queries[1].options.permissionMode, 'default');
assert.equal((await queries[1].options.canUseTool('Bash', {}, {})).behavior, 'deny', 'read access never asks for write tools');
queries[1].finish('Done two'); await until(() => status(first.id) === 'done');
assert.equal(tasks.read(first.id).result, 'Done two'); assert(attention.includes('done'));

// Stop declines what is pending, interrupts and keeps the session.
access.chat = 'workspace';
const second = start(); await until(() => queries.length === 3);
queries[2].push({ type: 'assistant', session_id: 's', parent_tool_use_id: null, message: { content: [] } });
await until(() => tasks.read(second.id).resumable);
const waiting = queries[2].options.canUseTool('Bash', { command: 'x' }, {});
tasks.message(second.id, 'Never sent'); tasks.stop(second.id);
assert.equal((await waiting).behavior, 'deny'); await until(() => status(second.id) === 'stopped');
assert(queries[2].interrupted); assert.equal(tasks.read(second.id).entries.at(-1).status, 'not sent'); assert.equal(queries.length, 3);
tasks.message(second.id, 'Continue'); await until(() => queries.length === 4);
assert.equal(queries[3].options.resume, tasks.read(second.id).sessionId);

// Limits, failures and removal.
assert.throws(() => tasks.remove(second.id), /Stop the Claude task/);
for (let i = 0; i < 3; i++) start();
assert.throws(() => start(), /already running/);
await until(() => queries.length === 7);
queries[4].push({ type: 'result', subtype: 'success', is_error: true, result: 'Usage limit reached', session_id: 's' }); queries[4].end();
await until(() => tasks.list().some(task => task.status === 'failed'));
const failed = tasks.list().find(task => task.status === 'failed');
assert.equal(failed.error, 'Usage limit reached'); tasks.remove(failed.id); assert.throws(() => tasks.read(failed.id), /not found/);
assert.throws(() => start({ model: 'other' }), /Unknown Claude model/);

// Quitting ends the processes; tasks come back as interrupted and continue their session.
await tasks.close(); assert(queries[3].interrupted, 'quitting interrupts, so running commands end as well');
tasks = create();
assert.equal(tasks.list().filter(task => task.status === 'interrupted').length, 3);
assert.equal(status(first.id), 'done');
tasks.message(second.id, 'After restart'); await until(() => queries.length === 8);
assert.equal(queries[7].options.resume, tasks.read(second.id).sessionId);
queries[7].finish('Back'); await until(() => status(second.id) === 'done');
// The other two never got a session, so a follow-up starts one with the original request.
const fresh = tasks.list().find(task => task.status === 'interrupted');
tasks.message(fresh.id, 'Now'); await until(() => queries.length === 9);
assert.equal(queries[8].options.resume, undefined); assert.equal(queries[8].prompt, 'Do it\n\nNow');
await tasks.close();

// A missing or signed-out Claude fails the task with the reason and never starts a query.
tasks = create({ directory: join(directory, 'signed-out'), inspect: async () => ({ ready: false, message: 'Claude Code is signed out.' }) });
const blocked = start(); await until(() => status(blocked.id) === 'failed');
assert.match(tasks.read(blocked.id).error, /signed out/); assert.equal(queries.length, 9); await tasks.close();

// In the agent: Claude runs beside Codex, the add-on is optional and saved settings stay valid.
const OriginalClient = codex.CodexClient; codex.CodexClient = TestClient;
const options = { appRoot: resolve('.'), binary: () => '', speak: async () => {} };
const home = mkdtempSync(resolve('runtime/claude-tests/agent-'));
let agent = createNiwaAgent({ ...options, directory: home, notify: () => {} });
try {
  assert.equal(agent.snapshot().claude, null); await assert.rejects(agent.configure({ agent: 'claude' }), /Invalid/);
  await agent.connect(); const thread = TestClient.current;
  assert(!thread.calls.find(call => call.method === 'thread/start').params.dynamicTools.some(tool => tool.name.startsWith('claude_')));
  await agent.close();

  const seen = [];
  agent = createNiwaAgent({ ...options, directory: home, notify: event => seen.push(event), claude: common });
  await agent.connect(); const client = TestClient.current;
  const call = client.calls.find(call => call.method === 'thread/start');
  assert(call.params.dynamicTools.some(tool => tool.name === 'claude_task_start'), 'the home conversation gets the tools');
  await agent.send('Codex work'); assert.equal(agent.snapshot().busy, true);
  await agent.configure({ agent: 'claude', claudeEffort: 'low' });
  assert.equal(client.closed, undefined, 'choosing Claude keeps the Codex turn');
  assert.equal(agent.snapshot().settings.model, 'test-model');
  const count = queries.length, task = agent.claudeStart('Beside Codex'); await until(() => queries.length === count + 1);
  assert.equal(task.access, 'workspace'); assert.equal(queries.at(-1).options.effort, 'low'); assert.equal(agent.snapshot().busy, true);
  client.notify('turn/completed', { turn: { status: 'completed' } });
  await assert.rejects(agent.configure({ access: 'read' }), /more access/);
  assert.equal(agent.snapshot().settings.access, 'workspace');

  // Voice: Niwa starts a task through its tool and hears about the end.
  client.notify('thread/realtime/started');
  client.emit('request', { id: 1, method: 'item/tool/call', params: { threadId: client.threadId, callId: 'c', tool: 'claude_task_start', arguments: { instructions: 'By voice', title: 'Voice task' } } });
  await until(() => queries.length === count + 2);
  assert.equal(client.response.result.success, true); assert.equal(agent.claudeTasks().find(item => item.source === 'niwa').title, 'Voice task');
  queries.at(-1).finish('Voice result');
  await until(() => client.calls.some(call => call.method === 'thread/realtime/appendText' && call.params.text.includes('Voice result')));
  client.notify('thread/realtime/closed');
  queries.at(-2).finish('ok'); await until(() => agent.claudeTasks().every(item => item.status === 'done'));
  await agent.configure({ access: 'read' });
  assert.equal(JSON.parse(readFileSync(join(home, 'niwa/settings.json'))).agent, 'claude');
} finally { await agent.close(); codex.CodexClient = OriginalClient; }
console.log('CLAUDE_BACKGROUND_TASKS_OK');
