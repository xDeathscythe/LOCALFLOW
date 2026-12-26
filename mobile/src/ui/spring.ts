/** The springs of the notch on the computer (public/spring.js): response in seconds, damping as a share of critical. */
export type Spring = { response: number; damping: number };
export const springs = {
  grow: { response: .36, damping: .8 },
  shrink: { response: .3, damping: .94 },
  select: { response: .22, damping: .86 },
  reveal: { response: .28, damping: .92 },
} satisfies Record<string, Spring>;
/** Content that leaves has no spring: it is gone after this many seconds. */
export const HIDE = .09;

/** A number on its way to its goal. `precision` is the distance that no longer shows. */
export type Track = { value: number; velocity: number; goal: number; spring: Spring | null; from: number; left: number; precision: number };
export const track = (value: number, precision = .001): Track => ({ value, velocity: 0, goal: value, spring: null, from: value, left: 0, precision });

/** A new goal. An interrupted movement goes on from its place and speed; Reanimated's own spring drops the speed. */
export function aim(track: Track, goal: number, spring: Spring | null): Track {
  'worklet';
  return track.goal === goal ? track : { ...track, goal, spring, from: track.value, left: 1 };
}
export function rests(track: Track): boolean {
  'worklet';
  return track.value === track.goal && track.velocity === 0;
}
/** The exact solution, so the length of a frame does not change the movement. */
export function advance(track: Track, seconds: number): Track {
  'worklet';
  const { goal, spring, from, precision } = track;
  if (rests(track)) return track;
  if (!spring) { const left = Math.max(0, track.left - seconds / HIDE); return { ...track, left, value: goal + (from - goal) * left * left, velocity: left ? -2 * (from - goal) * left / HIDE : 0 }; }
  const natural = 2 * Math.PI / spring.response, a = spring.damping * natural, w = natural * Math.sqrt(1 - spring.damping * spring.damping);
  const offset = track.value - goal, fade = Math.exp(-a * seconds), cos = Math.cos(w * seconds), sin = Math.sin(w * seconds) / w;
  const next = fade * (offset * cos + (track.velocity + a * offset) * sin), velocity = fade * (track.velocity * cos - (a * track.velocity + natural * natural * offset) * sin);
  return Math.hypot(next, (velocity + a * next) / w) > precision ? { ...track, value: goal + next, velocity } : { ...track, value: goal, velocity: 0 };
}
