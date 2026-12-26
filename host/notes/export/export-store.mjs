// What exports and backups need from the store: the page tree of a selection, computed database rows, and the exchange
// of the whole content when a backup is restored.
import { DatabaseSync } from 'node:sqlite';
import { computedRows, queryRows } from '../database-engine.mjs';

const derived = /^(sqlite_|search_|page_links|page_reminders|attachment_|import_staging|remote_sync_|database_search)/;
export const createExportStore = context => {
  const { storage, find, commit, emit, databases } = context, db = storage.db;
  const related = id => { const all = new Map(), visit = key => { if (all.has(key) || find(key)?.kind !== 'database') return; const value = databases.read(key); all.set(key, value); for (const property of value.properties) if (property.type === 'relation' && property.target) visit(property.target); }; visit(id); return all; };
  return { methods: {
    /** Pages with their place, without templates and without archived ones unless they were asked for by ID. */
    exportTree({ ids, subpages = true }) {
      const visit = item => item.presentation?.template ? [] : [{ id: item.id, kind: item.kind, label: item.label, presentation: item.presentation, updatedAt: item.updatedAt, createdAt: item.createdAt, children: subpages || item.kind === 'folder' || item.kind === 'database' ? (item.children || []).filter(child => !child.presentation?.archived).flatMap(visit) : [] }];
      const list = ids?.length ? ids.map(id => find(id)).filter(Boolean) : context.state.items.filter(item => !item.presentation?.archived); if (!list.length) throw new Error('Choose at least one page to export.'); return list.flatMap(visit);
    },
    exportDatabase({ id, viewId }) {
      const all = related(id), database = all.get(id); if (!database) throw new Error('Database not found.'); const view = viewId ? database.views.find(item => item.id === viewId) : null, source = view?.sourceId && all.get(view.sourceId) || database;
      let rows; try { rows = view ? queryRows(source, view, [...all.values()]) : computedRows(source, [...all.values()]); } catch { rows = source.rows; }
      const order = view?.order?.length ? [...new Set([...view.order, ...source.properties.map(property => property.id)])] : source.properties.map(property => property.id), properties = order.map(key => source.properties.find(property => property.id === key)).filter(property => property && property.type !== 'button' && (!view?.visible || property.type === 'title' || view.visible.includes(property.id)));
      return { id, description: database.description, views: database.views.map(({ id, name, type, filter, sorts, groupBy, group, dateProperty }) => ({ id, name, type, filter, sorts, groupBy: group?.property || groupBy, dateProperty })), properties: properties.sort((a, b) => Number(b.type === 'title') - Number(a.type === 'title')), rows: rows.map(({ id, pageId, values }) => ({ id, pageId, values })) };
    },
    exportTitles({ ids }) { return Object.fromEntries(ids.map(id => [id, find(id)?.label]).filter(([, label]) => label !== undefined)); },
    /** Replaces everything with the content of a backup in one transaction. Search and links are built again from it. */
    backupRestore({ path }) {
      const other = new DatabaseSync(path, { readOnly: true });
      try {
        const names = source => source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND sql NOT LIKE 'CREATE VIRTUAL%'").all().map(row => row.name).filter(name => !derived.test(name)), mine = new Set(names(db)), theirs = names(other); if (!theirs.includes('pages') || !theirs.includes('documents') || !theirs.includes('workspace_meta')) throw new Error('This backup holds no LocalFlow notes.');
        if (other.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('This backup is damaged and was not used.');
        for (const name of mine) { db.exec(`DELETE FROM "${name}"`); }
        for (const name of theirs) {
          if (!mine.has(name)) continue; const own = new Set(db.prepare(`PRAGMA table_info("${name}")`).all().map(column => column.name)), columns = other.prepare(`PRAGMA table_info("${name}")`).all().map(column => column.name).filter(column => own.has(column)), list = columns.map(column => `"${column}"`).join(','), insert = db.prepare(`INSERT INTO "${name}"(${list}) VALUES(${columns.map(() => '?').join(',')})`);
          for (const row of other.prepare(`SELECT ${list} FROM "${name}"`).iterate()) insert.run(...columns.map(column => row[column]));
        }
      } finally { other.close(); }
      db.exec('DELETE FROM search_dirty; INSERT INTO search_dirty(id) SELECT id FROM pages UNION SELECT id FROM search_pages;');
      const next = storage.readState(); for (const key of Object.keys(context.state)) delete context.state[key]; Object.assign(context.state, next); commit(); emit({ ids: ['workspace', 'inbox'], tree: true });
      return { pages: db.prepare('SELECT count(*) AS count FROM pages').get().count };
    },
  }, reads: ['exportTree', 'exportDatabase', 'exportTitles'] };
};
