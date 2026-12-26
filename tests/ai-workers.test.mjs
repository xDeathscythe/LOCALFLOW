import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { createOperations } from '../host/link/operations.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { createAiService } from '../host/notes/ai/service.mjs';
import { createNotesAccess } from '../host/notes/ai/access.mjs';
import { createBoardWorkers } from '../host/notes/ai/board-workers.mjs';
import { folderStore } from '../host/notes/ai/store.mjs';
import { modelSpeeds } from '../host/notes/ai/model-speeds.mjs';
import { FakeClient } from './ai-fixture.mjs';

const directory = realpathSync(mkdtempSync(join(tmpdir(), 'board tests '))), fixture = fileURLToPath(new URL('fixtures/board-worker.cjs', import.meta.url));
let service, missing = false, signedOut = false;
const workers = createBoardWorkers({ find: () => missing ? null : fixture, environment: async () => ({ SystemRoot: process.env.SystemRoot, FIXTURE_OUT: signedOut ? 'yes' : '' }) });
const notes = createNotesService(directory, event => service?.notesChanged(event)), events = [];
service = createAiService({ directory, workers, getNotes: async () => notes, Client: FakeClient, binary: () => '', notify: (_, event) => events.push(structuredClone(event)), timing: { agents: { settle: 40 } } });
const ai = service.methods, access = createNotesAccess({ notes, write: true });
async function until(fn) {
  for (let i = 0; i < 500; i++) { const value = await fn(); if (value) return value; await pause(20); }
  throw new Error('Timed out waiting for ' + fn);
}
try {
  // A Finder / Windows launch with no login PATH still finds local installations.
  // Resolve only. The files in this fake home must never need to be executable.
  const bin = join(directory, '.local', 'bin'), suffix = process.platform === 'win32' ? '.exe' : '';
  mkdirSync(bin, { recursive: true });
  const paths = ['claude', 'codex', 'cursor-agent'].map(name => join(bin, name + suffix));
  for (const file of paths) copyFileSync(fixture, file);
  const runtime = fileURLToPath(new URL('../host/runtime-config.cjs', import.meta.url));
  const found = execFileSync(process.execPath, ['-e', `
    const runtime = require(process.argv[1]);
    runtime.ensureRuntimeEnv();
    console.log(JSON.stringify(['claude', 'codex', 'cursor'].map(runtime.resolveBoardBinary)));
  `, runtime], { encoding: 'utf8', windowsHide: true, env: {
    HOME: directory, USERPROFILE: directory, SystemRoot: process.env.SystemRoot, PATH: '',
    LOCALFLOW_USER_DATA: directory, LOCALFLOW_DATA_DIR: join(directory, 'runtime'),
  } });
  assert.deepEqual(JSON.parse(found), paths);
  assert.deepEqual(await ai.aiModelSpeeds(), []);
  FakeClient.play = async ({ say }) => { say('  '); await pause(25); say('First'); await pause(25); return 'First two words'; };
  await ai.aiRun({ task: 'draft', prompt: 'One', model: 'unavailable' });
  const [speed] = await ai.aiModelSpeeds();
  assert.equal(speed.model, 'fixture'); assert.equal(speed.count, 1); assert(speed.first >= .02 && speed.rate > 0 && speed.rate <= 65);
  FakeClient.play = async () => { throw new Error('No response'); };
  await assert.rejects(ai.aiRun({ task: 'draft', prompt: 'Two' }), /No response/);
  assert.deepEqual(modelSpeeds(directory).list(), [speed]);
  const totals = modelSpeeds(directory);
  totals.record('two', 'a b c', 1000, 2000); totals.record('two', 'four five six', 2000, 4000);
  assert.deepEqual(totals.list()[1], { model: 'two', count: 2, first: 1.5, rate: 1 });

  missing = true; assert((await ai.aiBoardWorkers()).every(item => /not installed/.test(item.error)));
  missing = false; signedOut = true; assert((await ai.aiBoardWorkers()).every(item => /Sign in/.test(item.error)));
  signedOut = false; assert((await ai.aiBoardWorkers()).every(item => !item.error));
  const page = await notes.create({ label: 'Guide', content: 'Shared text' });
  const secret = await notes.create({ label: 'Private', content: 'SECRET' });
  const board = await access.createDatabase({ title: 'Tasks', properties: [{ name: 'Title', type: 'title' }, { name: 'Owner', type: 'person' }, { name: 'State', type: 'status', options: ['Open', 'Ready', 'Working', 'Done', 'Failed'] }], rows: [{ title: 'Other row SECRET', properties: { State: 'Open' } }] });
  const property = (await notes.databasePage({ id: board.id, metadataOnly: true })).database.properties.find(p => p.name === 'State').id;
  const trigger = { type: 'task', targetId: board.id, property, value: 'Ready', working: 'Working', done: 'Done', failed: 'Failed' };
  const task = title => access.addRow({ id: board.id, title, properties: { State: 'Ready' } });
  const file = join(directory, 'received.json'), received = () => JSON.parse(readFileSync(file, 'utf8'));
  const state = async row => (await access.read({ id: row.pageId })).properties.State;
  const comments = async row => (await notes.call('commentsList', { pageId: row.pageId })).threads.flatMap(t => t.comments);
  const runs = (agent, count) => until(async () => {
    const log = await ai.agentRuns(agent);
    return log.length === count && log[0].endedAt && log[0];
  });
  for (const worker of ['claude', 'codex', 'cursor']) {
    const draft = { worker, name: worker, folder: directory, instructions: 'Make a plan', trigger, pages: [page.id], mention: true };
    await assert.rejects(ai.agentSave({ ...draft, folder: '' }), /folder/);
    await assert.rejects(ai.agentSave({ ...draft, pages: 'all' }), /individual pages/);
    const agent = await ai.agentSave(draft);
    assert.equal(agent.folder, directory);
    await assert.rejects(ai.agentRun({ id: agent.id, pageIds: [secret.id] }), /chosen board/);
    const row = await task('Build $(touch INJECTED) & echo "ok"');
    const result = await runs(agent, 1);
    assert.equal(result.text, 'Completed by ' + worker, result.error);
    assert(events.some(e => e.run?.agentId === agent.id && e.run.steps[0]?.title.endsWith('Working')));
    assert.equal(await state(row), 'Done'); assert.equal((await comments(row))[0].text, result.text);
    const sent = received(); assert.equal(sent.worker, worker); assert.equal(sent.cwd, directory);
    assert.match(sent.input, /Shared text/); assert.match(sent.input, /touch INJECTED/); assert.doesNotMatch(sent.input, /SECRET/);
    assert(!sent.args.join(' ').includes('INJECTED')); assert(!existsSync(join(directory, 'INJECTED')));
    await access.comment({ id: secret.id, text: '[@' + worker + '](localflow-person:' + worker + ') SECRET' });
    await pause(120);
    assert.equal((await ai.agentRuns(agent)).length, 1);
    const thread = await access.comment({ id: row.pageId, text: '[@' + worker + '](localflow-person:' + worker + ') try again' });
    assert.equal((await runs(agent, 2)).reason, 'Mentioned'); assert.match(received().input, /try again/);
    assert.equal((await notes.call('commentsList', { pageId: row.pageId })).threads.find(t => t.id === thread.id).comments.at(-1).text, result.text);
    signedOut = true;
    const out = await task('No login');
    assert.match((await runs(agent, 3)).error, /Sign in/); assert.equal(await state(out), 'Failed'); assert.match((await comments(out))[0].text, /Sign in/);
    signedOut = false;
    const failed = await task('FAIL_HERE'); assert.equal((await runs(agent, 4)).status, 'failed'); assert.doesNotMatch((await comments(failed))[0].text, /Private diagnostic/);
    const wait = await task('WAIT_HERE'); await until(() => received().input.includes('WAIT_HERE')); assert.equal(await state(wait), 'Working');
    assert(await ai.agentStop(agent)); assert.equal((await runs(agent, 5)).status, 'stopped'); assert.equal(await state(wait), 'Failed'); assert.match((await comments(wait))[0].text, /stopped/);
    await ai.agentRemove(agent);
  }
  const owner = (await notes.databasePage({ id: board.id, metadataOnly: true })).database.properties.find(p => p.name === 'Owner').id;
  const assigned = await ai.agentSave({ name: 'Artist', worker: 'codex', instructions: 'Draw', folder: directory, pages: [],
    trigger: { ...trigger, property: owner, value: 'Artist', statusProperty: property } });
  // Phones edit the same board. The desktop keeps all worker settings and runs the CLI.
  const phone = createOperations({ directory, notes, transcriber: {} });
  const { answer } = await phone('database.addRow', { id: board.id, label: 'Sketch', values: { [owner]: [{ name: 'Artist' }], [property]: 'Open' } }, {});
  assert(answer.ok, answer.error);
  const sketch = answer.value.rows[0];
  assert.equal((await phone('agentSave', assigned, {})).answer.code, 'unknown');
  assert.equal((await runs(assigned, 1)).status, 'done');
  assert.equal(await state(sketch), 'Done');
  const updated = await phone('database.row', { id: board.id, rowId: sketch.id }, {});
  assert.equal(updated.answer.value.database.rows[0].values[property], 'Done');
  signedOut = true;
  assert((await ai.agentPause({ id: assigned.id, paused: true })).paused);
  await assert.rejects(ai.agentPause({ id: assigned.id, paused: false }), /Sign in/);
  signedOut = false;
  assert.equal((await ai.agentPause({ id: assigned.id, paused: false })).paused, false);
  assert.doesNotMatch(received().input, /Shared text/);
  const agents = folderStore(join(directory, 'notes', 'ai', 'agents'));
  const saved = agents.get(assigned.id);
  assert(!('folder' in saved), 'the folder is never included in the synchronized agent');
  agents.put({ ...saved, pages: [secret.id] });
  assert.equal((await ai.agentList())[0].folder, undefined, 'changed sync config needs new local consent');
  await access.addRow({ id: board.id, title: 'No consent', properties: { Owner: ['Artist'] } });
  await pause(200);
  assert.equal((await ai.agentRuns(assigned)).length, 1);
  assert.doesNotMatch(received().input, /SECRET|No consent/);
  console.log('AI_WORKERS_OK: local model speeds, three CLIs, status, scope, mentions, failure, cancellation and phone board edits');
} finally { service.close(); await notes.close(); await pause(100); rmSync(directory, { recursive: true, force: true, maxRetries: 20 }); }
