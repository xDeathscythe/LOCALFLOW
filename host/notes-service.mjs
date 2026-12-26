import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const methods = ['list', 'read', 'trash', 'restore', 'history', 'restoreVersion', 'importLegacy', 'create', 'save', 'remove', 'rename', 'move', 'duplicate', 'databaseRead', 'databasePage', 'databaseRow', 'databasePatch', 'databasePageAction', 'databaseOptions', 'databaseExport', 'databaseSave', 'databaseQuery', 'databaseRunButton', 'databaseAddRow', 'databaseMoveRow', 'importBundle', 'syncSnapshot', 'syncChanges', 'syncRead', 'syncReadMany', 'syncApply'];

if (!isMainThread) {
  const { createNotesStore } = await import('./notes-store.mjs');
  let changes = [];
  const store = createNotesStore(workerData.directory, change => changes.push(change), workerData.root);
  parentPort.on('message', ({ id, method, args }) => {
    try {
      if (method === 'close') { store.close(); parentPort.postMessage({ id, value: true }); parentPort.close(); return; }
      if (!Object.hasOwn(store, method) || method === 'close') throw new Error('Unknown notes operation.');
      // One worker processes complete operations in order, including revision checks.
      const value = store[method](...args);
      parentPort.postMessage({ id, value });
    } catch (error) { parentPort.postMessage({ id, error: error.message }); }
    finally {
      if (changes.length) parentPort.postMessage({ changed: { tree: changes.some(change => change.tree), ids: [...new Set(changes.flatMap(change => change.ids))] } });
      changes = [];
    }
  });
}

export function createNotesService(directory, changed, root) {
  let sequence = 0, closed = false, failure = null, closing, worker = null; const starts = [];
  const pending = new Map();
  // A worker that broke off is replaced with the next request: what was stored is in the database, only the requests on
  // their way fail. A store that cannot be opened at all is tried again five times a minute at most.
  const start = () => {
    const own = worker = new Worker(new URL(import.meta.url), { workerData: { directory, root } }); let reason; failure = null; starts.push(Date.now());
    const fail = error => { if (worker !== own) return; reason ||= error; failure = reason; for (const request of pending.values()) request.reject(reason); pending.clear(); };
    own.on('error', fail);
    own.on('exit', () => { if (!closed || pending.size) fail(new Error('Notes worker stopped.')); });
    own.on('message', message => {
      if (message.changed) { changed(message.changed); return; }
      const request = pending.get(message.id); if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error)); else request.resolve(message.value);
    });
  };
  const send = (method, args) => {
    if (closed) return Promise.reject(new Error('Notes are closed.'));
    if (failure) { while (starts[0] < Date.now() - 60_000) starts.shift(); if (starts.length >= 6) return Promise.reject(failure); console.error('notes: the worker starts again after', failure.message); start(); }
    return new Promise((resolve, reject) => {
      const id = ++sequence; pending.set(id, { resolve, reject });
      try { worker.postMessage({ id, method, args }); } catch (error) { pending.delete(id); reject(error); }
    });
  };
  start();
  return {
    ...Object.fromEntries(methods.map(method => [method, (...args) => send(method, args)])),
    // Link and Garden use the multilingual index. The editor requests filtered search through call().
    search: value => send('linkSearch', [value]),
    // Feature methods (host/notes/features.mjs) by name.
    call: (method, value) => send(method, [value]),
    /** How often the worker began in the last minute or so, for the tests. */
    starts: () => starts.length,
    close: () => {
      if (!closing) { closing = failure ? Promise.resolve(true) : send('close', []).finally(() => worker.terminate()); closed = true; }
      return closing;
    },
  };
}
