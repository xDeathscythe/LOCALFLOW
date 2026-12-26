// Synced databases and pull requests that move tasks, inside the notes worker (one transaction per call).
// The host (connect-host.cjs) reads the source; here its rows are written with the importer of the database engine:
// update by key, new rows added, rows gone at the source archived, back again when they return. Own properties stay.
import { randomUUID } from 'node:crypto';
import { formatValue } from '../database-values.mjs';

const choices = ['select', 'multi_select', 'status'];
const keyText = (property, value) => formatValue(property, value).trim().toLocaleLowerCase();

export const createConnectSync = context => {
  const { engine, find } = context, { structure, transfer, writer } = engine;
  const property = (column, id) => ({ id: column.type === 'title' ? 'title' : id || randomUUID(), name: column.name, type: column.type, ...(choices.includes(column.type) ? { options: [] } : {}) });
  /** columns: [{key,name,type}] with one type 'title'; items: [{[key]: text}]; key: the column of the identity. */
  function apply({ databaseId, parentId, label, description, columns, items, key, mapping = {}, clearFields = [], awaiting = [] }) {
    if (!Array.isArray(columns) || !columns.length || !Array.isArray(items)) throw new Error('Nothing to write.');
    if (items.length > 20000) throw new Error('A synced database holds at most 20000 rows.');
    let database = databaseId && find(databaseId)?.kind === 'database' ? writer.metadata(databaseId) : null, created = false;
    if (!database) {
      const properties = columns.map(column => property(column)); mapping = Object.fromEntries(columns.map((column, index) => [column.key, properties[index].id]));
      const item = structure.newDatabase(parentId || undefined, label || 'Synced database', { properties, views: [{ id: randomUUID(), name: 'Table', type: 'table', sorts: [], colors: [] }], rows: [], ...(description ? { description } : {}) });
      database = writer.metadata(item.id); created = true;
    } else {
      // A property of the source deleted in LocalFlow comes back; renamed ones keep their new name.
      const missing = columns.filter(column => !database.properties.some(item => item.id === mapping[column.key]));
      if (missing.length) {
        const added = missing.map(column => column.type === 'title' ? database.properties.find(item => item.type === 'title') : property({ ...column, type: column.type === 'title' ? 'text' : column.type }));
        missing.forEach((column, index) => { mapping[column.key] = added[index].id; });
        const fresh = added.filter(item => !database.properties.some(own => own.id === item.id));
        if (fresh.length) { structure.read(database.id); structure.save(database.id, { properties: [...database.properties, ...fresh] }); database = writer.metadata(database.id); }
      }
    }
    const id = database.id, keyProperty = database.properties.find(item => item.id === mapping[key]);
    const headers = columns.map(column => column.name), lines = items.map(entry => columns.map(column => { const text = entry[column.key] == null ? '' : String(entry[column.key]); return /^'?[=+@\t\r-]/.test(text) ? `'${text}` : text; }));
    const result = transfer.importTable({ id, revision: database.revision, headers, lines, key: keyProperty?.id, mapping: Object.fromEntries(columns.map((column, index) => [index, mapping[column.key]])) });
    // Rows whose key is gone at the source leave the views; returning ones come back.
    const present = new Set(items.map(entry => String(entry[key] ?? '').trim().toLocaleLowerCase()).filter(Boolean)), gone = [], back = [], keyedRows = [];
    // The table importer ignores empty CSV cells. A cleared remote field must not be sent back as a local edit.
    const remote = new Map(items.map(item => [String(item[key]), item])), clears = [];
    for (const value of awaiting) present.add(value.toLocaleLowerCase());
    if (keyProperty) for (const row of structure.everyRow(id)) {
      const value = keyText(keyProperty, row.values[keyProperty.id]); if (!value) continue; keyedRows.push(row.id); const archived = Boolean(row.pageId && find(row.pageId)?.presentation?.archived);
      const source = remote.get(textOf(keyProperty, row.values[keyProperty.id]));
      if (source && clearFields.length) {
        const values = {};
        for (const field of clearFields) {
          const id = mapping[field], old = row.values[id];
          if (!id || field === 'title' || source[field] || !old || (Array.isArray(old) && !old.length)) continue;
          values[id] = Array.isArray(old) ? [] : null;
        }
        if (Object.keys(values).length) clears.push({ id: row.id, values });
      }
      if (!present.has(value) && !archived) gone.push(row.id); else if (present.has(value) && archived) back.push(row.id);
    }
    if (clears.length) writer.write({ id, revision: writer.metadata(id).revision, rows: clears });
    if (gone.length) context.methods.databaseArchive({ id, rowIds: gone, archived: true });
    if (back.length) context.methods.databaseArchive({ id, rowIds: back, archived: false });
    return { id, created, mapping, keyedRows, added: result.added, updated: result.updated, archived: gone.length, restored: back.length };
  }
  /** Pull requests that name a task ID (TASK-12) in their title or branch move the status of that task. */
  function taskStatus({ databaseId, idProperty, statusProperty, linkProperty, updates }) {
    const database = writer.metadata(databaseId), idOf = database.properties.find(item => item.id === idProperty && item.type === 'unique_id'), status = database.properties.find(item => item.id === statusProperty && ['status', 'select'].includes(item.type));
    if (!idOf || !status) throw new Error('Choose the ID and status properties of the task database.');
    const link = linkProperty && database.properties.find(item => item.id === linkProperty && item.type === 'url'), byId = new Map();
    for (const row of structure.everyRow(databaseId)) { const text = formatValue(idOf, row.values[idOf.id]).trim().toUpperCase(); if (text) byId.set(text, row); }
    const changes = [], moved = [], known = new Set((status.options || []).map(option => option.name));
    for (const update of updates || []) {
      const row = byId.get(String(update.taskId || '').toUpperCase()); if (!row || !update.status || !known.has(update.status)) continue;
      const values = {}; if (row.values[status.id] !== update.status) values[status.id] = update.status; if (link && update.url && row.values[link.id] !== update.url) values[link.id] = update.url;
      if (Object.keys(values).length) { changes.push({ id: row.id, values }); moved.push(update.taskId); }
    }
    if (changes.length) writer.write({ id: databaseId, revision: database.revision, rows: changes });
    return { moved };
  }
  // ── Two-way syncs: what the rows hold now, single rows set to the value of the service, notes on rows. ──
  const textOf = (property, value) => {
    if (value == null || !property) return '';
    if (property.type === 'date') return String(value?.start || '').slice(0, 10);
    if (Array.isArray(value)) return value.map(entry => typeof entry === 'object' && entry ? entry.name || '' : String(entry)).filter(Boolean).join(', ');
    return formatValue(property, value).trim();
  };
  const byKey = (databaseId, mapping) => {
    const database = writer.metadata(databaseId), keyProperty = database.properties.find(item => item.id === mapping.key); if (!keyProperty) throw new Error('The ID property of the synced database is gone.');
    const rowsByKey = new Map(); for (const row of structure.everyRow(databaseId)) { const value = textOf(keyProperty, row.values[keyProperty.id]); if (value && !rowsByKey.has(value)) rowsByKey.set(value, row); }
    return { database, rowsByKey };
  };
  /** Include empty IDs only for opted-in creation. Snapshot archived IDs too when enabling it. */
  function local({ databaseId, mapping, fields, includeNew = false, baseline = false }) {
    if (!find(databaseId)) return [];
    const database = writer.metadata(databaseId);
    const properties = new Map(database.properties.map(property => [property.id, property]));
    const prop = properties.get(mapping.key);
    if (!prop && !baseline) return []; // The next pull restores a deleted ID property.
    const used = new Set(), result = [];
    for (const row of structure.everyRow(databaseId)) {
      if (baseline) { result.push({ rowId: row.id }); continue; }
      if (row.pageId && find(row.pageId)?.presentation?.archived) continue;
      const key = textOf(prop, row.values[prop.id]);
      if (key ? used.has(key) : !includeNew) continue;
      if (key) used.add(key);
      const values = {};
      for (const field of fields) {
        const property = properties.get(mapping[field]);
        if (property) values[field] = textOf(property, row.values[property.id]);
      }
      result.push({ key, rowId: row.id, pageId: row.pageId || row.id, values });
    }
    return result;
  }
  // Bind the remote identity before the next pull can insert a duplicate.
  function bind({ databaseId, mapping, rowId, key, link }) {
    const { database, rowsByKey } = byKey(databaseId, mapping);
    const row = structure.everyRow(databaseId).find(entry => entry.id === rowId);
    if (!row || row.values[mapping.key] || rowsByKey.has(key)) throw new Error('The row or its ID changed during creation.');
    writer.write({ id: databaseId, revision: database.revision, rows: [{ id: rowId, values: { [mapping.key]: key, ...(link && mapping.link ? { [mapping.link]: link } : {}) } }] });
    return { key };
  }
  /** Sets single rows to what the service holds (after a conflict): items [{ key, [field]: text }]. */
  function patch({ databaseId, mapping, columns, items }) {
    const { database, rowsByKey } = byKey(databaseId, mapping), clear = [];
    const lines = items.filter(item => rowsByKey.has(String(item.key))).map(item => ['key', ...columns].map(column => String(item[column] ?? '')));
    for (const item of items) { const row = rowsByKey.get(String(item.key)); if (!row) continue; const values = {}; for (const column of columns) if (Object.hasOwn(item, column) && !String(item[column] ?? '').trim() && mapping[column] && column !== 'title') { const property = database.properties.find(entry => entry.id === mapping[column]); values[mapping[column]] = ['multi_select', 'person', 'files', 'relation'].includes(property?.type) ? [] : null; } if (Object.keys(values).length) clear.push({ id: row.id, values }); }
    if (lines.length) transfer.importTable({ id: databaseId, revision: database.revision, headers: ['key', ...columns], lines, key: mapping.key, mapping: Object.fromEntries(['key', ...columns].map((column, index) => [index, mapping[column]])) });
    if (clear.length) writer.write({ id: databaseId, revision: writer.metadata(databaseId).revision, rows: clear });
    return { patched: lines.length };
  }
  /** Notes from the service on the page of a row, once each (the id of an entry is the id of its thread).
   *  entries: [{ id, text, by, createdAt }], found by the synced key (mapping) or by a task ID (idProperty). */
  function rowNotes({ databaseId, mapping, idProperty, entries }) {
    if (!find(databaseId)) return { added: 0 };
    let rowsByKey;
    if (idProperty) { const database = writer.metadata(databaseId), idOf = database.properties.find(item => item.id === idProperty); rowsByKey = new Map(); if (idOf) for (const row of structure.everyRow(databaseId)) { const text = formatValue(idOf, row.values[idOf.id]).trim().toUpperCase(); if (text) rowsByKey.set(text, row); } }
    else rowsByKey = byKey(databaseId, mapping).rowsByKey;
    let added = 0; const known = new Map();
    for (const entry of entries || []) {
      const row = rowsByKey.get(idProperty ? String(entry.taskId || '').toUpperCase() : String(entry.key)), pageId = row && (row.pageId || row.id); if (!pageId || !find(pageId)) continue;
      const id = String(entry.id).replace(/[^\w:.-]/g, '').slice(0, 100); if (!id) continue;
      if (!known.has(pageId)) known.set(pageId, new Set(context.methods.commentsList({ pageId }).threads.map(thread => thread.id))); if (known.get(pageId).has(id)) continue;
      const createdAt = entry.createdAt && !Number.isNaN(Date.parse(entry.createdAt)) ? new Date(entry.createdAt).toISOString() : new Date().toISOString();
      context.methods.commentsSave({ pageId, thread: { id, kind: 'page', resolved: Boolean(entry.resolved), createdAt, comments: [{ id: `${id}-1`.slice(0, 100), text: String(entry.text || '').slice(0, 90_000) || '…', by: String(entry.by || 'LocalFlow').slice(0, 200), createdAt }] } });
      known.get(pageId).add(id); added++;
    }
    return { added };
  }
  return { methods: { connectSyncApply: apply, connectTaskStatus: taskStatus, connectSyncLocal: local, connectSyncBind: bind, connectSyncPatch: patch, connectRowNotes: rowNotes }, reads: ['connectSyncLocal'] };
};
