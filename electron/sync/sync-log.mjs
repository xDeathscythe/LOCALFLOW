// Per-device event log for multi-device sync.
// Like T3 Code, each origin is the only writer of its own ordered event stream and a reader resumes from
// a cursor (here one per origin). Unlike T3 there are several replicas, so an entity's state is a
// deterministic function of its event graph: every replica converges on the same result in any order.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { sha256 } from './protocol.mjs';

// Two branches that both changed one of these fields keep both versions as conflict copies.
export const CONTENT_FIELDS = new Set(['content', 'rich', 'database']);
const BLOB_FIELDS = ['content', 'rich', 'database'];

export const stable = value => JSON.stringify(value, (key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(name => [name, item[name]])) : item);
const same = (left, right) => stable(left) === stable(right);
const later = (left, right) => right.hlc - left.hlc || (left.origin < right.origin ? -1 : left.origin > right.origin ? 1 : right.seq - left.seq);
export const conflictCopyId = (entity, eventId) => `${entity.slice(0, entity.indexOf(':') + 1)}c-${sha256(`${entity}\0${eventId}`).slice(0, 32)}`;
export const eventId = (origin, seq) => `${origin}:${seq}`;
export const blobRefs = state => state ? BLOB_FIELDS.map(field => state[field]).filter(value => typeof value === 'string') : [];

export function mergeStates(winner, loser, base) {
  const changed = (state, field) => !base || !same(state[field], base[field]);
  const anyChange = state => Object.keys({ ...state, ...base }).some(field => field !== 'deleted' && changed(state, field));
  if (winner.deleted && !loser.deleted) return { state: anyChange(loser) ? { ...loser, deleted: false } : winner, conflict: false };
  if (loser.deleted && !winner.deleted) return { state: anyChange(winner) || !base ? winner : loser, conflict: false };
  const state = { ...winner };
  let conflict = false;
  for (const field of new Set([...Object.keys(winner), ...Object.keys(loser)])) {
    if (field === 'deleted' || same(winner[field], loser[field])) continue;
    const winnerChanged = changed(winner, field), loserChanged = changed(loser, field);
    if (loserChanged && !winnerChanged) state[field] = loser[field];
    else if (loserChanged && CONTENT_FIELDS.has(field)) conflict = true;
  }
  return { state, conflict };
}

