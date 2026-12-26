import { useSyncExternalStore } from 'react';

/** One value outside React that components can follow. */
export function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>(), get = () => value, subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
  return {
    get,
    set: (next: T) => { value = next; listeners.forEach(listener => listener()); },
    // The React Compiler knows a hook by its name: a plain `use()` would be cached like any other call and break the next render.
    useValue: () => useSyncExternalStore(subscribe, get, get),
  };
}
