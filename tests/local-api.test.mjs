import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createNotesService } from '../host/notes-service.mjs';
import { createLocalApi } from '../host/notes/local-api.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-api-')), received = [];
let api, status = 200; const notes = createNotesService(directory, change => api?.notesChanged(change));
const receiver = http.createServer((request, response) => { let body = ''; request.on('data', part => { body += part; }); request.on('end', () => { received.push({ headers: request.headers, body, event: JSON.parse(body) }); response.writeHead(status).end(); }); });
await new Promise(resolve => receiver.listen(0, '127.0.0.1', resolve));
const until = async check => { for (let i = 0; i < 300; i++) { const value = check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 10)); } throw new Error('Timed out'); };
try {
  const shared = await notes.create({ label: 'Shared', content: 'Open text' }), inner = await notes.create({ label: 'Inner', parentId: shared.id, content: 'Inner text' }), secret = await notes.create({ label: 'Secret', content: 'Hidden text' });
  api = createLocalApi({ directory, getNotes: async () => notes, notify: () => {}, version: '1.0.0', delay: 20, retries: [20], resolveHost: async () => ['10.0.0.5'] }); await api.start();
  assert.equal(api.methods.connectionsState().running, false); await assert.rejects(api.methods.connectionsConfigure({ port: 80 }), /port/);
  await api.methods.connectionsConfigure({ enabled: true, port: 0 }); const { url } = api.methods.connectionsState();
  const { token: reader, state } = api.methods.connectionsTokenCreate({ name: 'Reader', pages: [shared.id] }), { token: writer } = api.methods.connectionsTokenCreate({ name: 'Writer', write: true });
  assert(!readFileSync(join(directory, 'notes/connections.json'), 'utf8').includes(reader)); assert.equal(state.tokens[0].hash, undefined);
  const call = async (token, method, path, body, headers = {}) => { const response = await fetch(url + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, value: await response.json().catch(() => null) }; };
  assert.equal((await call('', 'GET', '/v1')).status, 401); assert.equal((await call('x'.repeat(47), 'GET', '/v1')).status, 401); assert.equal((await call(reader, 'GET', '/v1/pages', null, { Origin: 'https://evil.example' })).status, 403);
  assert.equal(await new Promise(resolve => http.get({ host: '127.0.0.1', port: new URL(url).port, path: '/v1', headers: { Host: 'evil.example', Authorization: `Bearer ${writer}` } }, response => { response.resume(); resolve(response.statusCode); })), 403);
  // The reader sees the granted page with its subpages and nothing else.
  assert.deepEqual((await call(reader, 'GET', '/v1/pages')).value.pages.map(page => page.title), ['Shared', 'Inner']); assert.equal((await call(reader, 'GET', `/v1/pages/${inner.id}`)).value.markdown, 'Inner text');
  assert.equal((await call(reader, 'GET', `/v1/pages/${secret.id}`)).status, 403); assert.deepEqual((await call(reader, 'GET', '/v1/search?q=text')).value.results.map(page => page.title).sort(), ['Inner', 'Shared']); assert.equal((await call(reader, 'POST', '/v1/pages', { title: 'No' })).status, 403);
  const page = (await call(writer, 'POST', '/v1/pages', { title: 'From API', markdown: '# Hi' })).value; assert.equal((await call(writer, 'POST', `/v1/pages/${page.id}/append`, { markdown: 'More' })).status, 200); assert.match((await notes.read(page.id)).content, /More/);
  assert.equal((await call(writer, 'PATCH', `/v1/pages/${page.id}`, { markdown: 'x', revision: 'old' })).status, 409); assert.equal((await call(writer, 'POST', '/v1/pages', { title: 5 })).status, 400); assert.equal((await call(writer, 'PUT', '/v1/pages')).status, 405); assert.equal((await call(writer, 'GET', '/v2')).status, 404);
  const base = (await call(writer, 'POST', '/v1/databases', { title: 'Tasks', properties: [{ name: 'Done', type: 'checkbox' }] })).value, row = (await call(writer, 'POST', `/v1/databases/${base.id}/rows`, { title: 'One', properties: { Done: true } })).value; await call(writer, 'PATCH', `/v1/pages/${row.pageId}/properties`, { Done: false }); assert.equal((await call(writer, 'POST', `/v1/databases/${base.id}/query`, {})).value.rows[0].properties.Done, false);
  // The official MCP client over HTTP and through the stdio bridge.
  const connect = async transport => { const client = new Client({ name: 'test', version: '1' }); await client.connect(transport); return client; };
  const web = await connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${reader}` } } })), { tools } = await web.listTools(); assert(tools.some(tool => tool.name === 'notes_search')); assert(!tools.some(tool => tool.name === 'notes_create'));
  assert.match((await web.callTool({ name: 'notes_read', arguments: { id: shared.id } })).content[0].text, /Open text/); assert.equal((await web.callTool({ name: 'notes_read', arguments: { id: secret.id } })).isError, true); assert.equal((await web.listResources()).resources.length, 2); assert.equal((await web.readResource({ uri: `localflow-note://${inner.id}` })).contents[0].text, 'Inner text'); await web.close();
  const program = await connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../host/notes/mcp-stdio.mjs', import.meta.url)), `${url}/mcp`], env: { ...process.env, LOCALFLOW_NOTES_TOKEN: writer } })); assert((await program.listTools()).tools.some(tool => tool.name === 'notes_create')); await program.close();
  // Webhooks tell what changed, signed, without the text.
  const target = `http://127.0.0.1:${receiver.address().port}/hook`; await assert.rejects(api.methods.webhookSave({ name: 'x', url: 'file:///etc/passwd' }), /https or http/);
  const saved = await api.methods.webhookSave({ name: 'Hook', url: target, pages: [shared.id] }); assert(saved.secret); assert.equal(saved.webhooks[0].secret, undefined);
  await notes.create({ label: 'Below', parentId: shared.id, content: 'Text that stays here' }); await notes.create({ label: 'Elsewhere' }); const first = await until(() => received.find(item => item.event.type === 'page.created')); assert.equal(first.event.page.title, 'Below'); assert(!first.body.includes('stays here')); assert.equal(first.headers['x-localflow-signature'], `sha256=${createHmac('sha256', saved.secret).update(first.body).digest('hex')}`);
  await new Promise(resolve => setTimeout(resolve, 80)); assert(!received.some(item => item.event.page?.title === 'Elsewhere'));
  status = 500; const count = received.length; await notes.remove(inner.id); await until(() => received.length >= count + 2); await until(() => /500/.test(api.methods.connectionsState().webhooks[0].lastError || '')); status = 200; await api.methods.webhookTest({ id: saved.webhooks[0].id }); assert.equal(api.methods.connectionsState().webhooks[0].lastError, undefined);
  const hidden = await api.methods.webhookSave({ name: 'Rebound', url: 'https://hook.example/' }); await assert.rejects(api.methods.webhookTest({ id: hidden.webhooks.at(-1).id }), /private address/);
  api.methods.connectionsTokenRemove({ id: state.tokens[0].id }); assert.equal((await call(reader, 'GET', '/v1')).status, 401); await api.methods.connectionsConfigure({ enabled: false }); await assert.rejects(fetch(`${url}/v1`));
  console.log('LOCAL_API_OK: loopback only, tokens, scope, REST, MCP over HTTP and stdio, webhooks');
} finally { await api?.close(); receiver.closeAllConnections(); receiver.close(); await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
