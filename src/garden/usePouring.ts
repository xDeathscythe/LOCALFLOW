import { useCallback, useEffect, useRef, useState } from 'react';
import { placeNear, sizeOf } from './geometry.mjs';
import { FAR, type Scene } from './scene';
import type { GardenStore } from './store';
import type { GardenHost, Thought } from './types';

export type Listening = 'off' | 'opening' | 'held' | 'free';
type Pouring = { host: GardenHost; store: GardenStore; scene: () => Scene | null; from: () => { anchor: { x: number; y: number }; parents: string[] }; onPlant(id: string): void };
const SPOT = { w: 152, h: 56 };

/** Speech becomes thoughts while you talk: a pause leaves a stone behind, and its words arrive a moment later. */
export function usePouring({ host, store, scene, from, onPlant }: Pouring): { listening: Listening; settling: Thought[]; spot: { x: number; y: number } | null; start(mode: 'held' | 'free'): Promise<void>; stop(): void } {
  const [listening, setListening] = useState<Listening>('off'), [settling, setSettling] = useState<Thought[]>([]), [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const session = useRef<{ stop(): Promise<void> } | null>(null), mode = useRef<Listening>('off'), waiting = useRef<Thought[]>([]), names = useRef(new Map<string, string>()), here = useRef<{ x: number; y: number } | null>(null);
  const alive = useRef(true);
  const change = (next: Listening): void => { mode.current = next; if (alive.current) setListening(next); };
  const wait = (next: Thought[]): void => { waiting.current = next; if (alive.current) setSettling(next); };
  const next = useCallback((): void => {
    const planted = [...(store.state.garden?.thoughts ?? []), ...waiting.current], place = placeNear(planted, from().anchor, SPOT);
    here.current = place; setSpot(place); scene()?.listen({ ...place, ...SPOT }); 
    // From far away you could not read what lands, so speaking brings you closer.
    const stage = scene(); if (!stage) return;
    if (stage.target().zoom < FAR) stage.look({ ...place, zoom: .85 }); else stage.reveal({ ...place, ...SPOT });
  }, [from, scene, store]);
  const close = useCallback((): void => { here.current = null; setSpot(null); scene()?.listen(null); }, [scene]);
  const phrase = useCallback((id: string, text?: string, error?: string): void => {
    if (!alive.current) return;
    if (text === undefined && !error) {
      const { parents } = from(), place = here.current ?? placeNear([...(store.state.garden?.thoughts ?? []), ...waiting.current], from().anchor, SPOT);
      const thought: Thought = { id: crypto.randomUUID(), text: '', ...place, kind: 'thought', by: 'me', createdAt: Date.now(), ...(parents.length ? { parents } : {}) };
      names.current.set(id, thought.id); wait([...waiting.current, thought]);
      if (mode.current !== 'off') next();
      return;
    }
    const thought = waiting.current.find(entry => entry.id === names.current.get(id));
    names.current.delete(id); wait(waiting.current.filter(entry => entry !== thought));
    if (error) store.say(error, { bad: true });
    const words = text?.trim();
    if (!words || !thought) return;
    const planted = { ...thought, text: Array.from(words).slice(0, 4000).join('') }, others = [...(store.state.garden?.thoughts ?? []), ...waiting.current, ...(here.current ? [{ ...thought, id: 'voice', ...here.current }] : [])];
    store.edit([{ type: 'put', thought: { ...planted, ...placeNear(others, thought, sizeOf(planted)) } }]);
    onPlant(planted.id);
  }, [from, next, onPlant, store]);
  const latest = useRef(phrase); latest.current = phrase;
  const stop = useCallback((): void => {
    if (mode.current === 'off') return;
    change('off'); close();
    const open = session.current; session.current = null;
    void open?.stop().catch((error: unknown) => store.say(String(error), { bad: true }));
  }, [close, store]);
  const start = useCallback(async (how: 'held' | 'free'): Promise<void> => {
    if (mode.current !== 'off') return;
    change('opening'); next();
    try {
      const open = await host.listen({ onLevel: level => scene()?.hear(level), onPhrase: (...args) => latest.current(...args), onEnd: () => { session.current = null; if (mode.current !== 'off') { change('off'); close(); } } });
      // The key may have been let go while the microphone was still opening.
      if ((mode.current as Listening) !== 'opening' || !alive.current) { void open.stop(); return; }
      session.current = open; change(how);
    } catch (error) { change('off'); close(); store.say(error instanceof Error ? error.message : String(error), { bad: true }); }
  }, [close, from, host, next, scene, store]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; mode.current = 'off'; void session.current?.stop(); session.current = null; }; }, []);
  return { listening, settling, spot, start, stop };
}
