import type { Garden, GardenOp, Thought } from './types';

export function applyOps(garden: Garden, ops: readonly GardenOp[]): Garden {
  return ops.reduce<Garden>((next, op) => {
    if (op.type === 'title') return { ...next, title: op.title };
    if (op.type === 'remove') return { ...next, thoughts: next.thoughts.filter(thought => !op.ids.includes(thought.id)) };
    if (op.type === 'move') {
      const moves = new Map(op.moves.map(move => [move.id, move]));
      return { ...next, thoughts: next.thoughts.map(thought => { const move = moves.get(thought.id); return move ? { ...thought, x: move.x, y: move.y } : thought; }) };
    }
    const known = next.thoughts.some(thought => thought.id === op.thought.id);
    return { ...next, thoughts: known ? next.thoughts.map(thought => thought.id === op.thought.id ? op.thought : thought) : [...next.thoughts, op.thought] };
  }, garden);
}

/** The operations that take `garden` back after `ops` were applied to it. */
export function reverseOps(garden: Garden, ops: readonly GardenOp[]): GardenOp[] {
  let before = garden;
  return ops.map((op): GardenOp[] => {
    const found = (ids: string[]): Thought[] => before.thoughts.filter(thought => ids.includes(thought.id));
    let back: GardenOp[];
    if (op.type === 'title') back = [{ type: 'title', title: before.title }];
    else if (op.type === 'remove') back = found(op.ids).map(thought => ({ type: 'put', thought }));
    else if (op.type === 'move') back = [{ type: 'move', moves: found(op.moves.map(move => move.id)).map(({ id, x, y }) => ({ id, x, y })) }];
    else { const [old] = found([op.thought.id]); back = [old ? { type: 'put', thought: old } : { type: 'remove', ids: [op.thought.id] }]; }
    before = applyOps(before, [op]);
    return back;
  }).reverse().flat();
}
