import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHistoryStore } from '../host/history-store.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-history-')), temporary = join(directory, 'runtime', 'temp');
mkdirSync(temporary, { recursive: true });
let clock = 1_000_000_000_000, sequence = 0;
const options = { temporary, now: () => clock };
const record = () => { const file = join(temporary, `recording-1-${++sequence}.webm`); writeFileSync(file, `audio ${sequence}`); return file; };
const result = text => ({ rawText: text, polishedText: '', language: 'en', duration: 3, segments: [{ start: 0, end: 3, text }] });
let store = createHistoryStore(directory, options);
try {
  // A recording moves out of the temporary folder and survives a restart.
  const first = record(), saved = store.add({ id: 'one', name: 'Recording one', path: first, result: result('Buy milk and Žito') });
  assert(!existsSync(first)); assert(existsSync(saved.path));
  store.close(); store = createHistoryStore(directory, options);
  assert.equal(store.call('read', { id: 'one' }).result.rawText, 'Buy milk and Žito');
  assert.equal(store.call('list', { search: 'zito MILK' }).items.length, 1);
  assert.equal(store.call('list', { search: 'bread' }).items.length, 0);
  assert.equal(Buffer.from(store.call('audio', { id: 'one' }).data, 'base64').toString(), 'audio 1');
  // Transcribing the kept recording again updates its entry instead of adding one.
  assert.equal(store.add({ id: 'again', name: 'x', path: saved.path, result: result('Second try') }).id, 'one');
  assert.equal(store.call('list').total, 1); assert.equal(store.call('read', { id: 'one' }).name, 'Recording one');
  // An imported file is neither moved nor deleted.
  const imported = join(directory, 'talk.mp3'); writeFileSync(imported, 'mp3'); clock += 1000;
  store.add({ id: 'file', name: 'talk.mp3', kind: 'import', path: imported, result: result('A talk') });
  assert.throws(() => store.call('removeAudio', { id: 'file' }), /Imported files/);
  store.call('remove', { id: 'file' }); assert(existsSync(imported));
  // Pages, renaming, removing the audio only.
  for (let i = 0; i < 5; i++) { clock += 1000; store.add({ id: `n${i}`, name: `Note ${i}`, path: record(), result: result(`text ${i}`) }); }
  const page = store.call('list', { limit: 4 }); assert(page.more); assert.equal(page.items[0].id, 'n4');
  assert.equal(store.call('list', { limit: 4, before: page.items.at(-1).createdAt }).items.length, 2);
  store.call('rename', { id: 'n0', name: 'Groceries' }); assert.equal(store.call('list', { search: 'groceries' }).items[0].id, 'n0');
  assert.equal(store.call('removeAudio', { id: 'n0' }).available, false); assert.equal(store.call('read', { id: 'n0' }).result.rawText, 'text 0');
  // Old recordings expire, their transcripts stay.
  clock += 31 * 86_400_000; store.add({ id: 'new', name: 'New', path: record(), result: result('new') });
  assert.equal(store.call('list', { limit: 200 }).items.filter(item => item.available).length, 1); assert.equal(store.call('list').total, 7);
  // No audio kept: the file stays for a retry until the next recording.
  store.call('configure', { audioDays: 0 }); const a = record(), b = record();
  assert.equal(store.add({ id: 'a', name: 'a', path: a, result: result('a') }).path, a); assert(existsSync(a));
  store.add({ id: 'b', name: 'b', path: b, result: result('b') }); assert(!existsSync(a)); assert(existsSync(b));
  // Off: nothing is stored.
  store.call('configure', { enabled: false }); const before = store.call('list').total;
  assert.equal(store.add({ id: 'off', name: 'off', path: record(), result: result('secret') }).id, null); assert.equal(store.call('list').total, before);
  assert.throws(() => store.call('configure', { audioDays: 3 }), /Invalid/); assert.throws(() => store.call('constructor'), /Unknown/);
  record(); assert(store.call('storage').leftovers >= 1); assert.equal(store.call('removeLeftovers').leftovers, 0);
  store.call('clear'); assert.equal(store.call('list').total, 0); assert.equal(store.call('storage').recordings, 0);
  console.log('HISTORY_OK: stored transcripts, search, retry, retention, off switch, imported files untouched, clear');
} finally { store.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
