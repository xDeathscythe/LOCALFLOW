// A notes store in a temporary folder with short helpers for the database tests.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesStore } from '../host/notes-store.mjs';

export function openStore() {
  const root = mkdtempSync(join(tmpdir(), 'localflow-database-')), changes = [], store = createNotesStore(root, change => changes.push(change));
  const meta = id => store.databaseSource({ id }), rev = id => meta(id).revision;
  return {
    store, changes, meta, rev,
    make(label, properties = []) { const { id } = store.create({ kind: 'database', label }); if (properties.length) store.databasePatch({ id, revision: rev(id), properties: [{ id: 'title', name: 'Name', type: 'title' }, ...properties] }); return id; },
    add: (id, label, values) => store.databasePageAction({ id, action: 'add', label, values }).rowId,
    row: (id, rowId) => store.databaseRow({ id, rowId }).rows[0],
    set: (id, rowId, values) => store.databasePatch({ id, revision: rev(id), rows: [{ id: rowId, values }] }),
    flat: function flat(items) { return items.flatMap(item => [item, ...flat(item.children || [])]); },
    tick: now => store.databaseTick(now ? { now: new Date(now).toISOString() } : {}).effects,
    close() { store.close(); rmSync(root, { recursive: true, force: true }); },
  };
}
