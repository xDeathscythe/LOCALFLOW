import { validateDatabase, cleanDatabase, renameOption, renamePropertiesInFormulas } from './database-schema.mjs';
import { computedTypes } from './database-values.mjs';

const metadataKeys = ['description', 'locked', 'linked', 'templates', 'defaultTemplate', 'automations', 'layout', 'subitems', 'dependencies', 'sprints'];
const historyLimit = { entries: 2000, bytes: 30_000_000 };
const freeName = (properties, name) => { const names = new Set(properties.map(property => property.name)); let next = name, n = 2; while (names.has(next)) next = `${name} ${n++}`; return next; };

/** Adds the state before a change to the history of a database; database-history.mjs reads it backwards. */
export function remember(db, id, { now, by, summary, metadata, rows }) {
  const body = JSON.stringify(rows), bytes = body.length + (metadata?.length || 0);
  // A step that is too big to keep breaks the chain, so older steps go as well.
  if (bytes > historyLimit.bytes) { db.prepare('DELETE FROM database_versions WHERE database_id=?').run(id); return; }
  const { lastInsertRowid } = db.prepare('INSERT INTO database_versions(database_id,created,by,summary,metadata,rows,row_count,bytes) VALUES(?,?,?,?,?,?,?,?)').run(id, now, by || 'me', summary, metadata || null, body, rows.length, bytes);
  const used = db.prepare('SELECT count(*) AS count,sum(bytes) AS bytes FROM database_versions WHERE database_id=?').get(id);
  if (used.count <= historyLimit.entries && used.bytes <= historyLimit.bytes) return;
  let total = 0, count = 0; for (const entry of db.prepare('SELECT version,bytes FROM database_versions WHERE database_id=? ORDER BY version DESC').all(id)) { total += entry.bytes; if (++count > historyLimit.entries * 0.9 || total > historyLimit.bytes * 0.9) { db.prepare('DELETE FROM database_versions WHERE database_id=? AND version<=?').run(id, Math.min(entry.version, Number(lastInsertRowid) - 1)); break; } }
}
const summarize = ({ inserted, updated, removed, properties, views }) => [inserted && `${inserted} ${inserted === 1 ? 'row' : 'rows'} added`, updated && `${updated} ${updated === 1 ? 'row' : 'rows'} edited`, removed && `${removed} ${removed === 1 ? 'row' : 'rows'} removed`, properties && 'Properties changed', views && 'Views changed'].filter(Boolean).join(', ') || 'Settings changed';

