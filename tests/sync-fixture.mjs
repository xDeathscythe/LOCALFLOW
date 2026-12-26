// Notes stores in temporary folders that sync without a network, step by step, so that tests can stop anywhere.
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesStore } from '../host/notes-store.mjs';

process.env.LOCALFLOW_TEST_SYNC = '1';
export const PROTOCOL = 1;
export const createRandom = seed => { let state = seed >>> 0 || 1; const next = () => { state = (state + 0x6d2b79f5) >>> 0; let value = Math.imul(state ^ state >>> 15, 1 | state); value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value; return ((value ^ value >>> 14) >>> 0) / 4294967296; }; return { next, int: count => Math.floor(next() * count), pick: list => list[Math.floor(next() * list.length)], chance: value => next() < value }; };
/** The same seed gives the same ids and times, so that a failed run can be repeated. */
export function repeatable(seed) {
  const random = createRandom(seed * 7919 + 1), Real = globalThis.RealDate ||= Date; let now = Real.parse('2026-12-25T08:00:00Z'); const hex = count => Array.from({ length: count }, () => random.int(16).toString(16)).join('');
  crypto.randomUUID = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`; syncBuiltinESMExports(); const tick = () => { now += random.int(3); return now; };
  globalThis.Date = class extends Real { constructor(...values) { if (values.length) super(...values); else super(tick()); } static now() { return tick(); } };
}
export function openStore(name, { on = true, directory = mkdtempSync(join(tmpdir(), `localflow-sync-${name}-`)) } = {}) {
  let store = createNotesStore(directory, () => {}); if (on) store.syncConfigure({ on: true });
  return { name, directory, get store() { return store; }, reopen() { try { store.close(); } catch { /* Closed already. */ } store = createNotesStore(directory, () => {}); }, close() { store.close(); rmSync(directory, { recursive: true, force: true }); } };
}
const hello = (from, to) => { const { id, here, known, epoch } = from.store.syncState(), answer = to.store.syncHello({ id, name: from.name, here, known, epoch, protocol: PROTOCOL }); if (answer.clone) { from.store.syncRotate(); return hello(from, to); } return answer; };
/** Everything `from` has that `to` is missing. stop(step) may throw to break the connection there. */
export function transfer(from, to, { stop = () => {}, bytes, count = () => {} } = {}) {
  hello(from, to); let answer = hello(to, from); answer = hello(from, to); stop('hello'); const me = from.store.syncState().id, peer = to.store.syncState().id; let cursor = answer.cursor;
  for (;;) {
    const batch = JSON.parse(JSON.stringify(from.store.syncPull({ peer, known: to.store.syncState().known, after: cursor, bytes }))); count(JSON.stringify(batch).length); stop('pull'); let result = to.store.syncReceive({ peer: me, batch }); stop('receive');
    while (result.need.length) { const docs = JSON.parse(JSON.stringify(from.store.syncDocs({ ids: result.need }))); count(JSON.stringify(docs).length); stop('docs'); result = to.store.syncReceiveDocs({ peer: me, docs: docs.docs }); stop('stored'); }
    if (result.retry) { cursor = result.cursor; continue; } cursor = result.cursor; if (batch.done) { if (result.committed) { stop('commit'); from.store.syncSent({ peer, upto: batch.next }); stop('sent'); } return result; }
  }
}
export const exchange = (a, b, options) => { transfer(a, b, options); return transfer(b, a, options); };
/** Goes round until nobody has anything new. */
export function settle(stores, limit = 30) {
  for (let round = 0; round < limit; round++) { const before = stores.map(entry => entry.store.syncState().seq); for (const a of stores) for (const b of stores) if (a !== b) transfer(a, b); if (stores.every((entry, index) => entry.store.syncState().seq === before[index])) return round; }
  throw new Error('The stores do not come to rest.');
}
export const paragraph = (text, blockId) => ({ type: 'paragraph', ...(blockId ? { attrs: { blockId } } : {}), content: text ? [{ type: 'text', text }] : [] });
export const documentOf = blocks => ({ type: 'doc', content: blocks }), textOf = node => node.text || (node.content || []).map(textOf).join(' ');
export const body = blocks => ({ document: documentOf(blocks), content: blocks.map(textOf).join('\n\n') });
export const treeOf = (items, depth = 0) => items.flatMap(item => [`${'  '.repeat(depth)}${item.label}`, ...treeOf(item.children || [], depth + 1)]);
