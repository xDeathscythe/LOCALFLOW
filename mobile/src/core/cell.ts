export type Readable<T> = { get(): T; subscribe(listener: () => void): () => void };
export type Cell<T> = Readable<T> & { set(next: T): void; patch(next: Partial<T>): void };

/** A value React can read with useSyncExternalStore. `start` runs while somebody is listening. */
export function cell<T>(initial: T, start?: () => (() => void) | void): Cell<T> {
  let value = initial, stop: (() => void) | void;
  const listeners = new Set<() => void>();
  const set = (next: T): void => { if (Object.is(next, value)) return; value = next; for (const listener of [...listeners]) listener(); };
  return {
    get: () => value,
    set,
    patch: next => set({ ...value, ...next }),
    subscribe(listener) {
      const own = () => listener();
      listeners.add(own);
      if (listeners.size === 1) stop = start?.();
      return () => { if (listeners.delete(own) && !listeners.size) { stop?.(); stop = undefined; } };
    },
  };
}

/** One value per key. Dropped ones are made again from storage when a screen returns. */
export function keyed<T>(make: (key: string) => T, limit = 60): { (key: string): T; each(use: (value: T, key: string) => void): void; peek(key: string): T | undefined } {
  const values = new Map<string, T>();
  const read = (key: string): T => {
    const value = values.get(key) ?? make(key);
    values.delete(key); values.set(key, value);
    if (values.size > limit) values.delete(values.keys().next().value!);
    return value;
  };
  return Object.assign(read, { each: (use: (value: T, key: string) => void) => values.forEach(use), peek: (key: string) => values.get(key) });
}
