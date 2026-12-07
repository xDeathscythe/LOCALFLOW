import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const methods = ['list', 'read', 'trash', 'restore', 'history', 'restoreVersion', 'importLegacy', 'create', 'save', 'remove', 'rename', 'move', 'duplicate', 'databaseRead', 'databasePage', 'databasePatch', 'databasePageAction', 'databaseOptions', 'databaseExport', 'databaseSave', 'databaseQuery', 'databaseRunButton', 'databaseAddRow', 'databaseMoveRow', 'importBundle'];
// Multi-device sync runs in this worker, so peer changes apply between complete note operations.
const syncMethods = ['syncStart', 'syncStop', 'syncStatus', 'syncCursors', 'syncRead', 'syncReceive', 'syncMaterialize', 'syncStoreBlob', 'syncBytes', 'syncPrune'];

if (!isMainThread) {
  const { createNotesStore } = await import('./notes-store.mjs');
  const { createNotesSync } = await import('./sync/notes-sync.mjs');
  let changes = [], sync = null, lastPos = 0;
  const store = createNotesStore(workerData.directory, change => changes.push(change));
  const syncHandlers = {
    syncStart(options) { sync ||= createNotesSync(store, options); return sync.status(); },
    syncStop() { sync?.close(); sync = null; return true; },
    syncStatus: () => sync?.status() || null,
    syncCursors: options => sync.cursors(options),
    syncRead: options => sync.read(options),
    syncReceive: batch => sync.receive(batch),
    syncMaterialize: () => sync.materialize(),
    syncStoreBlob: (hash, data) => { sync.storeBlob(hash, Buffer.from(data)); return true; },
    syncBytes: hash => sync.bytes(hash),
    syncPrune: () => sync.log.prune(),
  };
  parentPort.on('message', ({ id, method, args }) => {
    try {
      if (method === 'close') { sync?.close(); parentPort.postMessage({ id, value: true }); parentPort.close(); return; }
      if (syncMethods.includes(method)) {
        if (!sync && method !== 'syncStart' && method !== 'syncStatus' && method !== 'syncStop') throw new Error('Sync is not running.');
        parentPort.postMessage({ id, value: syncHandlers[method](...args) });
        return;
      }
      if (!methods.includes(method)) throw new Error('Unknown notes operation.');
      // One worker processes complete operations in order, including revision checks.
      const value = store[method](...args);
      parentPort.postMessage({ id, value });
    } catch (error) { parentPort.postMessage({ id, error: error.message }); }
    finally {
      if (changes.length) parentPort.postMessage({ changed: { tree: changes.some(change => change.tree), ids: [...new Set(changes.flatMap(change => change.ids))] } });
      if (changes.length && sync) {
        try { sync.record(); } catch (error) { parentPort.postMessage({ syncError: error.message }); }
      }
      const position = sync?.log.lastPos() || 0;
      if (position !== lastPos) { lastPos = position; parentPort.postMessage({ syncAppended: position }); }
      changes = [];
    }
  });
}

export function createNotesService(directory, changed) {
  const worker = new Worker(new URL(import.meta.url), { workerData: { directory } });
  let sequence = 0, closed = false, failure, closing;
  const pending = new Map();
  const fail = error => { failure = error; for (const request of pending.values()) request.reject(error); pending.clear(); };
  worker.on('error', fail);
  worker.on('exit', () => { if (!closed || pending.size) fail(new Error('Notes worker stopped.')); });
  const syncListeners = new Set();
  worker.on('message', message => {
    if (message.changed) { changed(message.changed); return; }
    if ('syncAppended' in message || message.syncError) { for (const listener of syncListeners) listener(message); return; }
    const request = pending.get(message.id); if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error)); else request.resolve(message.value);
  });
  const send = (method, args) => {
    if (failure || closed) return Promise.reject(failure || new Error('Notes are closed.'));
    return new Promise((resolve, reject) => {
      const id = ++sequence; pending.set(id, { resolve, reject });
      try { worker.postMessage({ id, method, args }); } catch (error) { pending.delete(id); reject(error); }
    });
  };
  return {
    ...Object.fromEntries([...methods, ...syncMethods].map(method => [method, (...args) => send(method, args)])),
    onSync: listener => { syncListeners.add(listener); return () => syncListeners.delete(listener); },
    close: () => {
      if (!closing) { closing = send('close', []).finally(() => worker.terminate()); closed = true; }
      return closing;
    },
  };
}
