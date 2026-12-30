import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import codex from '../host/codex-client.cjs';
import models from '../host/model-catalog.cjs';
import { createNiwaAgent } from '../host/niwa-agent.mjs';
import { TestClient } from './agent-client-fixture.mjs';
import { removeFolder } from './ui-harness.mjs';

const old = 'gpt-6-astra', current = 'gpt-6.3-astra';
const item = model => ({ model, displayName: model, isDefault: model === old, defaultReasoningEffort: 'medium',
  supportedReasoningEfforts: ['medium', 'high'].map(reasoningEffort => ({ reasoningEffort })) });
class Client extends TestClient {
  async request(method, params) {
    if (method === 'model/list') return params.cursor ? { data: [item(current)] } :
      { data: [item(old), { model: 'private', hidden: true }], nextCursor: 'next' };
    return super.request(method, params);
  }
}
const dir = mkdtempSync(join(tmpdir(), 'localflow-models-'));
const original = codex.CodexClient;
let agent;
try {
  const catalog = await models.listModels(new Client());
  assert.deepEqual(catalog.map(m => m.model), [old, current]);
  assert.equal(models.resolveSettings([item(old)], { autoModel: true }).model, old);
  assert.equal(models.resolveSettings(catalog, { model: current, effort: 'unsupported' }).effort, 'medium');
  codex.CodexClient = Client;
  mkdirSync(join(dir, 'niwa'));
  writeFileSync(join(dir, 'niwa/settings.json'), JSON.stringify({ model: old, effort: 'high', access: 'read' }));
  const options = { directory: dir, appRoot: resolve('.'), binary: () => '', notify: () => {}, speak: async () => {} };
  agent = createNiwaAgent(options);
  const first = agent.updateCatalog(catalog);
  assert.equal(first.settings.model, current);
  assert.equal(first.settings.access, 'read');
  await agent.send('Test message', [{ id: 'ref-id', title: 'Reading room' }]);
  const client = TestClient.current;
  for (const method of ['thread/start', 'turn/start']) assert.equal(client.calls.find(c => c.method === method).params.model, current);
  assert.equal(client.calls.find(c => c.method === 'turn/start').params.effort, 'high');
  assert.match(client.calls.find(c => c.method === 'turn/start').params.input[0].text, /ref-id/);
  assert.equal(agent.snapshot().messages.at(-1).content, 'Test message');
  assert.deepEqual(agent.snapshot().messages.at(-1).noteTitles, ['Reading room']);
  const turn = { id: 'turn-test', status: 'completed' };
  client.notify('turn/started', { turn });
  client.notify('thread/tokenUsage/updated', { turnId: turn.id, tokenUsage: { last: { totalTokens: 125, inputTokens: 100, cachedInputTokens: 75, outputTokens: 25 } } });
  client.notify('item/completed', { item: { id: 'answer', type: 'agentMessage', text: 'Done' } });
  client.notify('turn/completed', { turn });
  assert.equal(agent.snapshot().messages.at(-1).work.usage.total, 125);
  await agent.configure({ model: old });
  await agent.close(); agent = createNiwaAgent(options);
  await agent.connect();
  assert.equal(agent.snapshot().settings.model, old, 'manual selection survives restart');
  await agent.configure({ model: '' });
  await agent.connect();
  assert.equal(TestClient.current.calls.find(c => c.method === 'thread/resume').params.model, current);
  console.log('STORMY_MODELS_OK');
} finally {
  await agent?.close();
  codex.CodexClient = original;
  await removeFolder(dir);
}
