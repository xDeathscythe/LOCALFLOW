import { useMemo, useSyncExternalStore } from 'react';
import type { Readable } from './cell';
import type { Store } from './state';
import { recent } from './tree';
import type { CoreHooks } from './types';

const useCell = <T,>(cell: Readable<T>): T => useSyncExternalStore(cell.subscribe, cell.get, cell.get);

export function createHooks(store: Store): CoreHooks {
  return {
    useLink: () => useCell(store.link),
    useSync: () => useCell(store.sync),
    useSettings: () => useCell(store.settings),
    useTree: () => useCell(store.tree),
    useNode: id => { const read = () => store.tree.get().byId.get(store.resolve(id)); return useSyncExternalStore(store.tree.subscribe, read, read); },
    usePage: id => useCell(useMemo(() => store.page(id), [id])),
    useRecent: (limit = 20) => { const tree = useCell(store.tree); return useMemo(() => recent(tree, limit), [tree, limit]); },
    useSearch: query => useCell(useMemo(() => store.search(query), [query])),
    useVoice: () => useCell(store.voice),
    useMeetings: () => useCell(store.meetings),
    useRecordings: () => useCell(store.recordings),
    useDatabase: (id, { viewId, search, month, archived, parentRow, pageId } = {}) => useCell(useMemo(() => store.database(id, { viewId, search, month, archived, parentRow, pageId }), [id, viewId, search, month, archived, parentRow, pageId])),
    useTrash: () => useCell(store.trash),
  };
}