export function createSyncLog(file, deviceId) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events(pos INTEGER PRIMARY KEY AUTOINCREMENT, origin TEXT NOT NULL, seq INTEGER NOT NULL,
      entity TEXT NOT NULL, base TEXT NOT NULL, hlc INTEGER NOT NULL, state TEXT NOT NULL, UNIQUE(origin, seq));
    CREATE INDEX IF NOT EXISTS events_entity ON events(entity);
    CREATE TABLE IF NOT EXISTS entities(entity TEXT PRIMARY KEY, heads TEXT NOT NULL, state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS owners(entity TEXT PRIMARY KEY, origin TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS origins(origin TEXT PRIMARY KEY, seq INTEGER NOT NULL, complete INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS blobs(hash TEXT PRIMARY KEY, data BLOB NOT NULL, created INTEGER NOT NULL);`);
  const q = {
    meta: db.prepare('SELECT value FROM meta WHERE key=?'),
    setMeta: db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value'),
    insert: db.prepare('INSERT OR IGNORE INTO events(origin,seq,entity,base,hlc,state) VALUES(?,?,?,?,?,?)'),
    byEntity: db.prepare('SELECT origin,seq,base,hlc,state FROM events WHERE entity=?'),
    since: db.prepare('SELECT pos,origin,seq,entity,base,hlc,state FROM events WHERE pos>? ORDER BY pos LIMIT ?'),
    event: db.prepare('SELECT state FROM events WHERE origin=? AND seq=?'),
    lastPos: db.prepare('SELECT coalesce(max(pos),0) AS pos FROM events'),
    entity: db.prepare('SELECT heads,state FROM entities WHERE entity=?'),
    entities: db.prepare('SELECT entity,heads,state FROM entities'),
    setEntity: db.prepare('INSERT INTO entities VALUES(?,?,?) ON CONFLICT(entity) DO UPDATE SET heads=excluded.heads,state=excluded.state'),
    owner: db.prepare('SELECT origin FROM owners WHERE entity=?'),
    setOwner: db.prepare('INSERT OR IGNORE INTO owners VALUES(?,?)'),
    origin: db.prepare('SELECT seq,complete FROM origins WHERE origin=?'),
    origins: db.prepare('SELECT origin,seq,complete FROM origins'),
    setOrigin: db.prepare('INSERT INTO origins VALUES(?,?,?) ON CONFLICT(origin) DO UPDATE SET seq=max(seq,excluded.seq),complete=excluded.complete'),
    blob: db.prepare('SELECT data FROM blobs WHERE hash=?'),
    hasBlob: db.prepare('SELECT 1 AS found FROM blobs WHERE hash=?'),
    putBlob: db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?,?)'),
  };
  const transaction = fn => {
    if (db.isTransaction) return fn();
    db.exec('BEGIN');
    try { const result = fn(); db.exec('COMMIT'); return result; } catch (error) { if (db.isTransaction) db.exec('ROLLBACK'); throw error; }
  };
  const meta = (key, fallback) => q.meta.get(key)?.value ?? fallback;
  let hlc = Number(meta('hlc', 0));
  const tick = seen => { hlc = Math.max(Date.now(), hlc + 1, Number(seen || 0) + 1); q.setMeta.run('hlc', String(hlc)); return hlc; };
  const row = value => ({ id: eventId(value.origin, value.seq), origin: value.origin, seq: Number(value.seq), base: JSON.parse(value.base), hlc: Number(value.hlc), state: JSON.parse(value.state) });
  const entityRow = name => { const value = q.entity.get(name); return value ? { heads: JSON.parse(value.heads), state: JSON.parse(value.state) } : null; };

  // State of one entity from all events known here; extra leaves fold into the latest one deterministically.
  function resolve(entity) {
    const events = new Map(q.byEntity.all(entity).map(value => { const event = row(value); return [event.id, event]; }));
    if (!events.size) return null;
    const referenced = new Set([...events.values()].flatMap(event => event.base));
    const leaves = [...events.values()].filter(event => !referenced.has(event.id)).sort(later);
    const ancestors = start => {
      const seen = new Set(), queue = [...start];
      while (queue.length) { const id = queue.pop(); if (seen.has(id) || !events.has(id)) continue; seen.add(id); queue.push(...events.get(id).base); }
      return seen;
    };
    let state = leaves[0].state, heads = [leaves[0].id];
    const copies = [];
    for (const leaf of leaves.slice(1)) {
      const mine = ancestors(heads), theirs = ancestors([leaf.id]);
      const common = [...mine].filter(id => theirs.has(id));
      const nearest = common.filter(id => !common.some(other => other !== id && ancestors([other]).has(id))).map(id => events.get(id)).sort(later)[0];
      const merged = mergeStates(state, leaf.state, nearest?.state);
      state = merged.state;
      if (merged.conflict) copies.push({ entity: conflictCopyId(entity, leaf.id), state: { ...leaf.state, label: `${String(leaf.state.label || 'Untitled').slice(0, 280)} (conflict copy)`, after: entity.slice(entity.indexOf(':') + 1), deleted: false }, source: entity });
      heads.push(leaf.id);
    }
    return { state, heads: heads.sort(), copies, leaves: leaves.map(leaf => leaf.state) };
  }

  // Resolved states for these entities and the conflict copies they imply, compared with what is materialized here.
  function plan(entities) {
    const changes = new Map();
    const consider = (entity, next) => {
      const current = entityRow(entity);
      if (!current || !same(current.state, next.state) || !same(current.heads, next.heads)) changes.set(entity, { entity, ...next, previous: current?.state || null });
    };
    for (const entity of entities) {
      const resolved = resolve(entity);
      if (!resolved) continue;
      consider(entity, { state: resolved.state, heads: resolved.heads });
      for (const copy of resolved.copies) if (!q.byEntity.all(copy.entity).length) consider(copy.entity, { state: copy.state, heads: [] });
    }
    return [...changes.values()];
  }

  const ownerOf = entity => q.owner.get(entity)?.origin || null;
  const cursorOf = origin => Number(q.origin.get(origin)?.seq || 0);

  function appendOne(entity, state) {
    const current = entityRow(entity);
    // Closing a fork here: first give the conflict copies it implied their own history so they outlive it.
    if (current?.heads.length > 1) for (const copy of resolve(entity)?.copies || []) if (!q.byEntity.all(copy.entity).length) appendOne(copy.entity, entityRow(copy.entity)?.state || copy.state);
    const seq = cursorOf(deviceId) + 1, base = current?.heads || [];
    q.insert.run(deviceId, seq, entity, JSON.stringify(base), tick(), stable(state));
    q.setOrigin.run(deviceId, seq, 1);
    if (!base.length) q.setOwner.run(entity, deviceId);
    q.setEntity.run(entity, JSON.stringify([eventId(deviceId, seq)]), stable(state));
    return eventId(deviceId, seq);
  }

  return {
    deviceId,
    close: () => db.close(),
    transaction,
    meta, setMeta: (key, value) => q.setMeta.run(key, String(value)),
    resolve, plan, ownerOf,
    entity: entityRow,
    entities: () => q.entities.all().map(value => ({ entity: value.entity, heads: JSON.parse(value.heads), state: JSON.parse(value.state) })),
    lastPos: () => Number(q.lastPos.get().pos),

    // Local edits: append events for entities whose state differs from the materialized one.
    record(current, prefix) {
      return transaction(() => {
        const appended = [];
        for (const [entity, state] of current) {
          const known = entityRow(entity);
          if (!known || !same(known.state, state)) appended.push(appendOne(entity, state));
        }
        for (const { entity, state } of this.entities()) if (entity.startsWith(prefix) && !current.has(entity) && !state.deleted) appended.push(appendOne(entity, { ...state, deleted: true }));
        return appended;
      });
    },

    // Events from a peer. Unknown ones are stored; the caller materializes plan(result.entities).
    // `complete` lists the origins (or `true` for all) whose stream carries every event after the cursors in `from`.
    receive(events, { complete = false, from = {} } = {}) {
      const whole = origin => complete === true || (Array.isArray(complete) && complete.includes(origin));
      return transaction(() => {
        const entities = new Set();
        for (const event of events) {
          if (event.origin === deviceId) continue;
          if (!q.insert.run(event.origin, event.seq, event.entity, JSON.stringify(event.base || []), event.hlc, stable(event.state)).changes) continue;
          tick(event.hlc);
          if (!event.base?.length) q.setOwner.run(event.entity, event.origin);
          const previous = q.origin.get(event.origin);
          const contiguous = whole(event.origin) && (!(event.origin in from) || Boolean(previous?.complete));
          q.setOrigin.run(event.origin, event.seq, contiguous ? 1 : 0);
          entities.add(event.entity);
        }
        return { entities: [...entities] };
      });
    },
    // After the store applied a plan, record what is now materialized.
    materialized(changes) { transaction(() => { for (const change of changes) q.setEntity.run(change.entity, JSON.stringify(change.heads), stable(change.state)); }); },
    forget(entities) { transaction(() => { for (const entity of entities) db.prepare('DELETE FROM entities WHERE entity=?').run(entity); }); },

    // Cursors this device asks a peer to resume from. Partial origins restart at zero for a full replica.
    cursors({ completeOnly = false } = {}) {
      const result = {};
      for (const value of q.origins.all()) if (value.origin !== deviceId && (!completeOnly || value.complete)) result[value.origin] = Number(value.seq);
      return result;
    },
    // Events a subscriber is missing, in local insertion order (which keeps causal order per connection).
    readSince({ afterPos = 0, cursors = {}, scope = 'all', subscriber = '', limit = 512 }) {
      const rows = q.since.all(afterPos, limit);
      const events = [];
      for (const value of rows) {
        if (value.origin === subscriber || Number(value.seq) <= Number(cursors[value.origin] || 0)) continue;
        // A device without "Sync notes here" serves only its own stream; a partial subscriber gets only entities it created.
        if (scope === 'own' && value.origin !== deviceId) continue;
        if (scope === 'owned' && ownerOf(value.entity) !== subscriber) continue;
        events.push({ ...row(value), entity: value.entity, pos: Number(value.pos) });
      }
      return { events, lastPos: rows.length ? Number(rows.at(-1).pos) : afterPos, done: rows.length < limit };
    },

    putBlob(data) {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
      const hash = sha256(buffer);
      q.putBlob.run(hash, buffer, Date.now());
      return hash;
    },
    storeBlob(hash, data) {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
      if (sha256(buffer) !== hash) throw new Error('Blob hash mismatch.');
      q.putBlob.run(hash, buffer, Date.now());
    },
    blob: hash => { const value = q.blob.get(hash)?.data; return value ? Buffer.from(value) : null; },
    hasBlob: hash => Boolean(q.hasBlob.get(hash)),
    dropBlob: hash => { db.prepare('DELETE FROM blobs WHERE hash=?').run(hash); },
    eventState(id) {
      const at = id.lastIndexOf(':'), value = q.event.get(id.slice(0, at), Number(id.slice(at + 1)));
      return value ? JSON.parse(value.state) : null;
    },
    missingBlobs(entities) {
      const missing = new Set();
      for (const change of entities) {
        for (const hash of blobRefs(change.state)) if (!this.hasBlob(hash)) missing.add(hash);
      }
      return [...missing];
    },
    // Blobs only the current or competing versions still need; old autosave versions are dropped after 30 days.
    prune(maxAgeMs = 30 * 24 * 60 * 60 * 1000) {
      const keep = new Set();
      for (const { entity, state } of this.entities()) [state, ...(resolve(entity)?.leaves || [])].flatMap(blobRefs).forEach(hash => keep.add(hash));
      const old = db.prepare('SELECT hash FROM blobs WHERE created<?').all(Date.now() - maxAgeMs).map(value => value.hash).filter(hash => !keep.has(hash));
      transaction(() => { for (const hash of old) db.prepare('DELETE FROM blobs WHERE hash=?').run(hash); });
      return old.length;
    },
  };
}