// A cell edit touches its row, revision and size ledger; schema edits touch their actual scope.
// env: now, by, quiet (no edit stamp), history (false: not kept). Returns the revision and what changed, for relations and automations.
export function patchDatabase(storage, patch, page, rename, env = {}) {
  const db = storage.db, current = storage.database.metadata(patch.id), now = env.now ?? Date.now(), stamp = new Date(now).toISOString(), by = env.by || 'me';
  if (patch.revision !== current.revision) throw new Error('This database changed elsewhere. Reload before saving.');
  const { revision, rows: ignored, deletedProperties: old, ...metadata } = current;
  let next = { ...metadata, ...(patch.properties ? { properties: patch.properties } : {}), ...(patch.views ? { views: patch.views } : {}) };
  if (patch.metadata) { const extra = Object.keys(patch.metadata).find(key => !metadataKeys.includes(key) && !(env.internal && ['source', 'nextUniqueId'].includes(key))); if (extra) throw new Error('Invalid database setting.'); for (const [key, value] of Object.entries(patch.metadata)) if (value === undefined || value === null) delete next[key]; else next[key] = value; }
  let restored; if (patch.restoreProperty) {
    restored = db.prepare("SELECT payload,data FROM database_deleted WHERE database_id=? AND kind='property' AND id=?").get(patch.id, patch.restoreProperty); if (!restored) throw new Error('This property cannot be restored.');
    const property = JSON.parse(restored.payload); if (next.properties.some(item => item.id === property.id)) throw new Error('This property is still there.');
    next.properties = [...next.properties, { ...property, name: freeName(next.properties, property.name) }]; restored = JSON.parse(restored.data); db.prepare("DELETE FROM database_deleted WHERE database_id=? AND kind='property' AND id=?").run(patch.id, patch.restoreProperty);
  }
  if (patch.purgeProperty) db.prepare("DELETE FROM database_deleted WHERE database_id=? AND kind='property' AND id=?").run(patch.id, patch.purgeProperty);
  if (!Array.isArray(next.properties) || !Array.isArray(next.views)) throw new Error('Invalid database.');
  const propertyIds = new Set(next.properties.map(property => property.id)), deleted = current.properties.filter(property => !propertyIds.has(property.id));
  if (deleted.length) { const known = new Set(current.properties.map(property => property.id)); next = cleanDatabase(next, id => propertyIds.has(id) || !known.has(id)); }
  // Formulas follow a renamed property, unless another property took over the old name.
  const names = new Map(), used = new Set(next.properties.map(property => property.name)); for (const property of current.properties) { const renamed = next.properties.find(item => item.id === property.id); if (renamed && renamed.name !== property.name && !used.has(property.name)) names.set(property.name, renamed.name); }
  if (names.size) next.properties = renamePropertiesInFormulas(next.properties, names);
  let option = patch.renameOption; if (option) {
    const property = next.properties.find(item => item.id === option.property), name = String(option.to ?? '').trim(); if (!property?.options?.some(item => item.name === option.from)) throw new Error('Option not found.'); if (!name || name.length > 200) throw new Error('Enter a name for the option.');
    option = { ...option, to: name }; const merge = option.from !== name && property.options.some(item => item.name === name);
    next.properties = next.properties.map(item => item !== property ? item : { ...item, options: merge ? item.options.filter(value => value.name !== option.from) : item.options.map(value => value.name === option.from ? { ...value, name } : value) }); next = renameOption(next, property.id, option.from, name);
  }
  const sources = new Map(), source = id => { if (!sources.has(id)) sources.set(id, storage.database.exists(id) ? storage.database.metadata(id).properties : undefined); return sources.get(id); };
  const inserted = patch.insertRows || [], computed = new Set(next.properties.filter(property => computedTypes.includes(property.type)).map(property => property.id)), uid = next.properties.find(property => property.type === 'unique_id');
  validateDatabase({ ...next, rows: inserted }, source);
  for (const row of inserted) if (storage.database.row(patch.id, row.id)) throw new Error('Duplicate row ID.');
  const updates = new Map(), removed = new Set(patch.deleteRows || []);
  if (!Array.isArray(patch.rows || []) || !Array.isArray(patch.deleteRows || []) || (patch.rows || []).length > 50000 || removed.size > 50000) throw new Error('Invalid row patch.');
  for (const row of patch.rows || []) { if (!row || typeof row.id !== 'string' || updates.has(row.id) || !row.values || typeof row.values !== 'object' || Array.isArray(row.values)) throw new Error('Invalid row patch.'); updates.set(row.id, env.internal ? row.values : Object.fromEntries(Object.entries(row.values).filter(([id]) => !computed.has(id)))); }
  for (const id of [...updates.keys(), ...removed]) if (!storage.database.row(patch.id, id)) throw new Error('Database row not found.');
  if (patch.copyProperty && (!current.properties.some(property => property.id === patch.copyProperty.from) || !propertyIds.has(patch.copyProperty.to))) throw new Error('Invalid copied property.');
  const sizes = storage.database.sizes(patch.id, current.revision), changedPages = [], changes = [], before = [];
  let last = db.prepare('SELECT max(position) AS position FROM database_rows WHERE database_id=?').get(patch.id).position ?? -1;
  // Numbers of the ID property are never used twice, also after rows were deleted.
  const highest = id => db.prepare('SELECT max(CAST(json_extract(payload,?) AS INTEGER)) AS top FROM database_rows WHERE database_id=?').get(`$.values.${JSON.stringify(id)}`, patch.id).top || 0;
  const taken = number => Boolean(db.prepare('SELECT 1 FROM database_rows WHERE database_id=? AND json_extract(payload,?)=? LIMIT 1').get(patch.id, `$.values.${JSON.stringify(uid.id)}`, number));
  const newUid = uid && !current.properties.some(property => property.id === uid.id && property.type === 'unique_id');
  if (uid) next.nextUniqueId = Math.max(Number(next.nextUniqueId) || 1, newUid || !next.nextUniqueId ? highest(uid.id) + 1 : 1);
  // A restored row goes before the one that took its place.
  const free = position => { if (!db.prepare('SELECT 1 FROM database_rows WHERE database_id=? AND position=? LIMIT 1').get(patch.id, position)) return position; const before = db.prepare('SELECT max(position) AS position FROM database_rows WHERE database_id=? AND position<?').get(patch.id, position).position; return before === null ? position - 1 : (before + position) / 2; };
  for (const row of inserted) {
    const fresh = !row.createdAt, values = { ...row.values };
    if (fresh) for (const id of computed) if (id !== uid?.id) delete values[id];
    if (uid) { const number = values[uid.id]; if (!Number.isInteger(number) || number < 1 || number >= next.nextUniqueId || taken(number)) values[uid.id] = next.nextUniqueId++; }
    const { position, ...entry } = row, stored = { ...entry, values, createdAt: row.createdAt || stamp, createdBy: row.createdBy || by, editedAt: row.editedAt || stamp, editedBy: row.editedBy || by };
    const place = Number.isFinite(position) ? free(position) : ++last; if (place > last) last = place;
    sizes.units += storage.database.put(patch.id, stored, place); sizes.count++; before.push({ id: row.id, before: null }); changes.push({ rowId: row.id, inserted: true, before: null, after: stored, changed: Object.keys(values) });
  }
  const title = next.properties.find(property => property.type === 'title'), columns = deleted.map(property => ({ property, values: {} })), swap = value => Array.isArray(value) ? [...new Set(value.map(item => item === option.from ? option.to : item))] : value === option.from ? option.to : value;
  const apply = entry => {
    const oldRow = JSON.parse(entry.payload), edits = updates.get(oldRow.id), values = { ...oldRow.values, ...edits };
    if (patch.copyProperty) values[patch.copyProperty.to] = oldRow.values[patch.copyProperty.from];
    for (const { property, values: kept } of columns) { if (values[property.id] !== undefined && values[property.id] !== null) kept[oldRow.id] = values[property.id]; delete values[property.id]; }
    if (restored && oldRow.id in restored) values[patch.restoreProperty] = restored[oldRow.id]; if (option && option.property in values) values[option.property] = swap(values[option.property]);
    if (newUid && !values[uid.id]) values[uid.id] = next.nextUniqueId++;
    const changed = edits ? Object.keys(edits).filter(id => JSON.stringify(oldRow.values[id] ?? null) !== JSON.stringify(values[id] ?? null)) : [];
    const row = { ...oldRow, values, ...(changed.length && !env.quiet ? { editedAt: stamp, editedBy: by } : {}) }, body = JSON.stringify(row); if (body === entry.payload) return;
    const linked = page(row.pageId), name = String(plainTitle(values[title.id]) || 'Untitled');
    if (linked && linked.label !== name) { rename(linked, name); changedPages.push(linked.id); }
    sizes.units += body.length - entry.payload.length; storage.database.put(patch.id, row, entry.position); before.push({ id: row.id, before: entry.payload, position: entry.position }); if (changed.length) changes.push({ rowId: row.id, before: oldRow, after: row, changed });
  };
  const everyRow = deleted.length || patch.copyProperty || restored || option || newUid || current.properties.find(property => property.type === 'title').id !== title.id;
  if (everyRow) { for (const entry of db.prepare('SELECT id,payload,position FROM database_rows WHERE database_id=? ORDER BY position').all(patch.id)) if (!removed.has(entry.id)) apply(entry); }
  else for (const id of updates.keys()) if (!removed.has(id)) { const entry = storage.database.row(patch.id, id); apply({ payload: JSON.stringify(entry.row), position: entry.position }); }
  for (const id of removed) { const entry = storage.database.row(patch.id, id); sizes.units -= entry.units; sizes.count--; before.push({ id, before: JSON.stringify(entry.row), position: entry.position }); changes.push({ rowId: id, removed: true, before: entry.row, after: null, changed: [] }); db.prepare('DELETE FROM database_rows WHERE database_id=? AND id=?').run(patch.id, id); }
  for (const { property, values } of columns) db.prepare("INSERT OR REPLACE INTO database_deleted VALUES(?,'property',?,?,?,?)").run(patch.id, property.id, now, JSON.stringify(property), JSON.stringify(values));
  if (patch.reorder) {
    const { id, beforeId, afterId } = patch.reorder, moved = storage.database.row(patch.id, id), anchor = storage.database.row(patch.id, beforeId || afterId);
    if (!moved || !anchor || id === (beforeId || afterId)) throw new Error('Invalid row order.');
    const beside = position => beforeId ? db.prepare('SELECT position FROM database_rows WHERE database_id=? AND id!=? AND position<? ORDER BY position DESC LIMIT 1').get(patch.id, id, position)?.position : db.prepare('SELECT position FROM database_rows WHERE database_id=? AND id!=? AND position>? ORDER BY position LIMIT 1').get(patch.id, id, position)?.position;
    const near = beside(anchor.position); let position = near === undefined ? anchor.position + (beforeId ? -1 : 1) : (near + anchor.position) / 2;
    if (position === near || position === anchor.position) {
      db.prepare('WITH ranks AS (SELECT id,row_number() OVER (ORDER BY position)-1 AS rank FROM database_rows WHERE database_id=?) UPDATE database_rows SET position=(SELECT rank FROM ranks WHERE ranks.id=database_rows.id) WHERE database_id=?').run(patch.id, patch.id);
      position = storage.database.row(patch.id, beforeId || afterId).position + (beforeId ? -0.5 : 0.5);
    }
    db.prepare('UPDATE database_rows SET position=? WHERE database_id=? AND id=?').run(position, patch.id, id); before.push({ id, move: moved.position });
  }
  const body = JSON.stringify(next);
  if (sizes.count > 50000 || body.length + sizes.units + Math.max(0, sizes.count - 1) > 50_000_000) throw new Error('Database is too large.');
  const result = db.prepare('UPDATE databases SET metadata=?,revision=revision+1 WHERE id=? AND revision=?').run(body, patch.id, Number(current.revision));
  if (!result.changes) throw new Error('This database changed elsewhere. Reload before saving.');
  const updated = String(Number(current.revision) + 1); storage.database.rememberSizes(patch.id, updated, sizes.units, sizes.count);
  if (patch.views || patch.properties) storage.database.ensureSortIndexes(next);
  const previous = JSON.stringify(metadata), schema = body !== previous;
  if (env.history !== false && (schema || before.length)) remember(db, patch.id, { now, by, metadata: schema ? previous : null, rows: before, summary: summarize({ inserted: inserted.length, removed: removed.size, updated: before.length - inserted.length - removed.size, properties: JSON.stringify(next.properties) !== JSON.stringify(metadata.properties), views: JSON.stringify(next.views) !== JSON.stringify(metadata.views) }) });
  return { revision: updated, changedPages, changes, renamed: names, deleted, option };
}
const plainTitle = value => value && typeof value === 'object' && Array.isArray(value.rich) ? value.rich.map(part => part.text).join('') : value;
/** Metadata of deleted properties, newest first. */
export const deletedProperties = (db, id) => db.prepare("SELECT payload,deleted FROM database_deleted WHERE database_id=? AND kind='property' ORDER BY deleted DESC").all(id).map(entry => ({ property: JSON.parse(entry.payload), deletedAt: new Date(entry.deleted).toISOString() }));
