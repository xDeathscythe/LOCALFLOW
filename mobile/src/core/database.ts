import { applyEdit, layoutQueue, localView } from './layouts';
import { writableValues } from './properties';
import { cell, keyed, type Cell } from './cell';
import type { DatabaseOptions, DatabaseState } from './state';
import { isOffline, LinkError, sentence } from './link/errors';
import type { Context } from './sync/context';
import type { CoreActions, DatabaseConflict, DatabaseResult, DatabaseRow } from './types';

type PageResult = {
  related?: PageResult['database'][]; dependencies?: string[]; container?: DatabaseResult['database']; chart?: DatabaseResult['chart']; queryError?: string;
  groups?: DatabaseResult['groups']; database: DatabaseResult['database'] & { rows: DatabaseRow[] }; rows: DatabaseRow[]; total: number; offset: number; viewId?: string };
type Kept = Pick<DatabaseResult, 'database' | 'rows' | 'total' | 'viewId' | 'groups' | 'chart' | 'dependencies'>;
const PAGE = 100, OFFLINE = 'Connect to your computer to change this database.', KEPT = 200;
const slim = ({ id, revision, locked, properties, views, templates, subitems, defaultTemplate }: DatabaseResult['database']): DatabaseResult['database'] =>
  ({ id, revision, locked, properties, views, templates: templates?.map(({ id, name }) => ({ id, name })), subitems, defaultTemplate });

// Related rows arrive separately. Replace ids only in read-only relation cells.
function presented(result: PageResult) {
  const names = new Map<string, unknown>();
  for (const db of result.related ?? []) {
    const title = db.properties.find(item => item.type === 'title')?.id ?? 'title';
    for (const row of db.rows) for (const key of [row.id, row.pageId]) if (key) names.set(key, row.values[title]);
  }
  const relations = result.database.properties.filter(item => item.type === 'relation');
  return result.rows.map(row => {
    const values = { ...row.values };
    for (const { id } of relations) {
      const ids = values[id]; if (Array.isArray(ids)) values[id] = ids.map(key => names.get(key) ?? key);
    }
    for (const [id, message] of Object.entries(row.errors ?? {})) values[id] = message;
    return { ...row, values };
  });
}

