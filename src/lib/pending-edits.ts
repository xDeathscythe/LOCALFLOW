// Edits that are still being typed or written, such as a database cell. Before a window closes or the app quits the
// shell asks the window to flush (src/lib/desktop.ts); every handler then keeps what it holds.
const handlers = new Set<() => unknown>();

/** Registers what to do before the window goes; the returned function removes it. */
export function onFlush(handler: () => unknown) { handlers.add(handler); return () => { handlers.delete(handler); }; }

/** Every handler first keeps what is typed, then the writes they started are awaited. */
export async function flushEdits() {
  const results = [...handlers].map(handler => { try { return handler(); } catch (error) { return Promise.reject(error); } });
  await Promise.all(results);
}
