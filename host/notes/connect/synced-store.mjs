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
  function apply({ databaseId, parentId, label, description, columns, items, key, mapping = {} }) {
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
    const present = new Set(items.map(entry => String(entry[key] ?? '').trim().toLocaleLowerCase()).filter(Boolean)), gone = [], back = [];
    if (keyProperty) for (const row of structure.everyRow(id)) {
      const value = keyText(keyProperty, row.values[keyProperty.id]); if (!value) continue; const archived = Boolean(row.pageId && find(row.pageId)?.presentation?.archived);
      if (!present.has(value) && !archived) gone.push(row.id); else if (present.has(value) && archived) back.push(row.id);
    }
    if (gone.length) context.methods.databaseArchive({ id, rowIds: gone, archived: true });
    if (back.length) context.methods.databaseArchive({ id, rowIds: back, archived: false });
    return { id, created, mapping, added: result.added, updated: result.updated, archived: gone.length, restored: back.length };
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
  return { methods: { connectSyncApply: apply, connectTaskStatus: taskStatus } };
};
