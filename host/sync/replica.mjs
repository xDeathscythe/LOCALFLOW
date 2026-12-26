// The replicated form of the notes, kept beside them in the same database and the same transactions. Triggers note which
// records changed; capture() turns that into stamped fields, apply() merges what another computer sent and writes the
// result into the notes. Outside of these two steps the notes and their replicated form always say the same. docs/sync.md.
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { displayValue } from '../notes/database-values.mjs';
import { remember } from '../notes/database-patch.mjs';
import { seededId } from '../notes/database-rows.mjs';
import { build, covers, difference, dropOld, isGone, joinSeen, later, pack, pathOf, relation, same, seenBy, splitPath, stable, stampOf, treeOf, unpack } from './fields.mjs';
import { applyDelta, mergeDocuments, textDelta } from './merge.mjs';
import { assignOrder, between } from './order.mjs';
import { createRepair } from './repair.mjs';
import { mergeEntry, same as alike } from './ai-merge.mjs';
import { essential, localSettings, localWorkspace, shapeOf, sharedInbox, worthShowing } from './shapes.mjs';

const { resolveAsset } = createRequire(import.meta.url)('../notes/asset-path.cjs');
export const PROTOCOL = 1;
const digest = (content, rich) => createHash('sha256').update(content || '').update('\0').update(rich || '').digest('hex').slice(0, 32), sha = (...parts) => createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 32);
const kindOf = key => key.slice(0, key.indexOf(':')), idOf = key => key.slice(key.indexOf(':') + 1), pageKey = id => `page:${id}`, rowKey = (database, id) => `row:${database}/${id}`, rowParts = key => { const id = idOf(key), at = id.indexOf('/'); return [id.slice(0, at), id.slice(at + 1)]; };
const LIVE = 0, TRASH = 1, GONE = 2, WAITING = 3;

