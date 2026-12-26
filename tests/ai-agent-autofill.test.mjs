// Autofill by an agent, a setting of a database property: it searches the notes (and the web when allowed) in several
// steps before it writes the value, and fills the column again every day or week.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createNotesService } from '../host/notes-service.mjs';
import { createAiService } from '../host/notes/ai/service.mjs';
import { FakeClient } from './ai-fixture.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-ai-agent-fill-')), notes = createNotesService(directory, () => {});
let clock = Date.parse('2026-12-25T09:00:00Z');
const service = createAiService({ directory, binary: () => '', getNotes: async () => notes, notify: () => {}, native: async () => '', Client: FakeClient, getMemory: async () => [], timing: { agents: { settle: 30 }, autofill: { settle: 30, tick: 3_600_000, now: () => clock } } }), ai = service.methods;
try {
  await notes.create({ label: 'Supplier notes', content: 'Acme ships from Lyon.' });
  const base = await notes.create({ kind: 'database', label: 'Suppliers' }); let { database } = await notes.databasePage({ id: base.id, metadataOnly: true });
  await notes.databasePatch({ id: base.id, revision: database.revision, properties: [...database.properties, { id: 'city', name: 'City', type: 'text', autofill: { kind: 'custom', prompt: 'The city the supplier ships from', agent: { web: true, every: 'day' } } }] });
  ({ database } = await notes.databasePage({ id: base.id, metadataOnly: true })); assert.deepEqual(database.properties.find(item => item.id === 'city').autofill.agent, { web: true, every: 'day' }, 'the setting is stored');
  await notes.databaseAddRow({ id: base.id, label: 'Acme' });
  const rows = (await notes.databasePage({ id: base.id })).database.rows, value = async () => (await notes.databaseRow({ id: base.id, rowId: rows[0].id })).database.rows[0].values.city;
  // The agent searches and reads before it answers; the web is on for it.
  FakeClient.calls.length = 0; FakeClient.play = async ({ tool, thread }) => { assert(thread.dynamicTools?.some(item => item.name === 'notes_search'), 'the agent has the notes tools'); const found = await tool('notes_search', { query: 'Acme' }); await tool('notes_read', { id: found.value.results[0].id }); return JSON.stringify({ value: 'Lyon' }); };
  const result = await ai.autofillRun({ id: base.id, rowIds: [rows[0].id], property: 'city' }); assert.equal(result.done, 1, JSON.stringify(result.failed)); assert.equal(await value(), 'Lyon');
  assert.equal(FakeClient.calls.at(-1).thread.config.web_search, 'live', 'web search is allowed'); assert(FakeClient.calls.at(-1).turn.outputSchema.properties.value);
  // Every day: the first check fills the column, the next one within the day does nothing, a day later it runs again.
  let runs = 0; FakeClient.play = async () => { runs++; return JSON.stringify({ value: `Lyon ${runs}` }); };
  await service.start(); await service.autofillDue(); assert.equal(await value(), 'Lyon 1'); await service.autofillDue(); assert.equal(runs, 1, 'not twice in a day');
  clock += 86_400_000; await service.autofillDue(); assert.equal(await value(), 'Lyon 2');
  console.log('AI_AGENT_AUTOFILL_OK: an agent fills a property with notes search and web, on a schedule');
} finally { service.close(); await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
process.exit(0);