export type Databases = Pick<CoreActions, 'patchRow' | 'addRow' | 'editLayout' | 'resolveLayout' | 'convertProperty'> & { resume(): void; open(id: string, options: DatabaseOptions): Cell<DatabaseState>; changed(ids?: string[]): void };
export function createDatabases(context: Context): Databases {
  const { db, link, resolve, tree, values: storage } = context;
  type Cached = Cell<DatabaseState> & { project(applied?: { edit: import('./layouts').LayoutEdit; token: string }): void };
  const queue = layoutQueue(context, (id, applied) => cells.each((cell, key) => {
    if (cell.get().database.id === id || resolve(JSON.parse(key)[0]) === id) {
      cell.project(applied);
      if (applied || !cell.get().pending?.length) cell.get().refresh();
    }
  }));
  const conflicts = (id: string) => storage.get<DatabaseConflict[]>('rowConflicts:' + id, []);
  const cells = keyed((key: string): Cached => {
    const [id, viewId, search, month, archived, parentRow, pageId] = JSON.parse(key);
    const row = db.get<{ data: string; at: number }>('SELECT data,at FROM results WHERE key=?', key);
    let kept = row && JSON.parse(row.data) as Kept, borrowed = false;
    // A newly created view has no cache key yet. Only borrow ordinary rows of the same source.
    if (!kept && !archived && !parentRow && !pageId && !search && !month) {
      const fallback = db.get<{ data: string }>(`SELECT data FROM results WHERE json_extract(key,'$[0]')=?
        AND json_extract(key,'$[2]') IS NULL AND json_extract(key,'$[3]') IS NULL AND json_array_length(key)=4 ORDER BY at DESC LIMIT 1`, id);
      if (fallback) {
        const base: Kept = JSON.parse(fallback.data);
        const tabs = queue.project(base, resolve(id), viewId, true).database?.views ?? base.database.views;
        const view = tabs.find(v => v.id === viewId) ?? tabs[0];
        // The requested tab may exist only in the queue. Filter once, after those edits.
        if (base.database.id === (view?.sourceId || resolve(id))) { kept = base; borrowed = true; }
      }
    }
    const project = (applied?: Parameters<Cached['project']>[0]) => {
      if (!kept) return;
      if (applied) {
        const current = applied.edit.id === kept.database.id ? kept.database.revision : kept.database.container?.revision;
        if (current === applied.edit.revision) kept = { ...kept, ...applyEdit(kept, applied.edit, applied.token) };
      }
      const projected = queue.project(kept, resolve(id), viewId, !!(archived || pageId));
      const fallback = borrowed && !projected.database ? localView(kept.database, kept.rows, viewId) : undefined;
      state.patch({ ...kept, ...fallback, ...projected });
    };
    let wanted = 0, asked = 0;
    const load = async (limit: number): Promise<void> => {
      const mine = ++asked, rows: DatabaseRow[] = []; wanted = limit;
      state.patch({ loading: true });
      try {
        let result: PageResult, offset = 0;
        const seen = new Set<string>();
        let groups: DatabaseResult['groups'];
        do {
          const request = pageId ? { id: resolve(id), pageId: resolve(pageId) } : { id: resolve(id), viewId: viewId ?? undefined, search: search || undefined, month: month ?? undefined, archived, parentRow, ...(archived ? { view: { type: 'table', filter: null, group: null, groupBy: null, subgroup: null } } : {}), offset, limit: PAGE };
          ({ value: result } = await link.call<PageResult>(pageId ? 'database.row' : 'database.page', request));
          if (mine !== asked) return;
          if (result.queryError) throw new Error(result.queryError);
          for (const row of presented(result)) if (!seen.has(row.id)) { seen.add(row.id); rows.push(row); }
          // A multi-select can put one row in several columns. Keep the host's order and membership.
          if (result.groups) {
            const previous = new Map(groups?.map(group => [group.key, group.rowIds]));
            groups = result.groups.map(group => ({ ...group, subgroups: undefined,
              rowIds: [...new Set([...(previous.get(group.key) ?? []), ...(group.rowIds ?? []), ...(group.subgroups ?? []).flatMap(lane => lane.rowIds ?? [])])] }));
          }
          // Offsets count inside each group. An empty batch ends a folded or filtered view.
          offset += PAGE;
        } while (!pageId && rows.length < Math.min(limit, result.total) && result.rows.length && (!result.groups || offset < result.total));
        const database = slim(result.database);
        if (result.container) {
          const { id, revision, locked, views } = result.container;
          database.container = { id, revision, locked }; database.views = views;
        }
        const next: Kept = { database, rows, groups, total: result.total, viewId: result.viewId, dependencies: result.dependencies, chart: result.chart };
        kept = next; borrowed = false; project();
        state.patch({ conflicts: conflicts(database.id), loading: false, error: undefined, cachedAt: undefined });
        db.run('INSERT OR REPLACE INTO results VALUES(?,?,?)', key, JSON.stringify({ ...next, rows: rows.slice(0, PAGE) }), Date.now());
        db.run('DELETE FROM results WHERE at<(SELECT min(at) FROM (SELECT at FROM results ORDER BY at DESC LIMIT ?))', KEPT);
      } catch (error) {
        if (mine !== asked) return;
        const known = state.get().database.revision !== '';
        state.patch({ loading: false, error: !isOffline(error) ? sentence(error) : known ? undefined : 'This database opens when your computer is reachable.', cachedAt: known ? state.get().cachedAt ?? Date.now() : undefined });
      }
    };
    const state: Cell<DatabaseState> = cell<DatabaseState>({
      ...kept ?? { database: { id: id!, revision: '', properties: [], views: [] }, rows: [], total: 0 }, conflicts: conflicts(kept?.database.id ?? id), cachedAt: row?.at, loading: true,
      dismissConflict: entry => {
        const id = state.get().database.id, list = conflicts(id);
        const index = list.findIndex(item => JSON.stringify(item) === JSON.stringify(entry));
        if (index >= 0) { list.splice(index, 1); remember(id, list); }
      },
      more: () => { const { rows, total, loading } = state.get(); if (!loading && rows.length < total) void load(rows.length + PAGE); },
      refresh: () => void load(Math.max(PAGE, wanted)),
    }, () => state.get().refresh());
    project();
    return Object.assign(state, { project });
  });
  const each = (id: string, use: (state: DatabaseState) => DatabaseState | void): void => cells.each((state, key) => { if (state.get().database.id === id) { const next = use(state.get()); if (next) state.set(next); } });

  const remember = (id: string, entries: DatabaseConflict[]) => {
    storage.set('rowConflicts:' + id, entries);
    each(id, state => ({ ...state, conflicts: entries }));
  };
  return {
    resume: queue.resume, editLayout: queue.editLayout, resolveLayout: queue.resolveLayout,
    async convertProperty(request) {
      const { value } = await link.call<{ lost: number }>('database.convert', request);
      if (!request.preview) each(request.id, state => state.refresh());
      return value;
    },
    open: (id, { viewId, search, month, archived, parentRow, pageId }) => cells(JSON.stringify([id, viewId ?? null, search || null, month ?? null, ...(archived || parentRow || pageId ? [archived, parentRow, pageId] : [])])),
    changed: ids => cells.each((state, key) => {
      if (!ids || ids.includes(resolve(JSON.parse(key)[0])) || state.get().dependencies?.some(id => ids.includes(id))) state.get().refresh();
    }),
    async patchRow(key, rowKey, requested, before, field) {
      const id = resolve(key), rowId = resolve(rowKey);
      if (link.state.get().phase !== 'online') throw new LinkError('offline', OFFLINE);
      let original = before;
      each(id, state => {
        const row = state.rows.find(item => item.id === rowId);
        if (!row) return;
        original ??= row.values;
        const values = writableValues(state.database.properties, requested);
        return { ...state, rows: state.rows.map(item => item === row ? { ...row, values: { ...row.values, ...values } } : item) };
      });
      try {
        // Compare with what the person saw when opening the editor, even if a refresh arrived meanwhile.
        for (let attempt = 1; ; attempt++) {
          const { value: { database, rows } } = await link.call<PageResult>('database.row', { id, rowId });
          const row = rows[0], values = writableValues(database.properties, requested);
          if (field && (!Object.hasOwn(values, field.propertyId) || database.properties.find(item => item.id === field.propertyId)?.type !== field.type))
            throw new Error('This property changed. Your draft is still on this phone.');
          if (!Object.keys(values).length) return;
          if (tree.get().byId.get(row?.pageId || rowId)?.presentation?.locked) throw new Error('Unlock this page before editing.');
          const theirs = Object.fromEntries(Object.keys(values).map(key => [key, row?.values[key] ?? null]));
          const differs = (key: string, expected: unknown) => JSON.stringify(theirs[key]) !== JSON.stringify(expected ?? null);
          if (!row || (original && Object.keys(values).some(key => differs(key, original![key]) && differs(key, values[key])))) {
            const label = tree.get().byId.get(row?.pageId || rowId)?.label || 'Row';
            remember(id, [...conflicts(id), { rowId, label, mine: values, theirs }]);
            throw new Error('This row changed on your computer. Both versions are saved in the database screen.');
          }
          try { await link.call('database.patch', { id, revision: database.revision, rows: [{ id: rowId, values }] }); break; }
          catch (error) { if (attempt === 3 || !/changed elsewhere/.test(sentence(error))) throw error; }
        }
      } catch (error) { throw isOffline(error) ? new LinkError('offline', OFFLINE) : error; }
      finally { each(id, state => state.refresh()); }
    },
    async addRow(key, label, requested = {}, templateId) {
      const id = resolve(key);
      try {
        const { value: { database } } = await link.call<PageResult>('database.page', { id, metadataOnly: true });
        const values = writableValues(database.properties, requested);
        const { value } = await link.call<{ rows: DatabaseRow[] }>('database.addRow', { id, label: label?.trim() || undefined, templateId, values });
        each(id, state => state.refresh());
        return value.rows[0].pageId ?? value.rows[0].id;
      } catch (error) { throw isOffline(error) ? new LinkError('offline', OFFLINE) : error; }
    },
  };
}
