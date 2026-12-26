import { useCallback, useState } from 'react';
import { type SharedValue, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { advance, aim, rests, type Spring, type Track, track } from './spring';

export type Goals<Name extends string> = Partial<Record<Name, [goal: number, spring: Spring | null]>>;

/** Named numbers that move together. Frames are asked for only while something moves. */
export function useMotion<Name extends string>(first: () => Record<Name, number>): [SharedValue<Record<Name, number>>, (goals: Goals<Name>) => void] {
  const [start] = useState(first), still = useReducedMotion(), values = useSharedValue(start), running = useSharedValue(false);
  const tracks = useSharedValue(Object.fromEntries(Object.entries<number>(start).map(([name, value]) => [name, track(value)])) as Record<Name, Track>);
  const move = useCallback((goals: Goals<Name>) => scheduleOnUI((goals: Goals<Name>, still: boolean) => {
    'worklet';
    const set = (next: Record<Name, Track>) => { tracks.set(next); const now = {} as Record<Name, number>; for (const name in next) now[name] = next[name].value; values.set(now); };
    const next = { ...tracks.get() };
    for (const name in goals) { const [goal, spring] = goals[name]!; next[name] = still ? { ...next[name], goal, value: goal, velocity: 0 } : aim(next[name], goal, spring); }
    set(next);
    if (running.get()) return;
    running.set(true);
    let last: number | undefined;
    const frame = (now: number) => {
      const seconds = last === undefined ? 0 : (now - last) / 1000, next = { ...tracks.get() }; last = now;
      let moving = false;
      for (const name in next) { next[name] = advance(next[name], seconds); moving ||= !rests(next[name]); }
      set(next);
      if (moving) requestAnimationFrame(frame); else running.set(false);
    };
    requestAnimationFrame(frame);
  }, goals, still), [running, still, tracks, values]);
  return [values, move];
}
