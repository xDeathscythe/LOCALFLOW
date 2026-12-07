// Runs inside the notes worker, so sync applies changes between complete note operations.
import { readFileSync } from 'node:fs';
import { createSyncLog, blobRefs } from './sync-log.mjs';
import { SYNC_TRANSPORT, sha256 } from './protocol.mjs';

const PREFIXES = ['note:', 'asset:'];
const refs = (entity, state) => (state && !state.deleted ? (entity.startsWith('asset:') ? [state.file] : blobRefs(state)) : []);

// T3-style text delta against a version the receiver already has: one replaced range, verified by hash.
export function textDelta(from, to) {
  let start = 0;
  const limit = Math.min(from.length, to.length);
  while (start < limit && from[start] === to[start]) start++;
  let end = 0;
  while (end < limit - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end++;
  return { at: start, del: from.length - start - end, ins: to.slice(start, to.length - end) };
}
export const applyDelta = (text, { at, del, ins }) => text.slice(0, at) + ins + text.slice(at + del);

export function createNotesSync(store, { file, deviceId }) {
  const log = createSyncLog(file, deviceId);
  const pending = new Set();
  const bytes = hash => log.blob(hash) || (store.syncAssetFile(hash) ? readFileSync(store.syncAssetFile(hash)) : null);
  const record = () => {
    const current = store.syncCollect(data => log.putBlob(data));
    for (const [entity, state] of current) if (!PREFIXES.some(prefix => entity.startsWith(prefix))) current.delete(entity);
    return PREFIXES.flatMap(prefix => log.record(new Map([...current].filter(([entity]) => entity.startsWith(prefix))), prefix));
  };
  // Initial import of existing notes as this device's first events.
  record();

  const materialize = () => {
    record();
    const plan = log.plan([...pending]);
    const missing = [...new Set(plan.flatMap(change => refs(change.entity, change.state)).filter(hash => !bytes(hash)))];
    if (missing.length) return { missing, applied: 0 };
    if (plan.length) {
      store.syncApply(plan, { blob: bytes, known: entity => log.entity(entity)?.state });
      log.materialized(plan);
      // Uploads are served from their files once written; drop the transfer copy.
      for (const change of plan) if (change.entity.startsWith('asset:') && !change.state.deleted && store.syncAssetFile(change.state.file)) log.dropBlob(change.state.file);
      record();
    }
    pending.clear();
    return { missing: [], applied: plan.length };
  };

  const encodeBlob = (hash, baseHash) => {
    const data = bytes(hash);
    if (!data || data.length > SYNC_TRANSPORT.inlineBlobBytes) return null;
    const text = data.toString('utf8');
    if (Buffer.from(text, 'utf8').equals(data)) {
      const base = baseHash && log.blob(baseHash);
      if (base) {
        const delta = textDelta(base.toString('utf8'), text);
        if (delta.ins.length * 2 < text.length) return { from: baseHash, ...delta };
      }
      return { t: text };
    }
    return { b: data.toString('base64') };
  };

  return {
    log, record, materialize,
    bytes,
    status: () => ({ deviceId, lastPos: log.lastPos(), cursors: log.cursors(), pending: pending.size }),
    cursors: options => log.cursors(options),

    // A subscriber's next batch. Current versions carry their data inline (as a delta when possible);
    // superseded intermediate versions travel as metadata only, like T3's coalesced stream updates.
    read({ afterPos = 0, cursors = {}, scope = 'all', subscriber = '', limit = SYNC_TRANSPORT.batchMaxEvents, maxBytes = SYNC_TRANSPORT.batchDecodedBytes }) {
      record();
      const { events, lastPos, done } = log.readSince({ afterPos, cursors, scope, subscriber, limit });
      const blobs = {};
      let size = 0, end = lastPos, finished = done;
      const sent = [];
      for (const event of events) {
        const current = log.entity(event.entity)?.heads.includes(event.id);
        const base = event.base[0] ? log.eventState(event.base[0]) : null;
        if (current) {
          for (const field of ['content', 'rich', 'database', 'file']) {
            const hash = event.state[field];
            if (typeof hash !== 'string' || blobs[hash]) continue;
            const encoded = encodeBlob(hash, field === 'file' ? null : base?.[field]);
            if (encoded) { blobs[hash] = encoded; size += JSON.stringify(encoded).length; }
          }
        }
        const { pos, id, ...wire } = event;
        sent.push(wire);
        size += JSON.stringify(wire).length;
        if (size >= maxBytes) { end = pos; finished = false; break; }
      }
      return { events: sent, blobs, lastPos: end, done: finished };
    },

    // Store a peer's batch, then apply what can be applied. Missing data is reported for an HTTP fetch.
    receive({ events = [], blobs = {}, complete = false, from = {} }) {
      for (const [hash, value] of Object.entries(blobs)) {
        let data = null;
        if (typeof value.t === 'string') data = Buffer.from(value.t, 'utf8');
        else if (typeof value.b === 'string') data = Buffer.from(value.b, 'base64');
        else if (value.from) { const base = log.blob(value.from); if (base) data = Buffer.from(applyDelta(base.toString('utf8'), value), 'utf8'); }
        if (data && data.length <= SYNC_TRANSPORT.maxBlobBytes && sha256(data) === hash) log.storeBlob(hash, data);
      }
      const { entities } = log.receive(events, { complete, from });
      entities.forEach(entity => pending.add(entity));
      return materialize();
    },
    storeBlob(hash, data) { log.storeBlob(hash, data); },
    close: () => log.close(),
  };
}
