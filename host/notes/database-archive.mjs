// The archive of a database: rows leave every view but stay with their pages, apart from the trash. A row is archived
// through its page (presentation.archived, the archive of the whole workspace), so a page archived elsewhere leaves its views too.
const listOf = value => Array.isArray(value) ? value : [];
export const createDatabaseArchive = ({ storage, find, commit }) => {
  const database = id => { const item = find(id); if (item?.kind !== 'database' || !storage.database.exists(id)) throw new Error('Database not found.'); return storage.database.metadata(id); };
  /** The pages of these rows, with the sub-items below them. */
  const pagesOf = (id, rowIds) => {
    const metadata = database(id), all = storage.db.prepare('SELECT payload FROM database_rows WHERE database_id=?').all(id).map(entry => JSON.parse(entry.payload)), wanted = new Set(listOf(rowIds).map(String)), chosen = new Map();
    const take = row => { if (chosen.has(row.id)) return; chosen.set(row.id, row); if (metadata.subitems) for (const child of all) if (listOf(child.values[metadata.subitems.parent]).some(ref => ref === row.id || ref === row.pageId)) take(child); };
    for (const row of all) if (wanted.has(row.id) || (row.pageId && wanted.has(row.pageId))) take(row);
    if (!chosen.size) throw new Error('These rows were not found.');
    return [...chosen.values()];
  };
  return { methods: {
    /** archived false brings the rows back into their views. */
    databaseArchive({ id, rowIds, archived = true }) {
      const rows = pagesOf(id, rowIds), stamp = new Date().toISOString(), changed = [];
      for (const row of rows) { const item = row.pageId && find(row.pageId); if (!item) continue; const next = { ...item.presentation }; if (archived) { if (next.archived) continue; next.archived = stamp; } else { if (!next.archived) continue; delete next.archived; } if (Object.keys(next).length) item.presentation = next; else delete item.presentation; changed.push(item.id); }
      if (!changed.length && rows.every(row => !row.pageId)) throw new Error('These rows have no page to archive.');
      if (changed.length) commit([...changed, id], false, true); return { changed: changed.length };
    },
    /** Archived rows, newest first. */
    databaseArchiveList({ id }) {
      database(id); const title = database(id).properties.find(property => property.type === 'title')?.id;
      return storage.db.prepare('SELECT payload FROM database_rows WHERE database_id=? ORDER BY position').all(id).map(entry => JSON.parse(entry.payload)).map(row => ({ row, item: row.pageId && find(row.pageId) })).filter(({ item }) => item?.presentation?.archived)
        .map(({ row, item }) => ({ id: row.id, pageId: row.pageId, label: item.label || String(row.values[title] ?? '') || 'Untitled', archivedAt: item.presentation.archived })).sort((a, b) => b.archivedAt.localeCompare(a.archivedAt));
    },
  }, reads: ['databaseArchiveList'] };
};
