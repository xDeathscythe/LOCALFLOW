// Versions of a database. Every change keeps what was there before; older states are found by going backwards from today.
import { remember } from './database-patch.mjs';
const session = 120_000;

export function createDatabaseHistory(context, writer, rows) {
  const { storage, find, commit } = context, { db } = storage;
  /** Changes within two minutes make one version. */
  function list({ id, limit = 100 }) {
    writer.metadata(id); const result = [];
    for (const entry of db.prepare('SELECT version,created,by,summary,row_count,metadata IS NOT NULL AS schema FROM database_versions WHERE database_id=? ORDER BY version DESC').all(id)) {
      const last = result.at(-1), properties = /Properties changed/.test(entry.summary), views = /Views changed/.test(entry.summary);
      if (last && last.first - entry.created < session && last.by === entry.by) { last.first = entry.created; last.rows += entry.row_count; last.properties ||= properties; last.views ||= views; if (last.summary !== entry.summary) last.parts.add(entry.summary); continue; }
      if (result.length >= Math.min(1000, limit)) break; result.push({ version: entry.version, createdAt: new Date(entry.created).toISOString(), first: entry.created, by: entry.by, summary: entry.summary, parts: new Set([entry.summary]), rows: entry.row_count, properties, views });
    }
    return result.map(({ first, parts, ...entry }) => ({ ...entry, summary: parts.size > 1 ? [entry.properties && 'Properties changed', entry.views && 'Views changed', entry.rows && `${entry.rows} ${entry.rows === 1 ? 'row change' : 'row changes'}`].filter(Boolean).join(', ') || entry.summary : entry.summary }));
  }
  /** Settings and the changed rows as they were right after a version. */
  function stateAt(id, version) {
    if (!db.prepare('SELECT 1 FROM database_versions WHERE database_id=? AND version=?').get(id, version)) throw new Error('This version is not kept any more.');
    let metadata = null; const changed = new Map();
    for (const entry of db.prepare('SELECT metadata,rows FROM database_versions WHERE database_id=? AND version>? ORDER BY version DESC').all(id, version)) {
      if (entry.metadata) metadata = JSON.parse(entry.metadata);
      for (const row of JSON.parse(entry.rows).reverse()) { const known = changed.get(row.id) || {}; changed.set(row.id, row.move !== undefined ? { ...known, position: row.move } : { payload: row.before === null ? null : JSON.parse(row.before), position: row.position ?? known.position }); }
    }
    return { metadata, changed };
  }
  function read({ id, version }) {
    const current = writer.metadata(id), { metadata, changed } = stateAt(id, version), list = [];
    for (const entry of db.prepare('SELECT id,payload,position FROM database_rows WHERE database_id=? ORDER BY position').iterate(id)) { const old = changed.get(entry.id); if (old?.payload === null) continue; list.push({ row: old?.payload || JSON.parse(entry.payload), position: old?.position ?? entry.position }); changed.delete(entry.id); }
    for (const old of changed.values()) if (old.payload) list.push({ row: old.payload, position: old.position ?? Infinity });
    return { ...current, ...(metadata || {}), id, revision: current.revision, rows: list.sort((a, b) => a.position - b.position).slice(0, 200).map(entry => entry.row) };
  }
  function restore({ id, version, revision }) {
    const current = writer.metadata(id); if (revision !== current.revision) throw new Error('This database changed elsewhere. Reload before saving.'); if (current.locked) throw new Error('Unlock this database before changing its properties or views.');
    const { metadata, changed } = stateAt(id, version), quiet = { automations: false }, has = rowId => storage.database.row(id, rowId), title = value => String(value || 'Untitled');
    const extra = [...changed].filter(([rowId, old]) => old.payload === null && has(rowId)).map(([rowId]) => rowId); if (extra.length) rows.remove(id, undefined, extra, quiet);
    const missing = [...changed].filter(([rowId, old]) => old.payload && !has(rowId)), archived = new Set(rows.archived(id).map(entry => entry.id)), back = missing.filter(([rowId]) => archived.has(rowId)).map(([rowId]) => rowId); if (back.length) rows.restore(id, back, quiet);
    const target = metadata ? { properties: metadata.properties, views: metadata.views, metadata: Object.fromEntries(['description', 'templates', 'defaultTemplate', 'automations', 'layout', 'subitems', 'dependencies', 'sprints'].map(key => [key, metadata[key] ?? null])) } : {};
    if (target.metadata?.templates) { target.metadata.templates = target.metadata.templates.filter(template => find(template.pageId)); if (!target.metadata.templates.some(template => template.id === target.metadata.defaultTemplate)) target.metadata.defaultTemplate = null; target.views = target.views.map(view => view.defaultTemplate && !target.metadata.templates.some(template => template.id === view.defaultTemplate) ? { ...view, defaultTemplate: undefined } : view); }
    const titleId = (metadata || current).properties.find(property => property.type === 'title').id, created = missing.filter(([rowId]) => !archived.has(rowId)).map(([, old]) => old.payload);
    // Pages that were deleted for good come back empty, with their values.
    if (created.length) { const parent = find(id); for (const row of created) if (row.pageId && !find(row.pageId)) { storage.write(row.pageId, ''); storage.writeRich(row.pageId, { document: null, html: null }); (parent.children ||= []).push({ id: row.pageId, kind: 'note', label: title(row.values[titleId]).slice(0, 300), children: [], updatedAt: new Date().toISOString() }); } commit(); }
    const updates = [...changed].filter(([rowId, old]) => old.payload && has(rowId)).map(([rowId, old]) => { const now = has(rowId).row.values, values = { ...old.payload.values }; for (const key of Object.keys(now)) if (!(key in values)) values[key] = undefined; return { id: rowId, values }; });
    writer.write({ id, revision: writer.revision(id), ...target, rows: updates, ...(created.length ? { insertRows: created } : {}) }, { internal: true, automations: false });
    const moves = [...changed].filter(([rowId, old]) => old.position !== undefined && has(rowId) && has(rowId).position !== old.position).map(([rowId, old]) => ({ id: rowId, position: old.position, move: has(rowId).position }));
    if (moves.length) { for (const row of moves) db.prepare('UPDATE database_rows SET position=? WHERE database_id=? AND id=?').run(row.position, id, row.id); remember(db, id, { now: Date.now(), summary: 'Rows moved', rows: moves.map(row => ({ id: row.id, move: row.move })) }); }
    return { revision: writer.revision(id) };
  }
  return { list, read, restore };
}
