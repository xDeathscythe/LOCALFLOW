import { sizeOf } from './geometry.mjs';
import type { Thought } from './types';

/** Stepping stones from the picked thought to the ones it grew from, and to the ones that grew from it. */
export function Lineage({ thoughts, ids }: { thoughts: Thought[]; ids: string[] }) {
  if (ids.length !== 1) return null;
  const byId = new Map(thoughts.map(thought => [thought.id, thought]));
  const pairs = thoughts.flatMap(thought => (thought.parents ?? []).map(parent => [byId.get(parent), thought] as const)).filter((pair): pair is [Thought, Thought] => Boolean(pair[0]) && pair.some(thought => thought?.id === ids[0]));
  const inside = (thought: Thought, x: number, y: number): boolean => { const { w, h } = sizeOf(thought); return Math.abs(x - thought.x) < w / 2 + 7 && Math.abs(y - thought.y) < h / 2 + 7; };
  const steps = pairs.flatMap(([a, b]) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y), count = Math.floor(length / 19), side = { x: -(b.y - a.y) / (length || 1), y: (b.x - a.x) / (length || 1) };
    return Array.from({ length: Math.max(0, count - 1) }, (_, i) => { const t = (i + 1) / count, sway = (i % 2 ? 1 : -1) * 2.6; return { key: `${a.id}:${b.id}:${i}`, x: a.x + (b.x - a.x) * t + side.x * sway, y: a.y + (b.y - a.y) * t + side.y * sway, r: 3.6 + (i * 7 % 3) * .7 }; }).filter(step => !inside(a, step.x, step.y) && !inside(b, step.x, step.y));
  });
  return <svg className="gardenSteps" aria-hidden="true">{steps.map(({ key, x, y, r }) => <ellipse key={key} cx={x} cy={y} rx={r * 1.2} ry={r} />)}</svg>;
}
