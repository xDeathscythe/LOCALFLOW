// In-progress values are local to this phone. A draft is never an outgoing sync operation.
export type CellDraft = { databaseId: string; rowId: string; propertyId: string; type: string; name: string; before: unknown; text: string };
export const sameCell = (a: CellDraft, b: Pick<CellDraft, 'databaseId' | 'rowId' | 'propertyId'>) =>
  a.databaseId === b.databaseId && a.rowId === b.rowId && a.propertyId === b.propertyId;
export const matchesCell = (draft: CellDraft, type: string, value: unknown) =>
  draft.type === type && JSON.stringify(draft.before ?? null) === JSON.stringify(value ?? null);

export function createCellDrafts(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const key = 'localflow.database.cells.v1';
  let entries: CellDraft[] = [];
  try {
    const data = JSON.parse(storage.getItem(key) || '[]');
    if (Array.isArray(data)) entries = data.filter(item => typeof item?.text === 'string');
  } catch { /* A damaged recovery file must not prevent the database from opening. */ }
  const listeners = new Set<() => void>();
  const publish = (next: CellDraft[]) => {
    storage.setItem(key, JSON.stringify(next));
    entries = next;
    for (const listener of listeners) listener();
  };
  return {
    read: () => entries,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    keep(entry: CellDraft) { publish([...entries.filter(item => !sameCell(item, entry)), entry]); },
    // A save can finish after another edit to the same cell has started.
    drop(entry: CellDraft) { if (entries.includes(entry)) publish(entries.filter(item => item !== entry)); },
  };
}
