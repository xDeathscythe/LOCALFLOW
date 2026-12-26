/** Runs at most `most` pieces of work at a time; the rest wait their turn. */
export function createLimit(most: number): <T>(work: () => Promise<T>) => Promise<T> {
  let running = 0; const queue: (() => void)[] = [];
  return async work => {
    if (running >= most) await new Promise<void>(next => queue.push(next)); else running++;
    try { return await work(); } finally { const next = queue.shift(); if (next) next(); else running--; }
  };
}
