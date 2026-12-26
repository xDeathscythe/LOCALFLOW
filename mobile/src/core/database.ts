import { cell, keyed, type Cell } from './cell';
import type { DatabaseOptions, DatabaseState } from './state';
import { isOffline, LinkError, sentence } from './link/errors';
import type { Context } from './sync/context';
import type { CoreActions, DatabaseResult, DatabaseRow } from './types';

type PageResult = { database: DatabaseResult['database'] & { rows: DatabaseRow[] }; rows: DatabaseRow[]; total: number; offset: number; viewId?: string };
type Kept = Pick<DatabaseResult, 'database' | 'rows' | 'total' | 'viewId'>;
const PAGE = 100, OFFLINE = 'Connect to your computer to change this database.', KEPT = 200;
const slim = ({ id, revision, properties, views }: DatabaseResult['database']): DatabaseResult['database'] => ({ id, revision, properties, views });

export function checkCell(database: Pick<DatabaseResult['database'], 'properties'>, row: DatabaseRow | undefined, expected: Parameters<CoreActions['patchRow']>[3]) {
  if (!expected) return;
  const property = database.properties.find(item => item.id === expected.propertyId);
  if (!row || !property || property.readonly || property.type !== expected.type ||
    JSON.stringify(row.values[property.id] ?? null) !== JSON.stringify(expected.before ?? null))
    throw new Error('This cell changed. Your draft is still on this phone.');
}

export type Databases = Pick<CoreActions, 'patchRow' | 'addRow'> & { open(id: string, options: DatabaseOptions): Cell<DatabaseState>; changed(ids?: string[]): void };
export function createDatabases({ db, link, resolve }: Context): Databases {
  const cells = keyed((key: string): Cell<DatabaseState> => {
    const [id, viewId, search, month] = JSON.parse(key) as (string | null)[];
    const row = db.get<{ data: string; at: number }>('SELECT data,at FROM results WHERE key=?', key), kept = row && JSON.parse(row.data) as Kept;
    let wanted = 0, asked = 0;
    const load = async (limit: number): Promise<void> => {
      const mine = ++asked, rows: DatabaseRow[] = []; wanted = limit;
      state.patch({ loading: true });
      try {
        let result: PageResult;
        do {
          ({ value: result } = await link.call<PageResult>('database.page', { id: resolve(id!), viewId: viewId ?? undefined, search: search ?? undefined, month: month ?? undefined, offset: rows.length, limit: PAGE }));
          if (mine !== asked) return;
          rows.push(...result.rows);
        } while (rows.length < Math.min(limit, result.total) && result.rows.length);
        const next: Kept = { database: slim(result.database), rows, total: result.total, viewId: result.viewId };
        state.patch({ ...next, loading: false, error: undefined, cachedAt: undefined });
        db.run('INSERT OR REPLACE INTO results VALUES(?,?,?)', key, JSON.stringify({ ...next, rows: rows.slice(0, PAGE) }), Date.now());
        db.run('DELETE FROM results WHERE at<(SELECT min(at) FROM (SELECT at FROM results ORDER BY at DESC LIMIT ?))', KEPT);
      } catch (error) {
        if (mine !== asked) return;
        const known = state.get().database.revision !== '';
        state.patch({ loading: false, error: !isOffline(error) ? sentence(error) : known ? undefined : 'This database opens when your computer is reachable.', cachedAt: known ? state.get().cachedAt ?? Date.now() : undefined });
      }
    };
    const state: Cell<DatabaseState> = cell<DatabaseState>({
      ...kept ?? { database: { id: id!, revision: '', properties: [], views: [] }, rows: [], total: 0 }, cachedAt: row?.at, loading: true,
      more: () => { const { rows, total, loading } = state.get(); if (!loading && rows.length < total) void load(rows.length + PAGE); },
      refresh: () => void load(Math.max(PAGE, wanted)),
    }, () => state.get().refresh());
    return state;
  });
  const each = (id: string, use: (state: DatabaseState) => DatabaseState | void): void => cells.each((state, key) => { if (resolve((JSON.parse(key) as string[])[0]) === id) { const next = use(state.get()); if (next) state.set(next); } });

  const revisionOf = async (id: string): Promise<string> => (await link.call<PageResult>('database.page', { id, metadataOnly: true })).value.database.revision;
  return {
    open: (id, { viewId, search, month }) => cells(JSON.stringify([id, viewId ?? null, search || null, month ?? null])),
    changed: ids => cells.each((state, key) => { if (!ids || ids.includes(resolve((JSON.parse(key) as string[])[0]))) state.get().refresh(); }),
    async patchRow(key, rowKey, values, expected) {
      const id = resolve(key), rowId = resolve(rowKey);
      if (link.state.get().phase !== 'online') throw new LinkError('offline', OFFLINE);
      if (expected) {
        // Do not apply an old draft over an edit on the computer. Never retry
        // the patch against a revision we did not inspect.
        try {
          const { value: { database, rows } } = await link.call<PageResult>('database.row', { id, rowId });
          checkCell(database, rows[0], expected);
          await link.call('database.patch', { id, revision: database.revision, rows: [{ id: rowId, values }] });
        } finally { each(id, state => state.refresh()); }
        return;
      }
      each(id, state => ({ ...state, rows: state.rows.map(row => row.id === rowId ? { ...row, values: { ...row.values, ...values } } : row) }));
      try {
        // Other cells may change on the computer meanwhile; this cell is the owner's latest word.
        let revision = ''; each(id, state => { revision = state.database.revision; });
        for (let attempt = 1; ; attempt++) {
          try { await link.call('database.patch', { id, revision, rows: [{ id: rowId, values }] }); break; }
          catch (error) {
            if (isOffline(error) || attempt === 3) throw error;
            const latest = await revisionOf(id); if (latest === revision) throw error;
            revision = latest;
          }
        }
      } catch (error) { throw isOffline(error) ? new LinkError('offline', OFFLINE) : error; }
      finally { each(id, state => state.refresh()); }
    },
    async addRow(key, label = 'Untitled', values = {}) {
      const id = resolve(key);
      try {
        const { value } = await link.call<{ rows: DatabaseRow[] }>('database.addRow', { id, label: label.trim() || 'Untitled', values });
        each(id, state => state.refresh());
        return value.rows[0].id;
      } catch (error) { throw isOffline(error) ? new LinkError('offline', OFFLINE) : error; }
    },
  };
}
