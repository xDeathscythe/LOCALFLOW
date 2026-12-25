import { randomUUID } from 'node:crypto';
import { queryRows } from './database-engine.mjs';
import { openNotesDatabase } from './sqlite-store.mjs';
import { validateDatabase } from './database-schema.mjs';

export { validateDatabase } from './database-schema.mjs';
export function createDatabaseStore(root, changed = () => {}, storage = openNotesDatabase(root)) {
  const check = id => { if (!/^[\w-]{1,100}$/.test(id)) throw new Error('Invalid database ID.'); };
  const read = id => { check(id); return storage.database.read(id); };
  return {
    read,
    create(id, value) { check(id); if (storage.database.exists(id)) return read(id); const database = numbered(value) || { id, properties: [{ id: 'title', name: 'Name', type: 'title' }], views: [{ id: randomUUID(), name: 'Table', type: 'table', sorts: [], colors: [] }], rows: [] }; return storage.transaction(() => storage.database.write(validateDatabase({ ...database, id }))); },
    save(value) { check(value.id); const { revision:previous,...next }=value;validateDatabase(next); const result=storage.transaction(()=>storage.database.write(next,previous));changed({ids:[value.id],tree:false});return result; },
    query({ id, viewId, databases = [] }) { const database = read(id); return queryRows(database, database.views.find(view => view.id === viewId), databases); },
  };
}
/** An imported database whose ID property has no numbers yet gets them in row order. */
function numbered(value) {
  const property = value?.properties?.find(item => item.type === 'unique_id'); if (!property || !Array.isArray(value.rows)) return value;
  let next = Math.max(Number(value.nextUniqueId) || 1, 1 + value.rows.reduce((top, row) => Math.max(top, Number.isInteger(row.values?.[property.id]) ? row.values[property.id] : 0), 0)); const used = new Set();
  const rows = value.rows.map(row => { const number = row.values?.[property.id]; if (Number.isInteger(number) && number > 0 && !used.has(number)) { used.add(number); return row; } return { ...row, values: { ...row.values, [property.id]: next++ } }; }); return { ...value, rows, nextUniqueId: next };
}
