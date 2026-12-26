import { sizeOf } from '~/src/garden/geometry.mjs';
import type { Garden, GardenOp, GardenSummary } from '~/src/garden/types';

/** The same edit the computer makes, so a garden looks right before it hears about it. */
export function editGarden(garden: Garden, ops: GardenOp[]): Garden {
  let { title, thoughts } = garden;
  for (const op of ops) {
    if (op.type === 'put') thoughts = thoughts.some(thought => thought.id === op.thought.id) ? thoughts.map(thought => thought.id === op.thought.id ? op.thought : thought) : [...thoughts, op.thought];
    if (op.type === 'remove') thoughts = thoughts.filter(thought => !op.ids.includes(thought.id));
    if (op.type === 'move') { const moves = new Map(op.moves.map(move => [move.id, move])); thoughts = thoughts.map(thought => ({ ...thought, ...moves.get(thought.id) })); }
    if (op.type === 'title') title = op.title.trim();
  }
  // A garden without a title is named after its first thought.
  const first = thoughts.find(thought => thought.kind !== 'moss' && thought.text.trim())?.text.replace(/\s+/g, ' ').trim() ?? '';
  return { ...garden, title: title || [...first].slice(0, 60).join(''), thoughts, updatedAt: Date.now(), revision: garden.revision + 1 };
}
/** One request for many small edits: a thought dragged ten times moves once. */
export function mergeOps(ops: GardenOp[], next: GardenOp[]): GardenOp[] {
  const out = [...ops];
  for (const op of next) {
    const last = out.at(-1);
    if (op.type === 'move' && last?.type === 'move') out[out.length - 1] = { type: 'move', moves: [...last.moves.filter(move => !op.moves.some(other => other.id === move.id)), ...op.moves] };
    else if (op.type === 'put' && last?.type === 'put' && last.thought.id === op.thought.id || op.type === 'title' && last?.type === 'title') out[out.length - 1] = op;
    else out.push(op);
  }
  return out;
}

export const newGarden = (id: string, title = ''): Garden => ({ id, title: title.trim(), createdAt: Date.now(), updatedAt: Date.now(), revision: 0, thoughts: [] });

export const summarize = ({ id, title, updatedAt, thoughts }: Garden): GardenSummary => ({
  id, title, updatedAt, count: thoughts.filter(thought => thought.kind !== 'moss').length,
  shape: thoughts.map(thought => { const { w, h } = sizeOf(thought); return [thought.x, thought.y, w, h]; }),
});