export function createReplica(context) {
  const { storage, methods, find, parentOf, commit, emit } = context, db = storage.db;
  db.exec(`CREATE TABLE IF NOT EXISTS remote_sync_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS remote_sync_origins(n INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS remote_sync_state(key TEXT PRIMARY KEY,kind TEXT NOT NULL,seq INTEGER NOT NULL,place INTEGER NOT NULL,parent TEXT,ref TEXT,ord TEXT,data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS remote_sync_state_seq ON remote_sync_state(seq); CREATE INDEX IF NOT EXISTS remote_sync_state_parent ON remote_sync_state(kind,parent,ord); CREATE INDEX IF NOT EXISTS remote_sync_state_ref ON remote_sync_state(ref); CREATE INDEX IF NOT EXISTS remote_sync_state_place ON remote_sync_state(place,kind) WHERE place>0;
    CREATE TABLE IF NOT EXISTS remote_sync_dirty(key TEXT PRIMARY KEY) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS remote_sync_issued(t INTEGER PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS remote_sync_versions(id TEXT NOT NULL,hash TEXT NOT NULL,content TEXT NOT NULL,rich TEXT,PRIMARY KEY(id,hash));
    CREATE TABLE IF NOT EXISTS remote_sync_shared(peer TEXT NOT NULL,id TEXT NOT NULL,hash TEXT,staged TEXT,PRIMARY KEY(peer,id)); CREATE INDEX IF NOT EXISTS remote_sync_shared_page ON remote_sync_shared(id);
    CREATE TABLE IF NOT EXISTS remote_sync_inbox(peer TEXT NOT NULL,key TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(peer,key));
    CREATE TABLE IF NOT EXISTS remote_sync_peers(id TEXT PRIMARY KEY,data TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS remote_sync_ids(kind TEXT NOT NULL,uid TEXT NOT NULL,local INTEGER NOT NULL,PRIMARY KEY(kind,uid)) WITHOUT ROWID; CREATE UNIQUE INDEX IF NOT EXISTS remote_sync_ids_local ON remote_sync_ids(kind,local);
    CREATE TABLE IF NOT EXISTS remote_sync_assets(url TEXT PRIMARY KEY,tries INTEGER NOT NULL DEFAULT 0,next INTEGER NOT NULL DEFAULT 0,error TEXT) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS remote_sync_ai(key TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS remote_sync_ai_seen(key TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID;`);
  const on = "(SELECT value FROM remote_sync_meta WHERE key='on')='1'";
  // Made once, in one transaction; raise the number when one of them changes, so that older files get the new form.
  const TRIGGERS = '2', current = db.prepare("SELECT value FROM remote_sync_meta WHERE key='triggers'").get()?.value === TRIGGERS, trigger = (name, event, keys, when = '', before = '') => current || db.exec(`CREATE TRIGGER remote_sync_note_${name} AFTER ${event} WHEN ${on}${when ? ` AND ${when}` : ''} BEGIN ${before}${keys.map(key => `INSERT INTO remote_sync_dirty SELECT ${key} WHERE NOT EXISTS(SELECT 1 FROM remote_sync_dirty WHERE key=${key});`).join(' ')} END;`);
  const both = (table, column, prefix) => { trigger(`${table}_insert`, `INSERT ON ${table}`, [`'${prefix}:'||new.${column}`]); trigger(`${table}_update`, `UPDATE ON ${table}`, [`'${prefix}:'||new.${column}`]); trigger(`${table}_delete`, `DELETE ON ${table}`, [`'${prefix}:'||old.${column}`]); };
  storage.transaction(() => {
  if (!current) for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'remote_sync_note_%'").all()) db.exec(`DROP TRIGGER "${name}"`);
  trigger('pages_insert', 'INSERT ON pages', ["'page:'||new.id", "'order:'||coalesce(new.parent_id,'')"]); trigger('pages_delete', 'DELETE ON pages', ["'page:'||old.id"]);
  trigger('pages_update', 'UPDATE ON pages', ["'page:'||new.id"], 'old.metadata IS NOT new.metadata OR old.parent_id IS NOT new.parent_id'); trigger('pages_order', 'UPDATE ON pages', ["'order:'||coalesce(new.parent_id,'')"], 'old.position IS NOT new.position OR old.parent_id IS NOT new.parent_id');
  // A version another computer has stays here until both have a newer one: changes are sent and merged against it.
  trigger('documents_update', 'UPDATE ON documents', ["'doc:'||new.id"], "NOT EXISTS(SELECT 1 FROM remote_sync_dirty WHERE key='doc:'||new.id)", `INSERT INTO remote_sync_versions SELECT old.id,s.ref,old.content,old.rich FROM remote_sync_state s WHERE s.key='doc:'||old.id AND EXISTS(SELECT 1 FROM remote_sync_shared h WHERE h.id=old.id AND (h.hash=s.ref OR h.staged=s.ref)) AND NOT EXISTS(SELECT 1 FROM remote_sync_versions v WHERE v.id=old.id AND v.hash=s.ref); `);
  trigger('documents_insert', 'INSERT ON documents', ["'doc:'||new.id"]); trigger('documents_delete', 'DELETE ON documents', ["'doc:'||old.id"]);
  both('databases', 'id', 'db'); trigger('rows_insert', 'INSERT ON database_rows', ["'row:'||new.database_id||'/'||new.id", "'rows:'||new.database_id"]); trigger('rows_update', 'UPDATE OF payload ON database_rows', ["'row:'||new.database_id||'/'||new.id"], 'old.payload IS NOT new.payload'); trigger('rows_order', 'UPDATE OF position ON database_rows', ["'row:'||new.database_id||'/'||new.id", "'rows:'||new.database_id"], 'old.position IS NOT new.position'); trigger('rows_delete', 'DELETE ON database_rows', ["'row:'||old.database_id||'/'||old.id"]);
  trigger('deleted_insert', 'INSERT ON database_deleted', ["'row:'||new.database_id||'/'||new.id"], "new.kind='row'"); trigger('deleted_delete', 'DELETE ON database_deleted', ["'row:'||old.database_id||'/'||old.id"], "old.kind='row'");
  for (const event of ['INSERT', 'UPDATE']) trigger(`workspace_meta_${event}`, `${event} ON workspace_meta`, ["new.key||':'"], "new.key IN ('trash','imports')");
  both('comment_threads', 'id', 'comment'); both('reminders', 'id', '#reminder'); both('inbox', 'id', '#inbox'); both('notes_workspace', 'key', 'ws'); both('notes_emoji', 'name', 'emoji'); both('remote_sync_ai', 'key', 'ai');
  for (const [event, row] of [['INSERT', 'new'], ['UPDATE', 'new'], ['DELETE', 'old']]) trigger(`page_reactions_${event}`, `${event} ON page_reactions`, [`'react:'||${row}.page_id||'/'||${row}.emoji`]);
  if (!current) { db.prepare("INSERT OR REPLACE INTO remote_sync_meta VALUES('triggers',?)").run(TRIGGERS); /* A sync that was on before these records were part of it takes them in now. */ if (db.prepare(`SELECT ${on} AS yes`).get().yes) db.exec("INSERT OR IGNORE INTO remote_sync_dirty SELECT 'emoji:'||name FROM notes_emoji; INSERT OR IGNORE INTO remote_sync_dirty SELECT 'react:'||page_id||'/'||emoji FROM page_reactions; INSERT OR IGNORE INTO remote_sync_dirty SELECT 'ws:'||key FROM notes_workspace;"); }
  });

  // ---------- one operation ----------
  const metaRead = db.prepare('SELECT value FROM remote_sync_meta WHERE key=?'), metaWrite = db.prepare('INSERT INTO remote_sync_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  const meta = (key, fallback = null) => { const row = metaRead.get(key); return row ? JSON.parse(row.value) : fallback; }, setMeta = (key, value) => metaWrite.run(key, JSON.stringify(value));
  const originIds = new Map(), originNames = new Map(), originIndex = id => { if (!originIds.has(id)) { const known = db.prepare('SELECT n FROM remote_sync_origins WHERE id=?').get(id)?.n ?? Number(db.prepare('INSERT INTO remote_sync_origins(id) VALUES(?)').run(id).lastInsertRowid); originIds.set(id, known); originNames.set(known, id); } return originIds.get(id); }, originName = n => { if (!originNames.has(n)) { const id = db.prepare('SELECT id FROM remote_sync_origins WHERE n=?').get(n).id; originNames.set(n, id); originIds.set(id, n); } return originNames.get(n); };
  const select = db.prepare('SELECT key,kind,seq,place,parent,ref,ord,data FROM remote_sync_state WHERE key=?'), upsert = db.prepare('INSERT INTO remote_sync_state VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET seq=excluded.seq,place=excluded.place,parent=excluded.parent,ref=excluded.ref,ord=excluded.ord,data=excluded.data'), erase = db.prepare('DELETE FROM remote_sync_state WHERE key=?');
  let op = null;
  /** Everything one call works with: loaded records, the stamp of its own writes, the lists it looked up. */
  const begin = () => { originIds.clear(); originNames.clear(); op = { me: meta('id'), entities: new Map(), changed: new Set(), stamp: null, clock: meta('clock', 0), seq: meta('seq', 0), known: meta('known', {}), contents: new Map(), touched: new Set(), paths: new Map(), alive: new Map(), trash: null }; return op; };
  const stamp = () => op.stamp ||= (() => { const t = Math.max(Date.now(), op.clock + 1); op.clock = t; op.issued = t; return { t, o: op.me }; })();
  const known = () => ({ ...op.known, [op.me]: Math.max(op.issued || 0, op.known[op.me] || 0) });
  function load(key, create = false) {
    let entity = op.entities.get(key); if (entity) return entity; const row = select.get(key);
    if (!row && !create) return null; entity = row ? { key, kind: row.kind, place: row.place, fields: unpack(JSON.parse(row.data), originName) } : { key, kind: kindOf(key), place: LIVE, fields: new Map(), fresh: true }; op.entities.set(key, entity); return entity;
  }
  const value = (entity, path) => entity?.fields.get(path)?.value, touch = entity => { op.changed.add(entity); return entity; };
  function write(entity, path, next, own = stamp()) { const before = entity.fields.get(path); entity.fields.set(path, { value: next, stamp: before ? stampOf(own, seenBy(before.stamp)) : own }); if (entity.kind === 'db') op.alive.delete(idOf(entity.key)); touch(entity); }
  function place(entity, next) { if (entity.place !== next) { entity.place = next; touch(entity); } }
  function flush() {
    for (const entity of op.changed) {
      if (entity.dropped) { erase.run(entity.key); continue; } const ref = entity.kind === 'doc' ? value(entity, 'doc')?.h : entity.kind === 'row' ? value(entity, 'pageId') : null, parent = entity.kind === 'page' ? value(entity, 'parent') || '' : entity.kind === 'row' ? rowParts(entity.key)[0] : null;
      upsert.run(entity.key, entity.kind, ++op.seq, entity.place, parent, ref ?? null, value(entity, '~') ?? null, JSON.stringify(pack(entity.fields, originIndex)));
    }
    op.changed.clear();
  }
  const drop = key => { const entity = load(key); if (entity) { entity.dropped = true; entity.fields = new Map(); touch(entity); flush(); op.entities.delete(key); } };
  const finish = () => { flush(); if (op.issued) { op.known = known(); db.prepare('INSERT OR IGNORE INTO remote_sync_issued VALUES(?)').run(op.issued); } setMeta('clock', op.clock); setMeta('seq', op.seq); setMeta('known', op.known); };
  const children = id => { flush(); return db.prepare("SELECT key FROM remote_sync_state WHERE kind='page' AND parent=? AND place!=2 ORDER BY ord,key").all(id || '').map(row => row.key); }, rowsOfPage = id => { flush(); return db.prepare("SELECT key FROM remote_sync_state WHERE ref=? AND kind='row' AND place!=2").all(id).map(row => row.key); };
  /** The record as the notes store it. */
  const record = entity => { const { [entity.kind === 'page' ? 'parent' : '\0']: parent, trash, gone, ...rest } = build(shapeOf(entity.key), treeOf(entity.fields)) || {}; if (entity.kind === 'db' && Array.isArray(rest.templates)) for (const template of rest.templates) template.values ||= {}; return rest; };

  // ---------- what the notes hold ----------
  const trashed = () => { if (!op.trash) { op.trash = { items: new Map(), rows: new Map() }; for (const entry of context.state.trash || []) { const visit = (item, parent, top) => { op.trash.items.set(item.id, { item, parent, top }); (item.children || []).forEach(child => visit(child, item.id, null)); }; visit(entry.item, entry.parentId || null, entry); if (entry.row) op.trash.rows.set(rowKey(entry.parentId, entry.row.id), entry); } } return op.trash; };
  const viewPage = id => { const item = find(id); return item ? { item, parent: parentOf(id)?.id || null, top: null, live: true } : trashed().items.get(id) || null; };
  const properties = id => { let list = op.alive.get(id); if (!list) op.alive.set(id, list = aliveProperties(id)); return list; }, aliveProperties = id => value(load(`db:${id}`), 'properties') ? new Set([...load(`db:${id}`).fields].filter(([path, field]) => field.value !== undefined && /^properties\/[^/]+\/~$/.test(path)).map(([path]) => splitPath(path)[1])) : new Set();
  const cut = (entity, alive) => { const tree = treeOf(entity.fields); for (const special of ['~', 'trash', 'gone', ...(entity.kind === 'page' ? ['parent'] : [])]) tree.children.delete(special); const values = entity.kind === 'row' && tree.children.get('values'); if (values && alive) for (const key of [...values.children.keys()]) if (!alive.has(splitPath(key)[0])) values.children.delete(key); return tree; };
  function sync(entity, next, own, alive) { difference(shapeOf(entity.key), next, cut(entity, alive), '', (path, item) => write(entity, path, item, own)); if (isGone(entity)) revive(entity); }
  function revive(entity) { const own = stamp(); for (const [path, field] of [...entity.fields]) if (path !== 'gone' && field.value !== undefined && !(field.stamp.t === own.t && field.stamp.o === own.o)) write(entity, path, field.value); write(entity, 'gone', { k: value(entity, 'gone').k, back: true }); dropOld(entity); if (entity.place === GONE) entity.place = LIVE; }
  const seedTime = (...times) => { for (const text of times) { const t = typeof text === 'number' ? text : Date.parse(text || ''); if (t > 0) return Math.min(t, Date.now()); } return 1; };
  const own = (entity, ...times) => op.seeding && entity.fresh ? { t: seedTime(...times), o: (stamp(), op.me) } : stamp();
  const deletion = extra => ({ ...extra, k: known() }), bareTrash = item => { if (!item) return item; const { k, ...rest } = item; return rest; };
  function wipe(entity, mark) { const old = entity.fields.get('gone')?.stamp, gone = mark || { value: deletion(), stamp: old ? stampOf(stamp(), seenBy(old)) : stamp() }; op.touched.add(entity.key); entity.fields = new Map([['gone', gone]]); entity.place = GONE; touch(entity); if (entity.kind === 'page') { drop(`doc:${idOf(entity.key)}`); db.prepare('DELETE FROM remote_sync_versions WHERE id=?').run(idOf(entity.key)); db.prepare('DELETE FROM remote_sync_shared WHERE id=?').run(idOf(entity.key)); } }
  const removed = key => { const entity = load(key); if (entity && entity.place !== GONE) { stamp(); wipe(entity); } };

  const capturePage = id => {
    const view = viewPage(id); if (!view) return removed(pageKey(id)); const entity = load(pageKey(id), true), at = own(entity, view.item.updatedAt, view.item.createdAt); const { id: ignored, children: inside, ...rest } = view.item;
    sync(entity, rest, at); if ((value(entity, 'parent') || null) !== view.parent || !entity.fields.has('parent')) write(entity, 'parent', view.parent, at);
    const trash = view.top ? { at: view.top.deletedAt, ...(view.top.template ? { template: view.top.template } : {}), ...(view.top.beforeId ? { before: view.top.beforeId } : {}), ...(view.top.index !== undefined ? { index: view.top.index } : {}) } : undefined;
    if (!same(bareTrash(value(entity, 'trash')), trash)) { stamp(); write(entity, 'trash', trash && deletion(trash)); } place(entity, view.live ? LIVE : TRASH); entity.fresh = false; return undefined;
  };
  const captureOrder = parent => {
    const siblings = parent ? find(parent)?.children || [] : context.state.items; if (!siblings.length) return; flush(); const orders = new Map(db.prepare("SELECT key,ord FROM remote_sync_state WHERE kind='page' AND parent=?").all(parent || '').map(row => [row.key, row.ord]));
    const list = siblings.map(item => orders.get(pageKey(item.id))), next = assignOrder(list, siblings.map(item => item.id)); siblings.forEach((item, index) => { if (next[index] !== list[index]) { const entity = load(pageKey(item.id)); if (entity) write(entity, '~', next[index], op.seeding ? { t: seedTime(item.updatedAt), o: op.me } : undefined); } });
  };
  const captureTrash = () => { op.trash = null; const now = trashed(); for (const [id, view] of now.items) if (view.top || load(pageKey(id))?.place !== TRASH) capturePage(id); flush(); for (const { key, kind } of db.prepare("SELECT key,kind FROM remote_sync_state WHERE place=1 AND kind IN ('page','row')").all()) if (kind === 'page' ? !viewPage(idOf(key)) : !now.rows.has(key) || !viewPage(rowParts(key)[0])) kind === 'page' ? capturePage(idOf(key)) : captureRow(key); for (const key of now.rows.keys()) if (load(key)?.place !== TRASH) captureRow(key); };
  const document = db.prepare('SELECT content,rich FROM documents WHERE id=?');
  const past = id => { const list = new Set(), add = text => { const page = JSON.parse(text); list.add(digest(page.content, page.document || page.html ? JSON.stringify({ document: page.document || null, html: page.html || null }) : null).slice(0, 16)); }; for (const row of db.prepare('SELECT snapshot FROM versions WHERE id=? ORDER BY version_id DESC LIMIT 20').all(id)) add(row.snapshot); for (const row of db.prepare('SELECT snapshot FROM page_checkpoints WHERE page_id=? ORDER BY created DESC LIMIT 20').all(id)) add(row.snapshot); const origin = db.prepare('SELECT applied FROM import_pages WHERE id=?').get(id)?.applied; if (origin) list.add(origin.slice(0, 16)); return [...list]; };
  const captureDoc = id => {
    const key = `doc:${id}`, view = viewPage(id), row = view?.item.kind === 'note' ? document.get(id) : null; if (!row) { drop(key); return; } const entity = load(key, true), hash = digest(row.content, row.rich), before = value(entity, 'doc'); if (before?.h === hash) return;
    // Until somebody else has the page, the list of its earlier versions tells two copies of one profile apart from two different edits.
    const earlier = (entity.fresh && op.seeding ? past(id) : before?.past && !db.prepare('SELECT 1 FROM remote_sync_shared WHERE id=?').get(id) ? [before.h.slice(0, 16), ...before.past].slice(0, 40) : []).filter(item => item !== hash.slice(0, 16));
    // So does it for the page of a repeating template, which two computers may both make while they are apart.
    const made = entity.fresh && !op.seeding && seededId.test(id); write(entity, 'doc', { h: hash, ...(earlier.length || made ? { past: earlier } : {}) }, own(entity, view.item.updatedAt)); entity.fresh = false; noteAssets(row.rich || row.content, false);
  };
  const databaseRecord = id => { const { id: ignored, revision, rows, deletedProperties, ...rest } = storage.database.metadata(id); return rest; };
  const captureDatabase = id => { const view = viewPage(id); if (view?.item.kind !== 'database' || !storage.database.exists(id)) return removed(`db:${id}`); const entity = load(`db:${id}`, true), before = new Set(properties(id)); sync(entity, databaseRecord(id), own(entity, view.item.updatedAt)); entity.place = LIVE; const fresh = entity.fresh; entity.fresh = false; if (!fresh && [...properties(id)].some(property => !before.has(property))) returnValues(id, [...properties(id)].filter(property => !before.has(property))); return undefined; };
  /** A deleted property that comes back also has the values other computers wrote after it was deleted here. */
  const returnValues = (id, back) => { flush(); for (const { key } of db.prepare("SELECT key FROM remote_sync_state WHERE kind='row' AND parent=? AND place<2").all(id)) { const held = build(shapeOf(key), treeOf(load(key).fields))?.values || {}, missing = back.filter(property => held[property] !== undefined); if (!missing.length) continue; const [, rowId] = rowParts(key), entry = storage.database.row(id, rowId), binned = entry ? null : trashed().rows.get(key), row = entry?.row || binned?.row; if (!row) continue; const add = missing.filter(property => row.values[property] === undefined); if (!add.length) continue; row.values = { ...row.values, ...Object.fromEntries(add.map(property => [property, held[property]])) }; if (entry) storage.database.put(id, row, entry.position); else saveTrash(); } };
  const saveTrash = () => db.prepare("UPDATE workspace_meta SET value=? WHERE key='trash'").run(JSON.stringify(context.state.trash));
  function captureRow(key) {
    const [database, id] = rowParts(key), entry = storage.database.row(database, id), binned = entry ? null : trashed().rows.get(key), pageless = entry || binned ? null : db.prepare("SELECT deleted,payload FROM database_deleted WHERE database_id=? AND kind='row' AND id=?").get(database, id), source = entry?.row || binned?.row || (pageless && JSON.parse(pageless.payload)); if (binned && !viewPage(database)) { const entity = load(key); if (entity && entity.place !== GONE) place(entity, WAITING); return undefined; } if (!source || !viewPage(database)) return removed(key);
    const { id: ignored, position, ...rest } = source, alive = properties(database), entity = load(key, true), at = own(entity, rest.editedAt, rest.createdAt, find(rest.pageId)?.updatedAt); sync(entity, { ...rest, pageId: rest.pageId ?? null, values: Object.fromEntries(Object.entries(rest.values || {}).filter(([property]) => alive.has(property))) }, at, alive);
    const trash = pageless ? { at: new Date(pageless.deleted).toISOString() } : undefined; if (!same(bareTrash(value(entity, 'trash')), trash)) { stamp(); write(entity, 'trash', trash && deletion(trash)); } if (!value(entity, '~')) write(entity, '~', 'a0', at); place(entity, entry ? LIVE : TRASH); entity.fresh = false; return undefined;
  }
  const captureRowOrder = (id, few) => {
    flush(); const orderOf = db.prepare('SELECT ord FROM remote_sync_state WHERE key=?');
    if (few.length <= 20 && !op.seeding) {
      // A few moved or added rows only need their neighbours. Rows still to come do not count as neighbours.
      const list = few.map(row => ({ row, position: storage.database.row(id, row)?.position })).filter(entry => entry.position !== undefined).sort((a, b) => a.position - b.position), key = item => item === undefined ? null : orderOf.get(rowKey(id, item))?.ord; let ready = true;
      for (const [index, { row, position }] of list.entries()) {
        const later = JSON.stringify(list.slice(index).map(entry => entry.row)), beside = (sign, order) => db.prepare(`SELECT id FROM database_rows WHERE database_id=? AND position${sign}? AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY position ${order} LIMIT 1`).get(id, position, later)?.id, before = beside('<=', 'DESC'), after = beside('>', 'ASC'), a = key(before), b = key(after), now = key(row);
        if (a === undefined || b === undefined || (a !== null && b !== null && a >= b) || db.prepare('SELECT count(*) AS count FROM database_rows WHERE database_id=? AND position=?').get(id, position).count > 1) { ready = false; break; }
        const entity = load(rowKey(id, row)); if (!(now && (a === null || a < now || (a === now && before < row)) && (b === null || now < b || (now === b && row < after))) && entity) { write(entity, '~', between(a, b)); flush(); }
      }
      if (ready) return;
    }
    const rows = db.prepare("SELECT r.id AS id,s.ord AS ord FROM database_rows r LEFT JOIN remote_sync_state s ON s.key='row:'||r.database_id||'/'||r.id WHERE r.database_id=? ORDER BY r.position,r.id").all(id), next = assignOrder(rows.map(row => row.ord), rows.map(row => row.id)); rows.forEach((row, index) => { if (next[index] === row.ord) return; const entity = load(rowKey(id, row.id)); if (entity) write(entity, '~', next[index], op.seeding ? { ...entity.fields.get('~')?.stamp, seen: undefined } : undefined); });
  };
  const captureComment = id => { const row = db.prepare('SELECT payload FROM comment_threads WHERE id=?').get(id), key = `comment:${id}`; if (!row) return removed(key); const { id: ignored, ...rest } = JSON.parse(row.payload), entity = load(key, true); sync(entity, rest, own(entity, rest.updatedAt, rest.createdAt)); entity.place = LIVE; entity.fresh = false; return noteAssets(row.payload, false); };
  // Reminders and inbox entries have numbers that only count on one computer. The same reminder firing on two computers is one entry.
  const uidOf = (kind, local) => db.prepare('SELECT uid FROM remote_sync_ids WHERE kind=? AND local=?').get(kind, local)?.uid, link = (kind, uid, local) => { db.prepare('DELETE FROM remote_sync_ids WHERE kind=? AND (uid=? OR local=?)').run(kind, uid, local); db.prepare('INSERT INTO remote_sync_ids VALUES(?,?,?)').run(kind, uid, local); };
  const numbered = { reminder: { table: 'reminders', columns: ['page', 'block', 'property', 'at', 'text', 'repeat', 'done'] }, inbox: { table: 'inbox', columns: ['at', 'kind', 'page', 'block', 'title', 'text', 'url', 'read', 'archived', 'snooze'] } };
  const captureNumbered = (kind, local) => {
    const { table, columns } = numbered[kind], row = db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(local), known = uidOf(kind, local); if (!row) { if (known) { removed(`${kind}:${known}`); db.prepare('DELETE FROM remote_sync_ids WHERE kind=? AND uid=?').run(kind, known); } return; } if (kind === 'inbox' && !sharedInbox.has(row.kind)) return;
    let uid = known; if (!uid) { uid = kind === 'inbox' ? sha(row.kind, row.page || '', row.block || '', row.text, new Date(row.at).toISOString().slice(0, 10)) : randomUUID(); const twin = db.prepare('SELECT local FROM remote_sync_ids WHERE kind=? AND uid=?').get(kind, uid); if (twin && twin.local !== local && db.prepare(`SELECT 1 FROM ${table} WHERE id=?`).get(twin.local)) uid = randomUUID(); link(kind, uid, local); }
    const entity = load(`${kind}:${uid}`, true); sync(entity, Object.fromEntries(columns.filter(column => row[column] !== null).map(column => [column, row[column]])), own(entity, kind === 'inbox' ? row.at : undefined)); entity.place = LIVE; entity.fresh = false;
  };
  const shared = (key, item) => key === 'settings' && item ? Object.fromEntries(Object.entries(item).filter(([name]) => !localSettings.has(name))) : item;
  const captureWorkspace = key => { const row = db.prepare('SELECT value FROM notes_workspace WHERE key=?').get(key); if (!row || localWorkspace.has(key)) return; const entity = load(`ws:${key}`, true); sync(entity, { value: shared(key, JSON.parse(row.value)) }, own(entity)); entity.fresh = false; };
  const captureEmoji = name => { const row = db.prepare('SELECT icon,added FROM notes_emoji WHERE name=?').get(name), key = `emoji:${name}`; if (!row) return removed(key); const entity = load(key, true); sync(entity, { ...row }, own(entity, row.added)); entity.place = LIVE; entity.fresh = false; return noteAssets(row.icon, false); };
  const captureReaction = key => { const [page, emoji] = rowParts(key), row = db.prepare('SELECT people FROM page_reactions WHERE page_id=? AND emoji=?').get(page, emoji); if (!row) return removed(key); const entity = load(key, true); sync(entity, { people: JSON.parse(row.people) }, own(entity)); entity.place = LIVE; entity.fresh = false; return undefined; };
  /** Skills, agents and chats are files of the host; host/sync/ai.mjs keeps this table and the files the same. */
  const captureAi = key => { const row = db.prepare('SELECT value FROM remote_sync_ai WHERE key=?').get(idOf(key)); if (!row) return removed(key); const value = JSON.parse(row.value), entity = load(key, true); sync(entity, value, own(entity, value.updatedAt, value.createdAt)); entity.place = LIVE; entity.fresh = false; return undefined; };
  const captureImports = () => { const list = context.state.imports; if (!list) return; const entity = load('imports:', true); sync(entity, list, own(entity)); entity.fresh = false; };

  const mark = db.prepare('INSERT OR IGNORE INTO remote_sync_dirty VALUES(?)');
  /** Looks at every record again: when sync is turned on, and for the check in the tests. */
  function markAll() {
    const visit = (items, parent) => { mark.run(`order:${parent}`); for (const item of items) { mark.run(pageKey(item.id)); if (item.kind === 'note') mark.run(`doc:${item.id}`); if (item.kind === 'database') { mark.run(`db:${item.id}`); mark.run(`rows:${item.id}`); } if (item.children?.length) visit(item.children, item.id); } }; visit(context.state.items, '');
    op.trash = null; for (const [id, { item }] of trashed().items) { mark.run(pageKey(id)); mark.run(`${item.kind === 'database' ? 'db' : 'doc'}:${id}`); if (item.kind === 'database') mark.run(`rows:${id}`); } mark.run('trash:'); mark.run('imports:');
    db.exec(`INSERT OR IGNORE INTO remote_sync_dirty SELECT 'row:'||database_id||'/'||id FROM database_rows; INSERT OR IGNORE INTO remote_sync_dirty SELECT 'row:'||database_id||'/'||id FROM database_deleted WHERE kind='row'; INSERT OR IGNORE INTO remote_sync_dirty SELECT 'comment:'||id FROM comment_threads; INSERT OR IGNORE INTO remote_sync_dirty SELECT '#reminder:'||id FROM reminders; INSERT OR IGNORE INTO remote_sync_dirty SELECT '#inbox:'||id FROM inbox; INSERT OR IGNORE INTO remote_sync_dirty SELECT 'ws:'||key FROM notes_workspace; INSERT OR IGNORE INTO remote_sync_dirty SELECT 'emoji:'||name FROM notes_emoji; INSERT OR IGNORE INTO remote_sync_dirty SELECT 'react:'||page_id||'/'||emoji FROM page_reactions; INSERT OR IGNORE INTO remote_sync_dirty SELECT 'ai:'||key FROM remote_sync_ai;
      INSERT OR IGNORE INTO remote_sync_dirty SELECT key FROM remote_sync_state WHERE place<2 AND kind IN ('page','doc','db','row','comment','emoji','react','ai'); INSERT OR IGNORE INTO remote_sync_dirty SELECT '#'||kind||':'||local FROM remote_sync_ids;`);
  }
  const phases = ['page', 'trash', 'doc', 'db', 'row', 'order', 'rows', 'comment', '#reminder', '#inbox', 'ws', 'imports', 'emoji', 'react', 'ai'];
  /** Turns noted changes into stamped fields. Everything changed in one go gets one stamp. */
  function work() {
    const keys = db.prepare('SELECT key FROM remote_sync_dirty').all().map(row => row.key); if (!keys.length) return 0; const groups = new Map(phases.map(phase => [phase, []])); for (const key of keys) groups.get(kindOf(key))?.push(key);
    for (const phase of phases) for (const key of groups.get(phase)) {
      const id = idOf(key);
      if (phase === 'page') capturePage(id); else if (phase === 'trash') captureTrash(); else if (phase === 'doc') captureDoc(id); else if (phase === 'db') captureDatabase(id); else if (phase === 'row') captureRow(key); else if (phase === 'order') captureOrder(id);
      else if (phase === 'rows') captureRowOrder(id, groups.get('row').filter(row => rowParts(row)[0] === id).map(row => rowParts(row)[1])); else if (phase === 'comment') captureComment(id); else if (phase === '#reminder') captureNumbered('reminder', Number(id)); else if (phase === '#inbox') captureNumbered('inbox', Number(id)); else if (phase === 'ws') captureWorkspace(id); else if (phase === 'emoji') captureEmoji(id); else if (phase === 'react') captureReaction(key); else if (phase === 'ai') captureAi(key); else captureImports();
    }
    db.exec('DELETE FROM remote_sync_dirty'); return keys.length;
  }
  const isOn = () => metaRead.get('on')?.value === '1', pending = db.prepare('SELECT 1 FROM remote_sync_dirty LIMIT 1');
  function capture() {
    if (!isOn() || !pending.get()) return false; begin(); db.exec('SAVEPOINT remote_capture');
    // Saving a page must never fail because of the sync: the change stays noted and is taken up with the next one.
    try { work(); finish(); db.exec('RELEASE remote_capture'); setMeta('fault', ''); } catch (error) { db.exec('ROLLBACK TO remote_capture'); db.exec('RELEASE remote_capture'); setMeta('fault', String(error.stack || error).slice(0, 600)); if (process.env.LOCALFLOW_TEST_SYNC) throw error; } finally { op = null; } return true;
  }

  // ---------- files ----------
  const assetUrl = /localflow-asset:\/\/[a-f0-9]{32}\/[^\s"'<>\\]+/g, wantAsset = db.prepare('INSERT OR IGNORE INTO remote_sync_assets(url) VALUES(?)');
  const trimUrl = url => { while (url.endsWith(')') && url.split('(').length < url.split(')').length) url = url.slice(0, -1); return url; };
  const missing = url => { try { resolveAsset(context.files, url); return false; } catch { return true; } };
  /** Files a received page shows and this computer does not have yet. */
  function noteAssets(text, received = true) { if (!received || !text?.includes('localflow-asset:')) return; for (const [url] of text.matchAll(assetUrl)) { const clean = trimUrl(url); if (missing(clean)) wantAsset.run(clean); } }

  // ---------- merging ----------
  const changedPath = (entity, path) => { op.touched.add(entity.key); if (entity.kind === 'db') op.alive.delete(idOf(entity.key)); if (!op.paths.has(entity.key)) op.paths.set(entity.key, new Set()); op.paths.get(entity.key).add(path); touch(entity); };
  const put = (entity, path, next) => { write(entity, path, next); changedPath(entity, path); };
  const winnerOf = (a, b) => later(a.stamp, b.stamp) >= 0 ? [a, b] : [b, a];
  function conflict(entity, path, loser, extra = {}) {
    const key = `conflict:${sha(entity.key, path, String(loser.stamp.t), loser.stamp.o)}`; if (load(key)) return; const note = load(key, true);
    for (const [name, item] of Object.entries({ key: entity.key, path, at: loser.stamp.t, by: loser.stamp.o, ...(loser.value === undefined ? {} : { value: loser.value }), ...extra })) write(note, name, item); op.touched.add(key);
  }
  function mergeFields(entity, incoming) {
    const gone = value(entity, 'gone');
    for (const [path, next] of incoming) {
      if (path !== 'gone' && gone && (entity.place === GONE || gone.back) && covers(gone.k, next.stamp)) continue; const mine = entity.fields.get(path); op.clock = Math.max(op.clock, next.stamp.t); for (const origin in next.stamp.seen) op.clock = Math.max(op.clock, next.stamp.seen[origin]);
      if (!mine) { entity.fields.set(path, next); changedPath(entity, path); continue; } const order = relation(mine.stamp, next.stamp); if (order === 'newer') continue;
      if (order === 'older') { const differs = !same(mine.value, next.value); entity.fields.set(path, next); if (differs) changedPath(entity, path); else touch(entity); continue; }
      let [winner, loser] = winnerOf(mine, next); if (order === 'same') { if (same(mine.value, next.value)) continue; [winner, loser] = (stable(mine.value) || '') > (stable(next.value) || '') ? [mine, next] : [next, mine]; }
      let result = winner.value; if (path === 'nextUniqueId') result = Math.max(Number(mine.value) || 1, Number(next.value) || 1);
      else if ((path === 'trash' || path === 'gone') && mine.value && next.value) result = { ...winner.value, k: joinSeen(mine.value.k || {}, next.value.k || {}) };
      const differs = !same(mine.value, result); if (order === 'both' && !same(mine.value, next.value) && worthShowing(entity.kind, path) && !(loser.value === undefined || (Array.isArray(loser.value) && !loser.value.length && Array.isArray(winner.value)))) conflict(entity, path, loser);
      entity.fields.set(path, { value: result, stamp: stampOf(winner.stamp, joinSeen(seenBy(mine.stamp), seenBy(next.stamp))) }); if (differs) changedPath(entity, path); else touch(entity);
    }
    const size = entity.fields.size; dropOld(entity); if (entity.fields.size !== size) changedPath(entity, 'gone'); if (entity.place === GONE && !isGone(entity)) place(entity, LIVE);
  }
  const contentOf = (id, hash) => { const held = op?.contents.get(id); if (held && digest(held.content, held.rich) === hash) return held; const row = document.get(id); if (row && digest(row.content, row.rich) === hash) return { content: row.content, rich: row.rich }; const version = db.prepare('SELECT content,rich FROM remote_sync_versions WHERE id=? AND hash=?').get(id, hash); return version ? { ...version } : null; };
  const keepVersion = (id, hash, body) => { if (body) db.prepare('INSERT OR IGNORE INTO remote_sync_versions VALUES(?,?,?,?)').run(id, hash, body.content, body.rich); };
  const pruneVersions = id => db.prepare('DELETE FROM remote_sync_versions WHERE id=? AND NOT EXISTS(SELECT 1 FROM remote_sync_shared s WHERE s.id=remote_sync_versions.id AND (s.hash=remote_sync_versions.hash OR s.staged=remote_sync_versions.hash))').run(id);
  const blank = body => !body.content.trim() && (body.rich || '').length < 300;
  /** The page that lost where both changed the same text stays as a page beside the other one. */
  function conflictCopy(id, loser, body) {
    const page = load(pageKey(id)), copy = `c-${sha(id, loser.value.h)}`; if (blank(body) || load(pageKey(copy))) return;
    // The page itself was deleted for good here, so only its text is known: it stays under its first line.
    if (!page || !value(page, 'kind')) { const entity = load(pageKey(copy), true), time = new Date(loser.stamp.t).toISOString(), line = body.content.split('\n').find(text => text.trim())?.replace(/^[#>*\-\s[\]x]+/, '').trim().slice(0, 200); for (const [path, item] of Object.entries({ kind: 'note', label: `${line || 'Recovered page'} (conflict copy)`, parent: null, '~': 'a0', createdAt: time, updatedAt: time })) put(entity, path, item); put(load(`doc:${copy}`, true), 'doc', { h: loser.value.h }); op.contents.set(copy, body); return; }
    const entity = load(pageKey(copy), true), time = new Date(loser.stamp.t).toISOString(), label = `${String(value(page, 'label') || 'Untitled').slice(0, 280)} (conflict copy)`;
    for (const [path, field] of page.fields) if (field.value !== undefined && !['label', 'trash', 'gone', '~', 'updatedAt', 'createdAt', 'presentation/template', 'presentation/locked'].includes(path)) put(entity, path, field.value); put(entity, 'label', label); put(entity, 'updatedAt', time); put(entity, 'createdAt', time); put(entity, '~', `${value(page, '~') || 'a0'}1`);
    const doc = load(`doc:${copy}`, true); put(doc, 'doc', { h: loser.value.h }); op.contents.set(copy, body); const parent = value(page, 'parent'), from = parent && rowsOfPage(id).find(key => rowParts(key)[0] === parent);
    if (from) { const row = load(rowKey(parent, copy), true), database = load(`db:${parent}`), type = property => value(database, pathOf('properties', property, 'type')); for (const [path, field] of load(from).fields) { const [first, property] = splitPath(path); if (field.value === undefined || ['trash', 'gone', '~'].includes(path) || (first === 'values' && ['relation', 'unique_id'].includes(type(property)))) continue; put(row, path, first === 'values' && type(property) === 'title' ? label : field.value); } put(row, 'pageId', copy); put(row, '~', `${value(load(from), '~') || 'a0'}1`); }
    conflict(page, 'doc', { stamp: loser.stamp }, { copy });
  }
  function mergeDoc(entity, next, body, peer) {
    const id = idOf(entity.key), mine = entity.fields.get('doc'); op.clock = Math.max(op.clock, next.stamp.t); const base = db.prepare('SELECT hash FROM remote_sync_shared WHERE peer=? AND id=?').get(peer, id)?.hash, page = load(pageKey(id)), gone = value(page, 'gone'); if (gone && (page.place === GONE || gone.back) && covers(gone.k, next.stamp)) return;
    const take = (field, content) => { entity.fields.set('doc', field); if (content) op.contents.set(id, content); changedPath(entity, 'doc'); }, exchanged = () => { db.prepare('INSERT INTO remote_sync_shared(peer,id,hash) VALUES(?,?,?) ON CONFLICT(peer,id) DO UPDATE SET hash=excluded.hash').run(peer, id, next.value.h); };
    if (!mine) { take(next, body); exchanged(); return; } const order = relation(mine.stamp, next.stamp), joined = field => ({ value: field.value, stamp: stampOf(field.stamp, joinSeen(seenBy(mine.stamp), seenBy(next.stamp))) }), current = () => contentOf(id, mine.value.h);
    if (order === 'newer') { keepVersion(id, next.value.h, body); exchanged(); return; }
    if (mine.value.h === next.value.h) { entity.fields.set('doc', order === 'older' ? next : joined(winnerOf(mine, next)[0])); touch(entity); exchanged(); return; }
    const mineOld = mine.value.h.slice(0, 16), theirs = next.value.h.slice(0, 16); keepShared(id, mine.value.h, current);
    if (order === 'older') take(next, body); else if (next.value.past?.includes(mineOld) && !mine.value.past?.includes(theirs)) take(joined(next), body); else if (mine.value.past?.includes(theirs) && !next.value.past?.includes(mineOld)) { entity.fields.set('doc', joined(mine)); touch(entity); keepVersion(id, next.value.h, body); }
    else if (!current()) take(next, body);
    else {
      const own = current(), [winner, loser] = winnerOf(mine, next), bodies = new Map([[mine, own], [next, body]]), result = mergeDocuments(base ? contentOf(id, base) : null, bodies.get(winner), bodies.get(loser)), hash = digest(result.content, result.rich); keepVersion(id, next.value.h, body);
      if (result.conflict) conflictCopy(id, loser, bodies.get(loser)); entity.fields.set('doc', joined(winner)); write(entity, 'doc', { h: hash }); op.contents.set(id, { content: result.content, rich: result.rich }); changedPath(entity, 'doc');
    }
    exchanged(); pruneVersions(id);
  }
  const keepShared = (id, hash, body) => { if (db.prepare('SELECT 1 FROM remote_sync_shared WHERE id=? AND (hash=? OR staged=?)').get(id, hash, hash)) keepVersion(id, hash, body()); };

  // ---------- writing the result into the notes ----------
  const rowPayload = key => { const entity = load(key), [database, id] = rowParts(key), alive = properties(database), { ...rest } = record(entity), values = Object.fromEntries(Object.entries(rest.values || {}).filter(([property]) => alive.has(property))); if (rest.pageId === null) delete rest.pageId; return { id, ...rest, values }; };
  /** Where a row belongs: in its database, with its page in the Trash, on the list of deleted rows, or nowhere. */
  function rowPlace(entity) {
    if (isGone(entity) || !value(entity, '~') || value(entity, 'pageId') === undefined) return entity.place === GONE ? GONE : WAITING; const [database] = rowParts(entity.key); const home = load(pageKey(database)); if (!load(`db:${database}`) || load(`db:${database}`).place === GONE || !home || home.place === GONE || !value(home, 'kind')) return WAITING; const page = value(entity, 'pageId') && load(pageKey(value(entity, 'pageId')));
    if (!page) return value(entity, 'trash') ? TRASH : LIVE; if (page.place === GONE || !value(page, 'kind') || (value(page, 'parent') || null) !== database) return WAITING; return value(page, 'trash') ? TRASH : LIVE;
  }
  const keyOrder = (a, b) => a.ord < b.ord ? -1 : a.ord > b.ord ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  function writePages(keys, ids) {
    const { state } = context, all = new Map(), visit = items => items.forEach(item => { all.set(item.id, item); visit(item.children || []); }); visit(state.items); op.trash = null; for (const [id, { item }] of trashed().items) all.set(id, item); const wasIn = id => viewPage(id), simple = [], structural = [];
    for (const key of keys) { const id = idOf(key), entity = load(key); if (!entity) continue; const view = wasIn(id), there = entity.place !== GONE && value(entity, 'kind') && !isGone(entity); if (!there && !view) { if (entity.place !== GONE) place(entity, WAITING); continue; } const paths = op.paths.get(key) || new Set(); if (there && view?.live && !value(entity, 'trash') && view.parent === (value(entity, 'parent') || null) && !paths.has('~')) simple.push([id, entity]); else structural.push([id, entity, there]); }
    const fill = (item, entity) => { const inside = item.children || []; for (const name of Object.keys(item)) delete item[name]; const { ...rest } = record(entity); Object.assign(item, { id: idOf(entity.key), ...rest, children: inside }); return item; };
    for (const [id, entity] of simple) { fill(all.get(id), entity); place(entity, LIVE); ids.add(id); noteAssets(JSON.stringify(all.get(id).presentation || '')); }
    if (!structural.length) { if (simple.length) commit(simple.map(([id]) => id), false, true); return false; }
    // Every page in question leaves its place first and then goes to the new one, sorted among what is there.
    const leaving = new Set(structural.map(([id]) => id)), affected = new Set(), sweep = items => items.forEach(item => { if (item.children?.some(child => leaving.has(child.id))) item.children = item.children.filter(child => !leaving.has(child.id)); sweep(item.children || []); }), oldTrash = new Map((state.trash || []).map(entry => [entry.item.id, entry])); state.items = state.items.filter(item => !leaving.has(item.id)); for (const item of all.values()) if (item.children?.some(child => leaving.has(child.id))) item.children = item.children.filter(child => !leaving.has(child.id)); if (state.trash) state.trash = state.trash.filter(entry => !leaving.has(entry.item.id));
    for (const [id, entity, there] of structural) if (there) { all.set(id, fill(all.get(id) || { id, children: [] }, entity)); noteAssets(JSON.stringify(all.get(id).presentation || '')); }
    for (const [id, entity, there] of structural) {
      ids.add(id); if (!there) { if (entity.place === GONE) erasePage(id); continue; } const parent = value(entity, 'parent') || null, trash = value(entity, 'trash'), item = all.get(id);
      if (trash) { const rows = rowsOfPage(id).filter(key => rowParts(key)[0] === parent && rowPlace(load(key)) === TRASH), old = oldTrash.get(id); (state.trash ||= []).push({ item, ...(parent ? { parentId: parent } : {}), deletedAt: trash.at, ...(trash.template ? { template: trash.template } : {}), ...(trash.before ? { beforeId: trash.before } : {}), ...(trash.index !== undefined ? { index: trash.index } : {}), ...(rows.length ? { row: { ...rowPayload(rows[0]), ...(old?.row?.position !== undefined ? { position: old.row.position } : storage.database.exists(parent) && storage.database.row(parent, rowParts(rows[0])[1]) ? { position: storage.database.row(parent, rowParts(rows[0])[1]).position } : {}) } } : {}) }); }
      else { (parent && all.has(parent) ? (all.get(parent).children ||= []) : state.items).push(item); affected.add(parent && all.has(parent) ? parent : ''); if (parent) ids.add(parent); }
    }
    flush(); for (const parent of affected) { const orders = new Map(db.prepare("SELECT key,ord FROM remote_sync_state WHERE kind='page' AND parent=?").all(parent).map(row => [idOf(row.key), row.ord || ''])), list = parent ? all.get(parent).children : state.items; list.sort((a, b) => keyOrder({ ord: orders.get(a.id) || '', key: a.id }, { ord: orders.get(b.id) || '', key: b.id })); }
    // Whole branches change between the notes and the Trash together with their top page.
    const settle = (item, where) => { const entity = load(pageKey(item.id)); if (entity) place(entity, where); for (const child of item.children || []) settle(child, where); }; const inTrash = new Set(); const walk = item => { inTrash.add(item.id); (item.children || []).forEach(walk); }; for (const entry of state.trash || []) walk(entry.item); for (const [id, , there] of structural) if (there) settle(all.get(id), inTrash.has(id) ? TRASH : LIVE);
    commit([], true); op.trash = null; return true;
  }
  function erasePage(id) { for (const [table, column] of [['documents', 'id'], ['versions', 'id'], ['page_checkpoints', 'page_id'], ['database_rows', 'database_id'], ['databases', 'id'], ['database_sizes', 'database_id'], ['import_pages', 'id'], ['visits', 'page'], ['visit_days', 'page'], ['page_activity', 'page']]) db.prepare(`DELETE FROM ${table} WHERE ${column}=?`).run(id); }
  function writeDocuments(keys, ids) {
    for (const key of keys) {
      const id = idOf(key), entity = load(key), body = entity && op.contents.get(id); if (!body) continue; const old = document.get(id); if (old && old.content === body.content && old.rich === body.rich) continue;
      if (old && find(id)?.kind === 'note' && old.content.trim()) try { storage.remember(methods.read(id)); } catch { /* A page that cannot be read has no version to keep. */ }
      db.prepare('INSERT INTO documents VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content,rich=excluded.rich').run(id, body.content, body.rich); ids.add(id); setApplied(id); noteAssets(body.rich || body.content);
    }
  }
  const setApplied = id => { const list = meta('applied', []); setMeta('applied', [id, ...list.filter(item => item !== id)].slice(0, 200)); };
  function writeDatabases(databases, rows, ids, from) {
    for (const id of databases) {
      const entity = load(`db:${id}`), home = load(pageKey(id)); if (!home || home.place === GONE || !value(home, 'kind')) { flush(); for (const { key } of db.prepare("SELECT key FROM remote_sync_state WHERE kind='row' AND parent=? AND place<2").all(id)) place(load(key), rowPlace(load(key))); continue; } if (!entity || entity.place === GONE || !value(entity, 'properties') || isGone(entity)) continue; const { ...next } = record(entity), exists = storage.database.exists(id), before = exists ? databaseRecord(id) : null, meta = JSON.stringify({ id, ...next }), schema = !before || !same(before, next), alive = new Set(next.properties.map(property => property.id)), was = new Set((before?.properties || []).map(property => property.id)), now = Date.now();
      const deleted = (before?.properties || []).filter(property => !alive.has(property.id)), returned = [...alive].filter(property => !was.has(property)); for (const property of returned) db.prepare("DELETE FROM database_deleted WHERE database_id=? AND kind='property' AND id=?").run(id, property);
      for (const property of deleted) { const kept = {}; for (const row of db.prepare('SELECT id,json_extract(payload,?) AS held FROM database_rows WHERE database_id=? AND held IS NOT NULL').all(`$.values.${JSON.stringify(property.id)}`, id)) kept[row.id] = storage.database.row(id, row.id).row.values[property.id]; db.prepare("INSERT OR REPLACE INTO database_deleted VALUES(?,'property',?,?,?,?)").run(id, property.id, now, JSON.stringify(property), JSON.stringify(kept)); }
      if (!exists) db.prepare('INSERT INTO databases(id,metadata) VALUES(?,?)').run(id, meta); else if (schema) db.prepare('UPDATE databases SET metadata=? WHERE id=?').run(meta, id); flush();
      const wanted = deleted.length || returned.length || !exists ? new Set(db.prepare("SELECT key FROM remote_sync_state WHERE kind='row' AND parent=? AND place!=2").all(id).map(row => row.key)) : new Set(); for (const key of rows.get(id) || []) wanted.add(key);
      const history = [], order = []; let changed = false;
      for (const key of wanted) {
        const row = load(key), rowId = rowParts(key)[1], old = storage.database.row(id, rowId); if (!row) continue; const where = rowPlace(row); place(row, where); if (where === TRASH && trashed().rows.has(key)) { const entry = trashed().rows.get(key), { position } = entry.row, next = { ...rowPayload(key), ...(position === undefined ? {} : { position }) }; if (!same(entry.row, next)) { entry.row = next; saveTrash(); } } const binned = db.prepare("SELECT 1 FROM database_deleted WHERE database_id=? AND kind='row' AND id=?").get(id, rowId);
        if (where !== LIVE) { if (old) { history.push({ id: rowId, before: JSON.stringify(old.row), position: old.position }); db.prepare('DELETE FROM database_rows WHERE database_id=? AND id=?').run(id, rowId); changed = true; } if (where === TRASH && value(row, 'trash')) { const payload = rowPayload(key), title = next.properties.find(property => property.type === 'title').id; db.prepare("INSERT OR REPLACE INTO database_deleted VALUES(?,'row',?,?,?,?)").run(id, rowId, Date.parse(value(row, 'trash').at) || now, JSON.stringify(payload), JSON.stringify(displayValue(payload.values[title]) || 'Untitled')); } else if (binned) db.prepare("DELETE FROM database_deleted WHERE database_id=? AND kind='row' AND id=?").run(id, rowId); continue; }
        if (binned) db.prepare("DELETE FROM database_deleted WHERE database_id=? AND kind='row' AND id=?").run(id, rowId); const payload = rowPayload(key); if (!old || op.paths.get(key)?.has('~')) order.push(rowId); if (old && same(old.row, payload)) continue; history.push(old ? { id: rowId, before: JSON.stringify(old.row), position: old.position } : { id: rowId, before: null }); storage.database.put(id, payload, old?.position ?? 1e9 + order.length); changed = true; noteAssets(JSON.stringify(payload.values));
      }
      if (order.length) { placeRows(id, new Set(order)); changed = true; } if (!schema && !changed) continue;
      db.prepare('UPDATE databases SET revision=revision+1 WHERE id=?').run(id); if (schema) storage.database.ensureSortIndexes({ id, views: next.views, properties: next.properties }); ids.add(id); for (const row of history) ids.add(row.id);
      if (exists && (history.length || schema)) remember(db, id, { now, by: from || 'sync', summary: `Synced${from ? ` from ${from}` : ''}`, metadata: schema ? JSON.stringify({ id, ...before }) : null, rows: history });
    }
  }
  /** Gives rows whose place changed a position between their neighbours; numbers the whole table again when there is no room. */
  function placeRows(id, moved) {
    flush(); const rows = db.prepare("SELECT r.id AS id,r.position AS position,s.ord AS ord FROM database_rows r JOIN remote_sync_state s ON s.key='row:'||r.database_id||'/'||r.id WHERE r.database_id=? ORDER BY s.ord,s.key").all(id), set = db.prepare('UPDATE database_rows SET position=? WHERE database_id=? AND id=?'); let last = null, room = true; const next = [];
    for (let index = 0; index < rows.length; index++) { let position = rows[index].position; if (moved.has(rows[index].id)) { let ahead = index + 1; while (ahead < rows.length && moved.has(rows[ahead].id)) ahead++; const limit = rows[ahead]?.position; position = limit === undefined ? last === null ? 0 : Math.floor(last) + 1 : last === null ? limit - (ahead - index) : last + (limit - last) / (ahead - index + 1); } if (last !== null && !(position > last)) { room = false; break; } next.push(position); last = position; }
    rows.forEach((row, index) => { const position = room ? next[index] : index; if (position !== row.position) set.run(position, id, row.id); });
  }
  function writeOthers(keys, ids) {
    for (const key of keys) {
      const entity = load(key), id = idOf(key), there = entity && entity.place !== GONE && !isGone(entity) && (!essential[entity.kind] || value(entity, essential[entity.kind]) !== undefined);
      if (entity?.kind === 'comment') { if (!there) { const page = db.prepare('SELECT page_id FROM comment_threads WHERE id=?').get(id)?.page_id; if (page) ids.add(page); db.prepare('DELETE FROM comment_threads WHERE id=?').run(id); if (entity.place !== GONE) place(entity, WAITING); continue; } place(entity, LIVE); const thread = { id, ...record(entity) }; thread.comments ||= []; const body = JSON.stringify(thread); db.prepare('INSERT INTO comment_threads VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET page_id=excluded.page_id,created=excluded.created,resolved=excluded.resolved,payload=excluded.payload').run(id, thread.pageId, thread.createdAt || '', thread.resolved ? 1 : 0, body); noteAssets(body); ids.add(thread.pageId); }
      else if (numbered[entity?.kind]) {
        const { table, columns } = numbered[entity.kind], local = db.prepare('SELECT local FROM remote_sync_ids WHERE kind=? AND uid=?').get(entity.kind, id)?.local; ids.add('inbox'); ids.add('workspace'); if (!there) { if (local) { db.prepare(`DELETE FROM ${table} WHERE id=?`).run(local); db.prepare('DELETE FROM remote_sync_ids WHERE kind=? AND uid=?').run(entity.kind, id); } if (entity.place !== GONE) place(entity, WAITING); continue; }
        place(entity, LIVE); const values = record(entity), list = columns.map(column => values[column] ?? ({ text: '', title: '', done: 0, read: 0, archived: 0, at: 0 }[column] ?? null)); if (local && db.prepare(`SELECT 1 FROM ${table} WHERE id=?`).get(local)) db.prepare(`UPDATE ${table} SET ${columns.map(column => `${column}=?`).join(',')} WHERE id=?`).run(...list, local); else link(entity.kind, id, Number(db.prepare(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`).run(...list).lastInsertRowid));
      } else if (entity?.kind === 'ws') {
        if (localWorkspace.has(id)) continue; const old = db.prepare('SELECT value FROM notes_workspace WHERE key=?').get(id), before = old ? JSON.parse(old.value) : undefined; let next = record(entity).value; if (next === undefined) continue; if (id === 'recents' && Array.isArray(next)) next = next.sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? -1 : 1); if (id === 'settings') { next = { ...next }; for (const name of localSettings) if (before?.[name] !== undefined) next[name] = before[name]; }
        db.prepare('INSERT INTO notes_workspace VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(id, JSON.stringify(next)); if (id === 'settings') noteAssets(JSON.stringify(next)); ids.add('workspace');
      } else if (entity?.kind === 'emoji') { ids.add('emoji'); if (!there) { db.prepare('DELETE FROM notes_emoji WHERE name=?').run(id); if (entity.place !== GONE) place(entity, WAITING); continue; } place(entity, LIVE); const { icon, added } = record(entity); db.prepare('INSERT INTO notes_emoji VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET icon=excluded.icon,added=excluded.added').run(id, icon, added || ''); noteAssets(icon); }
      else if (entity?.kind === 'react') { const [page, emoji] = rowParts(key), { people } = record(entity); ids.add(page); if (!there || !Array.isArray(people) || !people.length) { db.prepare('DELETE FROM page_reactions WHERE page_id=? AND emoji=?').run(page, emoji); if (entity.place !== GONE) place(entity, WAITING); continue; } place(entity, LIVE); db.prepare('INSERT INTO page_reactions VALUES(?,?,?) ON CONFLICT(page_id,emoji) DO UPDATE SET people=excluded.people').run(page, emoji, JSON.stringify(people)); }
      else if (entity?.kind === 'ai') { ids.add('ai'); op.ai = [...(op.ai || []), id]; if (!there) { db.prepare('DELETE FROM remote_sync_ai WHERE key=?').run(id); if (entity.place !== GONE) place(entity, WAITING); continue; } place(entity, LIVE); const text = JSON.stringify(record(entity)); db.prepare('INSERT INTO remote_sync_ai VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(id, text); noteAssets(text);
      } else if (key === 'imports:') { context.state.imports = record(entity); db.prepare('INSERT INTO workspace_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('imports', JSON.stringify(context.state.imports)); }
    }
  }
  /** One line in the activity of a page that came from another computer, like the ones written here. A first join is not activity. */
  function noteActivity(pages, from) {
    if (pages.length > 40) return; const now = Date.now(); for (const id of pages) { if (!find(id)) continue; const last = db.prepare('SELECT id,kind,actor,at FROM page_activity WHERE page=? ORDER BY id DESC LIMIT 1').get(id); if (last?.kind === 'edited' && last.actor === from && now - last.at < 1_800_000) db.prepare('UPDATE page_activity SET at=?,count=count+1 WHERE id=?').run(now, last.id); else db.prepare('INSERT INTO page_activity(page,at,since,kind,detail,actor) VALUES(?,?,?,?,?,?)').run(id, now, now, last ? 'edited' : 'created', '{}', from); }
  }
  function materialize(from) {
    const groups = {}, ids = new Set(); for (const key of op.touched) (groups[kindOf(key)] ||= new Set()).add(key); const pages = groups.page || new Set(), databases = new Set([...(groups.db || [])].map(idOf)), rows = new Map(), addRow = key => { const [database] = rowParts(key); if (!rows.has(database)) rows.set(database, new Set()); rows.get(database).add(key); databases.add(database); };
    for (const key of groups.row || []) { addRow(key); const page = value(load(key), 'pageId'); if (page && value(load(pageKey(page)), 'trash') && load(pageKey(page)).place !== GONE) { pages.add(key && pageKey(page)); if (!op.paths.has(pageKey(page))) op.paths.set(pageKey(page), new Set(['~'])); } }
    for (const key of [...pages]) if (load(key).place === GONE || (value(load(key), 'kind') === 'database' && op.paths.get(key)?.has('kind'))) databases.add(idOf(key)); for (const key of [...pages]) if (['parent', 'trash', 'gone', 'kind'].some(path => op.paths.get(key)?.has(path))) for (const row of rowsOfPage(idOf(key))) addRow(row);
    // A page moves to the Trash with its row, so the row is still in the table when the page is written.
    writeDocuments(groups.doc || [], ids); const tree = writePages(pages, ids); writeDatabases(databases, rows, ids, from); writeOthers(op.touched, ids); flush();
    if (op.ai) setMeta('ai-changed', [...new Set([...meta('ai-changed', []), ...op.ai])]);
    if (from) noteActivity([...(groups.doc || [])].map(idOf), from); if (ids.size) emit({ ids: [...ids], tree }); return ids.size;
  }

  const repair = createRepair({ revive, load, value, put, write, wipe, touch, place, children, rowsOfPage, record, rowPlace, conflict, digest, contents: () => op.contents, touched: () => op.touched, paths: () => op.paths, stamp, flush, storage, db, find: id => load(pageKey(id)), changedPath });
  const mute = value => db.prepare("INSERT INTO remote_sync_meta VALUES('on',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(value);
  /** Runs work on the replicated form and brings the notes in line with it. */
  let wrote = false; function change(workOn, from) { mute('0'); try { workOn(); repair(); const count = materialize(from); db.exec('DELETE FROM remote_sync_dirty'); wrote = Boolean(op.issued); finish(); return count; } finally { mute('1'); op = null; } }

  // ---------- other computers ----------
  const peerRead = id => { const row = db.prepare('SELECT data FROM remote_sync_peers WHERE id=?').get(id); return row ? JSON.parse(row.data) : null; }, peerSave = (id, data) => { db.prepare('INSERT INTO remote_sync_peers VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(id, JSON.stringify(data)); return data; };
  const peerList = () => db.prepare('SELECT id,data FROM remote_sync_peers').all().map(row => ({ id: row.id, ...JSON.parse(row.data) }));
  const need = id => { const peer = peerRead(id); if (!peer) throw new Error('Unknown computer. Connect it again.'); return peer; }, must = () => { if (!isOn()) throw new Error('Sync is turned off.'); };
  function commitInbox(id) {
    const peer = need(id); begin(); const before = op.seq, rows = db.prepare('SELECT key,data FROM remote_sync_inbox WHERE peer=?').all(id).map(row => ({ key: row.key, ...JSON.parse(row.data) })), docs = rows.filter(row => kindOf(row.key) === 'doc');
    const count = change(() => {
      if (db.prepare('SELECT 1 FROM remote_sync_dirty LIMIT 1').get()) work(); op.stamp = null; op.trash = null; for (const origin in peer.pending || {}) op.clock = Math.max(op.clock, peer.pending[origin]); // Own writes from here on are later than everything received.
      for (const row of rows) if (kindOf(row.key) !== 'doc') mergeFields(load(row.key, true), unpack(row, originName)); for (const row of docs) if (row.body) mergeDoc(load(row.key, true), unpack(row, originName).get('doc'), row.body, id);
      op.known = joinSeen(known(), peer.pending || {});
    }, peer.name);
    db.prepare('DELETE FROM remote_sync_inbox WHERE peer=?').run(id); const { pending, inbox, ...rest } = peer; peerSave(id, { ...rest, cursor: inbox ?? peer.cursor, syncedAt: Date.now(), received: (peer.received || 0) + rows.length }); return { changed: count, entities: rows.length, wrote, before, seq: meta('seq', 0) };
  }
  const wanting = id => db.prepare("SELECT key,json_extract(data,'$.f.doc.h') AS hash FROM remote_sync_inbox WHERE peer=? AND key>='doc:' AND key<'doc;' AND json_extract(data,'$.body') IS NULL").all(id).map(row => ({ id: idOf(row.key), hash: row.hash }));
  const complete = id => { const peer = need(id), missingDocs = wanting(id); if (missingDocs.length || !peer.pending) return { cursor: peer.inbox ?? peer.cursor ?? 0, need: missingDocs.slice(0, 200), committed: false }; return { cursor: peer.inbox ?? peer.cursor, need: [], committed: true, ...commitInbox(id) }; };

  const api = {
    syncState() {
      const peers = peerList().map(({ known: theirs, pending, ...peer }) => ({ ...peer, waiting: theirs ? db.prepare('SELECT count(*) AS count FROM remote_sync_state WHERE seq>?').get(peer.sent || 0).count : null }));
      return { on: isOn(), id: meta('id'), here: meta('here', true), paused: meta('paused', ''), lan: meta('lan', false), ai: meta('ai', false), epoch: meta('epoch'), seq: meta('seq', 0), known: meta('known', {}), fault: meta('fault', ''), peers, conflicts: db.prepare("SELECT count(*) AS count FROM remote_sync_state WHERE kind='conflict' AND place!=2").get().count, files: db.prepare('SELECT count(*) AS count FROM remote_sync_assets').get().count };
    },
    syncConfigure({ on: next, here, paused, lan, ai } = {}) {
      if (ai !== undefined) setMeta('ai', Boolean(ai));
      if (here !== undefined) setMeta('here', Boolean(here)); if (paused !== undefined) setMeta('paused', paused ? String(paused === true ? 'user' : paused) : ''); if (lan !== undefined) setMeta('lan', Boolean(lan));
      if (next === true && !isOn()) { const first = !meta('id'); if (first) { setMeta('id', randomUUID()); setMeta('epoch', randomUUID()); setMeta('clock', 0); } begin(); op.seeding = first; db.exec('DELETE FROM remote_sync_dirty'); markAll(); work(); finish(); op = null; mute('1'); }
      if (next === false && isOn()) { mute('0'); db.exec('DELETE FROM remote_sync_dirty; DELETE FROM remote_sync_inbox;'); for (const peer of peerList()) { const { id, pending, inbox, ...rest } = peer; peerSave(id, rest); } }
      emit({ ids: ['sync'], tree: false }); return api.syncState();
    },
    /** Both sides say who they are and what they have. A computer that went back to an older copy of its notes takes a new name, so that nothing it writes is mistaken for something known. */
    syncHello({ id, name, host, here = true, known: theirs = {}, epoch, protocol }) {
      must(); capture(); if (protocol !== PROTOCOL) throw new Error(protocol > PROTOCOL ? 'Update LocalFlow on this computer to sync with the other one.' : 'Update LocalFlow on the other computer to sync with this one.'); if (id === meta('id')) return { clone: true };
      const peer = peerRead(id) || {}, mine = theirs[meta('id')]; if (mine && !db.prepare('SELECT 1 FROM remote_sync_issued WHERE t=?').get(mine)) api.syncRotate();
      const next = peerSave(id, { ...peer, name: String(name || 'Computer').slice(0, 150), here: Boolean(here), ...(host ? { host } : {}), known: theirs, seen: Date.now(), acked: Math.max(peer.acked || 0, theirs[meta('id')] || 0), ...(peer.epoch !== epoch ? { epoch, cursor: 0, inbox: undefined, pending: undefined } : {}) }); if (peer.epoch !== epoch) db.prepare('DELETE FROM remote_sync_inbox WHERE peer=?').run(id);
      return { id: meta('id'), here: meta('here', true), known: meta('known', {}), epoch: meta('epoch'), cursor: next.inbox ?? next.cursor ?? 0, seq: meta('seq', 0), protocol: PROTOCOL };
    },
    syncRotate() {
      const old = meta('id'), safe = Math.max(0, ...peerList().map(peer => peer.acked || 0)), id = randomUUID(); begin(); op.known = { ...op.known, [old]: safe }; op.me = id; const own = stamp();
      for (const { key } of db.prepare('SELECT key FROM remote_sync_state').all()) { const entity = load(key); for (const [path, field] of entity.fields) if (field.stamp.o === old && field.stamp.t > safe) { const seen = Object.fromEntries(Object.entries(seenBy(field.stamp)).filter(([origin, t]) => origin !== old || t <= safe)); entity.fields.set(path, { value: field.value, stamp: stampOf(own, seen) }); touch(entity); } flush(); op.entities.delete(key); }
      for (const { id: peer, ...data } of peerList()) peerSave(peer, { ...data, acked: 0 }); setMeta('id', id); finish(); op = null; return id;
    },
    /** The next part of what a computer is missing, as fields it has not seen. */
    syncPull({ peer, known: theirs = {}, after = 0, bytes = 400_000 }) {
      must(); capture(); begin(); try {
        const list = [], indexes = [], index = id => { let at = indexes.indexOf(id); if (at < 0) at = indexes.push(id) - 1; return at; }; let size = 0, next = after, scanned = 0, done = false;
        const scan = db.prepare('SELECT key,seq,place,data FROM remote_sync_state WHERE seq>? ORDER BY seq LIMIT 200'), sharedWith = db.prepare('SELECT hash,staged FROM remote_sync_shared WHERE peer=? AND id=?'), stage = db.prepare('INSERT INTO remote_sync_shared(peer,id,staged) VALUES(?,?,?) ON CONFLICT(peer,id) DO UPDATE SET staged=excluded.staged');
        while (!done && size < bytes && scanned < 20_000) {
          const rows = scan.all(next); if (!rows.length) { done = true; break; }
          for (const row of rows) {
            next = row.seq; scanned++; const fields = new Map([...unpack(JSON.parse(row.data), originName)].filter(([, field]) => !covers(theirs, field.stamp))); if (!fields.size) continue; const entry = { k: row.key, ...pack(fields, index) };
            if (kindOf(row.key) === 'doc') { const id = idOf(row.key), hash = fields.get('doc').value.h, body = contentOf(id, hash); if (!body) continue; // The version sent last is most likely there even when its receipt is still on the way; if not, the other side asks for the whole page.
              const before = sharedWith.get(peer, id), base = [before?.staged, before?.hash].find(item => item && item !== hash && contentOf(id, item)), old = base ? contentOf(id, base) : null; if (old && (old.rich === null) === (body.rich === null)) { const delta = { from: base, content: textDelta(old.content, body.content), rich: body.rich === null ? null : textDelta(old.rich, body.rich) }; entry.c = JSON.stringify(delta).length < (body.content.length + (body.rich?.length || 0)) * .8 ? delta : body; } else entry.c = body; stage.run(peer, id, hash); }
            list.push(entry); size += JSON.stringify(entry).length; if (size >= bytes) break;
          }
        }
        flush(); return { epoch: meta('epoch'), after, next, done, ...(done ? { known: meta('known', {}) } : {}), o: indexes, e: list };
      } finally { op = null; }
    },
    /** Keeps a received part aside. The notes change only when everything has arrived, in one step. */
    syncReceive({ peer: id, batch }) {
      must(); capture(); const peer = need(id); if (!meta('here', true)) throw new Error('This computer does not keep notes from other computers.'); if (batch.epoch !== peer.epoch) { peerSave(id, { ...peer, epoch: batch.epoch, cursor: 0, inbox: undefined, pending: undefined }); db.prepare('DELETE FROM remote_sync_inbox WHERE peer=?').run(id); if (batch.after) return { cursor: 0, need: [], retry: true }; }
      const current = need(id), expected = current.inbox ?? current.cursor ?? 0; if (batch.after !== expected) return { cursor: expected, need: [], retry: true };
      begin(); const store = db.prepare('INSERT OR REPLACE INTO remote_sync_inbox VALUES(?,?,?)');
      for (const { k, c, ...packed } of batch.e) { const fields = unpack(packed, n => batch.o[n]), data = pack(fields, originIndex); if (kindOf(k) === 'doc') { const page = idOf(k), hash = fields.get('doc').value.h; let body = null; if (c && c.from === undefined) body = { content: c.content, rich: c.rich }; else if (c) { const old = contentOf(page, c.from); if (old) try { body = { content: applyDelta(old.content, c.content), rich: c.rich === null ? null : applyDelta(old.rich || '', c.rich) }; } catch { body = null; } } if (body && digest(body.content, body.rich) === hash) data.body = body; } store.run(id, k, JSON.stringify(data)); }
      op = null; peerSave(id, { ...current, inbox: batch.next, ...(batch.done ? { pending: batch.known } : { pending: undefined }) }); return complete(id);
    },
    syncDocs({ ids }) { begin(); try { return { docs: ids.slice(0, 200).map(({ id, hash }) => ({ id, hash, body: contentOf(id, hash) })) }; } finally { op = null; } },
    syncReceiveDocs({ peer, docs }) { must(); capture(); for (const { id, hash, body } of docs) { const key = `doc:${id}`; if (!body) { db.prepare('DELETE FROM remote_sync_inbox WHERE peer=? AND key=?').run(peer, key); continue; } if (digest(body.content, body.rich) !== hash) throw new Error('A page arrived damaged. Sync tries again.'); const row = db.prepare('SELECT data FROM remote_sync_inbox WHERE peer=? AND key=?').get(peer, key); if (row) db.prepare('UPDATE remote_sync_inbox SET data=? WHERE peer=? AND key=?').run(JSON.stringify({ ...JSON.parse(row.data), body }), peer, key); } return complete(peer); },
    /** The other computer has stored everything up to here. */
    syncSent({ peer, upto }) { const data = need(peer); const ids = db.prepare('SELECT id FROM remote_sync_shared WHERE peer=? AND staged IS NOT NULL').all(peer).map(row => row.id); db.prepare('UPDATE remote_sync_shared SET hash=staged,staged=NULL WHERE peer=? AND staged IS NOT NULL').run(peer); ids.forEach(pruneVersions); peerSave(peer, { ...data, sent: Math.max(data.sent || 0, upto || 0), syncedAt: Date.now() }); return true; },
    syncForget({ peer }) { db.prepare('DELETE FROM remote_sync_peers WHERE id=?').run(peer); db.prepare('DELETE FROM remote_sync_inbox WHERE peer=?').run(peer); const ids = db.prepare('SELECT id FROM remote_sync_shared WHERE peer=?').all(peer).map(row => row.id); db.prepare('DELETE FROM remote_sync_shared WHERE peer=?').run(peer); ids.forEach(pruneVersions); return true; },
    syncFiles({ limit = 4, now = Date.now() } = {}) { for (const { url } of db.prepare('SELECT url FROM remote_sync_assets').all()) if (!missing(url)) db.prepare('DELETE FROM remote_sync_assets WHERE url=?').run(url); return db.prepare('SELECT url,tries,error FROM remote_sync_assets WHERE next<=? ORDER BY tries,url LIMIT ?').all(now, limit).map(row => ({ ...row })); },
    syncFileResult({ url, error }) {
      if (error) { db.prepare('UPDATE remote_sync_assets SET tries=tries+1,error=?,next=? WHERE url=?').run(String(error).slice(0, 300), Date.now() + Math.min(3_600_000, 15_000 * 2 ** Math.min(8, db.prepare('SELECT tries FROM remote_sync_assets WHERE url=?').get(url)?.tries || 0)), url); return true; }
      db.prepare('DELETE FROM remote_sync_assets WHERE url=?').run(url); db.prepare('DELETE FROM attachment_text WHERE url=?').run(url); const ids = db.prepare('SELECT id FROM documents WHERE instr(content,?)>0 OR instr(rich,?)>0').all(url, url).map(row => row.id); emit({ ids: [...ids, 'sync'], tree: false }); return true;
    },
    syncConflicts() {
      begin(); try { return db.prepare("SELECT key FROM remote_sync_state WHERE kind='conflict' AND place!=2 ORDER BY seq DESC LIMIT 500").all().flatMap(({ key }) => {
        const note = load(key), target = load(value(note, 'key')), path = value(note, 'path'); if (!target || target.place === GONE) return []; const kind = target.kind, parts = splitPath(path), page = kind === 'page' ? idOf(target.key) : kind === 'row' ? value(target, 'pageId') || rowParts(target.key)[0] : kind === 'db' ? idOf(target.key) : value(target, 'pageId'), copy = value(note, 'copy'); if (copy && !find(copy)) return []; const names = kind === 'row' ? value(load(`db:${rowParts(target.key)[0]}`), pathOf('properties', parts[1], 'name')) : kind === 'db' ? value(target, [...parts.slice(0, 2), 'name'].join('/')) : '';
        const shape = shapeOf(target.key), read = node => { let at = treeOf(target.fields), part = shape; for (const name of path.split('/')) { at = at?.children.get(name); part = part.fields?.[splitPath(name)[0]] || part.rest || part.item || part; } return at ? build(part, at) : undefined; };
        return [{ id: idOf(key), kind: copy ? 'copy' : kind, pageId: page && viewPage(page) ? page : undefined, title: kind === 'ai' ? value(target, 'name') || value(target, 'title') || 'Untitled' : page && viewPage(page)?.item.label || 'Untitled', field: copy ? 'text' : path === 'label' ? 'title' : names || parts.at(-1), at: value(note, 'at'), by: value(note, 'by') === op.me ? 'this computer' : peerRead(value(note, 'by'))?.name || 'another computer', ...(copy ? { copyId: copy } : { value: value(note, 'value'), current: read() }) }];
      }); } finally { op = null; }
    },
    /** use 'other' puts the version that lost in place; 'keep' only takes the entry off the list. */
    syncConflictResolve({ ids, id, use = 'keep' }) {
      must(); capture(); begin(); change(() => { for (const item of ids || [id]) { const note = load(`conflict:${item}`); if (!note || note.place === GONE) continue; const target = load(value(note, 'key')); if (use === 'other' && target && target.place !== GONE && note.fields.has('value')) put(target, value(note, 'path'), value(note, 'value')); wipe(note, undefined); } }); emit({ ids: ['sync'], tree: false }); return api.syncConflicts();
    },
    /** Only one of the connected computers runs repeating templates and scheduled automations. */
    syncLease({ run }) { setMeta('lease', { run: Boolean(run), pid: process.pid }); return true; },
    /** Entries as the files of this computer have them now. Returns those that came out differently, because the other side had changed them too. */
    syncAiPut({ entries }) {
      const read = (table, key) => { const row = db.prepare(`SELECT value FROM ${table} WHERE key=?`).get(key); return row && JSON.parse(row.value); }, store = (table, key, value) => db.prepare(`INSERT INTO ${table} VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(key, JSON.stringify(value)), other = [];
      for (const { key, value } of entries) {
        if (!/^(prompt|agent|chat)\/[\w-]{1,100}$/.test(key)) throw new Error('Invalid AI entry.');
        if (!value) { for (const table of ['remote_sync_ai', 'remote_sync_ai_seen']) db.prepare(`DELETE FROM ${table} WHERE key=?`).run(key); continue; }
        const current = read('remote_sync_ai', key), seen = read('remote_sync_ai_seen', key);
        // Deleted by the other computer and not touched here since.
        if (!current && seen && alike(value, seen)) { other.push({ key, value: null }); continue; }
        const merged = mergeEntry(seen, value, current); if (!current || !alike(merged, current)) store('remote_sync_ai', key, merged); store('remote_sync_ai_seen', key, value); if (!alike(merged, value)) other.push({ key, value: merged });
      }
      return other;
    },
    /** What the files have after an entry of the other computer was written there. */
    syncAiSeen({ entries }) { for (const { key, value } of entries) if (value) db.prepare('INSERT INTO remote_sync_ai_seen VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value)); else db.prepare('DELETE FROM remote_sync_ai_seen WHERE key=?').run(key); return true; },
    syncAiSeenKeys() { return db.prepare('SELECT key FROM remote_sync_ai_seen').all().map(row => row.key); },
    syncAiList() { return db.prepare('SELECT key,value FROM remote_sync_ai ORDER BY key').all().map(row => ({ key: row.key, value: JSON.parse(row.value) })); },
    /** Entries another computer changed since the last time; null means deleted. */
    syncAiTake({ all = false } = {}) { const keys = all ? db.prepare('SELECT key FROM remote_sync_ai').all().map(row => row.key) : meta('ai-changed', []); setMeta('ai-changed', []); return keys.map(key => { const row = db.prepare('SELECT value FROM remote_sync_ai WHERE key=?').get(key); return { key, value: row ? JSON.parse(row.value) : null }; }); },
    syncMark() { must(); begin(); markAll(); op = null; capture(); return true; },
    /** For the tests: everything in which the notes and their replicated form differ. */
    syncVerify() { capture(); const found = []; db.exec('SAVEPOINT verify'); try { begin(); const real = op; markAll(); const before = new Map(); work(); for (const entity of op.changed) before.set(entity.key, 1); const seq = meta('seq', 0); flush(); for (const { key, data } of db.prepare('SELECT key,data FROM remote_sync_state WHERE seq>?').all(seq)) found.push({ key, own: [...unpack(JSON.parse(data), originName)].filter(([, field]) => field.stamp.t === real.issued && field.stamp.o === real.me).map(([path, field]) => [path, field.value]) }); } finally { db.exec('ROLLBACK TO verify'); db.exec('RELEASE verify'); op = null; } return found; },
    syncDump() { begin(); try { const result = {}; for (const { key, place: where } of db.prepare("SELECT key,place FROM remote_sync_state WHERE kind!='conflict' ORDER BY key").all()) { const entity = load(key); result[key] = { place: where, ...Object.fromEntries([...entity.fields].filter(([path, field]) => field.value !== undefined && path !== 'gone').map(([path, field]) => [path, path === 'trash' ? bareTrash(field.value) : path === 'doc' ? field.value.h : field.value]).sort(([a], [b]) => a < b ? -1 : 1)) }; } return result; } finally { op = null; } },
  };

  // ---------- small changes of what the store already does ----------
  // The decision counts for this run of LocalFlow, also in a workspace that was closed in between.
  const waits = () => { if (!isOn()) return false; const lease = meta('lease'); return lease?.pid === process.pid ? !lease.run : process.uptime() < 90; };
  if (context.engine) for (const part of [[context.engine.automations, 'tick'], [context.engine.structure, 'sprintTick']]) { const [owner, name] = part, original = owner[name]; owner[name] = time => waits() ? time + 15_000 : original(time); }
  // An edit made while a change from another computer arrived is merged with it instead of being refused.
  const save = methods.save; methods.save = function (note) {
    if (!isOn() || !find(note?.id) || find(note.id).kind !== 'note' || !meta('applied', []).includes(note.id)) return save.call(methods, note); const current = methods.read(note.id); if (note.revision === current.revision) return save.call(methods, note);
    const row = db.prepare('SELECT snapshot FROM versions WHERE id=? AND revision=?').get(note.id, note.revision) || db.prepare('SELECT snapshot FROM page_checkpoints WHERE page_id=? AND revision=?').get(note.id, note.revision); if (!row) return save.call(methods, note);
    const old = JSON.parse(row.snapshot), rich = page => page.document || page.html ? JSON.stringify({ document: page.document || null, html: page.html || null }) : null, body = page => ({ content: page.content, rich: rich(page) }), result = mergeDocuments(body(old), body(note), body(current)), next = result.rich ? JSON.parse(result.rich) : {};
    if (result.conflict) { const parent = parentOf(note.id); methods.create({ kind: 'note', label: `${current.label.slice(0, 280)} (conflict copy)`, parentId: parent?.id, content: current.content, document: current.document, html: current.html }); }
    emit({ ids: [note.id], tree: false }); const saved = save.call(methods, { ...note, label: note.label === old.label ? current.label : note.label, presentation: same(note.presentation, old.presentation) ? current.presentation : note.presentation, content: result.content, document: next.document || undefined, html: next.html || undefined, revision: current.revision });
    // The editor still shows its own text: it gets that text with a revision of its own and loads the merged page with the change event.
    if (saved.content === note.content && rich(saved) === rich(note)) return saved; const shown = { ...saved, label: note.label, content: note.content, document: note.document || null, html: note.html || null, presentation: note.presentation, revision: `draft-${sha(note.id, note.revision, saved.revision, note.content)}` }; storage.remember(shown); return shown;
  };
  // Everything replaced or deleted at once goes to the other computers only when the owner says so.
  for (const [name, reason] of [['backupRestore', 'restored'], ['notesReset', 'reset']]) if (methods[name]) { const replace = methods[name]; methods[name] = function (value) { const result = replace.call(methods, value); if (isOn()) { begin(); op.trash = null; markAll(); op = null; setMeta('paused', reason); } return result; }; }
  context.capture = capture;
  return { methods: api, reads: ['syncState', 'syncDocs', 'syncAiList', 'syncAiSeenKeys'] };
}
