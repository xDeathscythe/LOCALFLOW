/** The microphone delivers a tenth of a second at a time; the meter gets it evenly, about 30 times a second. */
export function createLevels(): { push(level: number): void; start(): void; stop(): void; onLevel(listener: (level: number) => void): () => void } {
  const listeners = new Set<(level: number) => void>();
  let queue: number[] = [], timer: ReturnType<typeof setInterval> | undefined;
  const tell = (level: number): void => listeners.forEach(listener => listener(level));
  return {
    push: level => void queue.push(level),
    start() { clearInterval(timer); timer = setInterval(() => { if (queue.length) tell(Math.max(...queue.splice(0, Math.ceil(queue.length / 3)))); }, 33); },
    stop() { clearInterval(timer); queue = []; tell(0); },
    onLevel(listener) { listeners.add(listener); return () => void listeners.delete(listener); },
  };
}
