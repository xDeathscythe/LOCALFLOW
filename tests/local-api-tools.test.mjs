// The local API's files, people, templates, views and filtered search, through HTTP, MCP and the command line
// program in bin/. Page grants and read-only tokens hold for every new tool. Made-up data in a temporary profile.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createNotesService } from '../host/notes-service.mjs';
import { createLocalApi } from '../host/notes/local-api.mjs';
import { main } from '../bin/localflow-notes.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-api-tools-')), notes = createNotesService(directory, () => {});
let api;
try {
  const shared = await notes.create({ label: 'Shared', content: 'Open text about apples' }), other = await notes.create({ label: 'Other', content: 'Hidden apples' });
  const tasks = await notes.create({ kind: 'database', label: 'Tasks', parentId: shared.id });
  await notes.call('workspaceSave', { settings: { user: { name: 'Robin Example', color: 'green' } } });
  api = createLocalApi({ directory, getNotes: async () => notes, notify: () => {}, version: '1.0.0' }); await api.start();
  await api.methods.connectionsConfigure({ enabled: true, port: 0 }); const { url } = api.methods.connectionsState();
  const { token: reader } = api.methods.connectionsTokenCreate({ name: 'Reader', pages: [shared.id] }), { token: writer } = api.methods.connectionsTokenCreate({ name: 'Writer', write: true, pages: [shared.id] });
  const call = async (token, method, path, body) => { const response = await fetch(url + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, value: await response.json() }; };

  // Files: add a picture and a text file, list them, read one back; a page that is not shared stays closed.
  const picture = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b00000000049454e44ae426082', 'hex');
  assert.equal((await call(reader, 'POST', `/v1/pages/${shared.id}/files`, { name: 'dot.png', base64: picture.toString('base64') })).status, 403, 'a read-only token cannot add files');
  const added = await call(writer, 'POST', `/v1/pages/${shared.id}/files`, { name: 'dot.png', base64: picture.toString('base64') }); assert.equal(added.status, 200, JSON.stringify(added.value)); assert.match(added.value.url, /^localflow-asset:\/\/[a-f0-9]{32}\/dot\.png$/);
  await call(writer, 'POST', `/v1/pages/${shared.id}/files`, { name: 'notes.txt', base64: Buffer.from('plain words').toString('base64'), position: 'start' });
  assert.match((await notes.read(shared.id)).content, /!\[dot\.png\]\(localflow-asset:/);
  const files = (await call(reader, 'GET', `/v1/pages/${shared.id}/files`)).value.files; assert.deepEqual(files.map(file => [file.name, file.type]).sort(), [['dot.png', 'image/png'], ['notes.txt', 'text/plain']]);
  const read = await call(reader, 'GET', `/v1/pages/${shared.id}/file?url=${encodeURIComponent(files.find(file => file.name === 'notes.txt').url)}`); assert.equal(Buffer.from(read.value.base64, 'base64').toString(), 'plain words');
  assert.equal((await call(reader, 'GET', `/v1/pages/${other.id}/files`)).status, 403); assert.equal((await call(reader, 'GET', `/v1/pages/${other.id}/file?url=${encodeURIComponent(added.value.url)}`)).status, 403);
  assert.equal((await call(reader, 'GET', `/v1/pages/${shared.id}/file?url=${encodeURIComponent('localflow-asset://' + 'c'.repeat(32) + '/x.txt')}`)).status, 400, 'only files of that page');
  assert.equal((await call(writer, 'POST', `/v1/pages/${shared.id}/files`, { name: 'bad.txt', base64: '%%%' })).status, 400);

  // People: the user from Settings and the names of person properties.
  await notes.databasePatch({ id: tasks.id, revision: (await notes.databasePage({ id: tasks.id, metadataOnly: true })).database.revision, properties: [...(await notes.databasePage({ id: tasks.id, metadataOnly: true })).database.properties, { id: 'who', name: 'Who', type: 'person' }, { id: 'state', name: 'State', type: 'select', options: [{ name: 'Open' }, { name: 'Done' }] }] });
  await notes.databaseAddRow({ id: tasks.id, label: 'Write', values: { who: [{ name: 'Sam Sample' }], state: 'Open' } }); await notes.databaseAddRow({ id: tasks.id, label: 'Read', values: { who: ['Ada Example'], state: 'Done' } });
  const people = (await call(reader, 'GET', '/v1/people')).value; assert.deepEqual(people.me, { name: 'Robin Example', color: 'green' }); assert.deepEqual(people.people.map(person => person.name), ['Ada Example', 'Sam Sample']);

  // Templates: make one with content, list it, read it, remove it.
  assert.equal((await call(reader, 'POST', `/v1/databases/${tasks.id}/templates`, { name: 'Weekly' })).status, 403);
  const template = (await call(writer, 'POST', `/v1/databases/${tasks.id}/templates`, { name: 'Weekly', markdown: '## Agenda\n\n- item' })).value.template; assert.equal(template.name, 'Weekly');
  assert.deepEqual((await call(reader, 'GET', `/v1/databases/${tasks.id}/templates`)).value.templates.map(item => item.name), ['Weekly']);
  assert.match((await call(reader, 'GET', `/v1/databases/${tasks.id}/templates/${template.id}`)).value.markdown, /Agenda/);
  assert(!(await call(reader, 'GET', '/v1/pages')).value.pages.some(page => page.title === 'Weekly'), 'template pages stay hidden');
  assert.equal((await call(writer, 'DELETE', `/v1/databases/${tasks.id}/templates/${template.id}`)).status, 200); assert.deepEqual((await call(reader, 'GET', `/v1/databases/${tasks.id}/templates`)).value.templates, []);

  // Views: add a board grouped by State with a filter, change it, remove it; the last view stays.
  const before = (await call(reader, 'GET', `/v1/databases/${tasks.id}/views`)).value.views;
  const made = await call(writer, 'POST', `/v1/databases/${tasks.id}/views`, { name: 'Open board', type: 'board', groupBy: 'State', filter: { operator: 'is', property: 'State', value: 'Open' }, sorts: [{ property: 'Name', direction: 'desc' }] }); assert.equal(made.status, 200, JSON.stringify(made.value));
  const board = made.value.views.find(view => view.name === 'Open board'); assert.deepEqual([board.type, board.groupBy, board.filter.property, board.sorts[0].property], ['board', 'State', 'State', 'Name']);
  assert.equal((await call(reader, 'POST', `/v1/databases/${tasks.id}/query`, { view: 'Open board' })).value.rows.length, 1, 'the stored filter works');
  const changed = await call(writer, 'PATCH', `/v1/databases/${tasks.id}/views/${board.id}`, { name: 'All', filter: null }); assert.equal(changed.value.views.find(view => view.id === board.id).filter, undefined);
  assert.equal((await call(writer, 'POST', `/v1/databases/${tasks.id}/views`, { name: 'Bad', groupBy: 'Nope' })).status, 400);
  assert.equal((await call(writer, 'DELETE', `/v1/databases/${tasks.id}/views/${board.id}`)).status, 200); for (const view of before.slice(1)) await call(writer, 'DELETE', `/v1/databases/${tasks.id}/views/${view.id}`);
  assert.match((await call(writer, 'DELETE', `/v1/databases/${tasks.id}/views/${before[0].id}`)).value.error, /at least one view/);

  // Filtered search, only inside the grant.
  // The search index follows writes a moment later.
  for (let i = 0; i < 100 && !(await notes.call('search', { query: 'apples', limit: 5 })).results.some(item => item.id === shared.id); i++) await new Promise(resolve => setTimeout(resolve, 30));
  const found = (await call(reader, 'GET', '/v1/find?q=apples')).value.results.map(item => item.title); assert.deepEqual(found, ['Shared']);
  assert.deepEqual((await call(reader, 'GET', `/v1/find?kind=database`)).value.results.map(item => item.title), ['Tasks']);
  assert.deepEqual((await call(reader, 'GET', `/v1/find?database=${tasks.id}&sort=created`)).value.results.map(item => item.title).sort(), ['Read', 'Write']);

  // MCP lists the new tools, marks writing ones, and a reader does not see them.
  const tools = async token => (await call(token, 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).value.result.tools.map(tool => tool.name);
  assert((await tools(writer)).includes('notes_file_add') && (await tools(writer)).includes('notes_view_save')); assert(!(await tools(reader)).includes('notes_file_add') && (await tools(reader)).includes('notes_views'));

  // The command line program, in-process and as a real process through its wrapper for this system.
  const output = [], run = async (...argv) => { output.length = 0; await main(argv, { env: { LOCALFLOW_NOTES_URL: url, LOCALFLOW_NOTES_TOKEN: writer }, out: text => output.push(text) }); return output.join('\n'); };
  assert.match(await run('status'), /as "Writer" \(read and write, 1 shared pages\)/); assert.match(await run('search', 'apples'), /Shared/); assert.doesNotMatch(await run('search', 'apples'), /Other/);
  assert.match(await run('read', `localflow-note://${shared.id}`), /^# Shared/); assert.match(await run('people'), /You: Robin Example\nAda Example\nSam Sample/);
  const file = join(directory, 'upload.txt'); writeFileSync(file, 'from the command line'); assert.match(await run('file-add', shared.id, file), /Added upload\.txt: localflow-asset:/);
  const listed = JSON.parse(await run('files', shared.id, '--json')).files.find(item => item.name === 'upload.txt'), saved = join(directory, 'saved.txt'); await run('file-get', shared.id, listed.url, '--out', saved); assert.equal(readFileSync(saved, 'utf8'), 'from the command line');
  assert.match(await run('add-row', tasks.id, 'Plan', '--set', 'State=Done'), /Added/); assert.match(await run('views', tasks.id), /\[table\]|\[board\]/); assert.match(await run('find', '--kind', 'database'), /Tasks/);
  assert.match(await run('tool', 'notes_read', JSON.stringify({ id: shared.id })), /"title": "Shared"/); assert.match(await run('--help'), /localflow-notes/);
  await assert.rejects(main(['status'], { env: { LOCALFLOW_NOTES_URL: 'http://example.com:80', LOCALFLOW_NOTES_TOKEN: writer }, out: () => {} }), /127\.0\.0\.1/);
  await assert.rejects(main(['status'], { env: { LOCALFLOW_NOTES_URL: url }, out: () => {} }), /LOCALFLOW_NOTES_TOKEN/);
  await assert.rejects(main(['trash', other.id], { env: { LOCALFLOW_NOTES_URL: url, LOCALFLOW_NOTES_TOKEN: writer }, out: () => {} }), /not shared/);
  const bin = fileURLToPath(new URL('../bin/', import.meta.url)), windows = process.platform === 'win32';
  const { stdout } = await promisify(execFile)(windows ? join(bin, 'localflow-notes.cmd') : join(bin, 'localflow-notes'), ['search', 'apples'], { env: { ...process.env, LOCALFLOW_NOTES_URL: url, LOCALFLOW_NOTES_TOKEN: reader }, shell: windows });
  assert.match(stdout, /Shared/);
  console.log(`LOCAL_API_TOOLS_OK: files, people, templates, views, filtered search, MCP, command line (${windows ? 'Windows' : 'macOS'} wrapper)`);
} finally { await api?.close(); await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
