const WAIT = 20_000, KEEP = 500, SETTLE = 200;
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
// Cursors start at the clock, so one from before a restart is recognized as unknown.
export function createEvents() {
  let first = Date.now(), cursor = first, log = [];
  const waiting = new Set();
  return {
    push(kind, ids) {
      log.push({ cursor: ++cursor, kind, ids });
      if (log.length > KEEP) first = log.shift().cursor;
      for (const wake of [...waiting]) wake();
    },
    async wait(after, signal) {
      if (!Number.isSafeInteger(after) || after < first || after > cursor) return { cursor, changes: [{ kind: 'notes', ids: [] }, { kind: 'garden', ids: [] }] };
      if (after === cursor) {
        await new Promise(resolve => {
          const done = () => { clearTimeout(timer); waiting.delete(done); signal.removeEventListener('abort', done); resolve(); };
          const timer = setTimeout(done, WAIT); waiting.add(done); signal.addEventListener('abort', done, { once: true });
        });
        // Typing saves in bursts; one answer covers the burst.
        if (after !== cursor) await delay(SETTLE);
      }
      const changes = new Map();
      for (const event of log) if (event.cursor > after) changes.set(event.kind, new Set([...changes.get(event.kind) || [], ...event.ids]));
      return { cursor, changes: [...changes].map(([kind, ids]) => ({ kind, ids: [...ids] })) };
    },
  };
}
