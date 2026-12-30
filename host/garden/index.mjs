import { importPages } from './import.mjs';
import { findEchoes } from './echoes.mjs';
import { createNiwa } from './niwa.mjs';
import { checked, inputs } from './schema.mjs';
import { createGardenStore } from './store.mjs';

const steps = {
  put: (thoughts, { thought }) => { const at = thoughts.findIndex(({ id }) => id === thought.id); return at < 0 ? [...thoughts, thought] : thoughts.with(at, thought); },
  remove: (thoughts, { ids }) => thoughts.filter(({ id }) => !ids.includes(id)),
  move: (thoughts, { moves }) => { const places = new Map(moves.map(move => [move.id, move])); return thoughts.map(thought => ({ ...thought, ...places.get(thought.id) })); },
};
const apply = (garden, ops) => ops.reduce((next, op) => op.type === 'title' ? { ...next, title: op.title.trim() } : { ...next, thoughts: steps[op.type](next.thoughts, op) }, { title: garden.title, thoughts: garden.thoughts });

export function createGardens({ directory, notes, generate, notify = () => {}, now = Date.now }) {
  const store = createGardenStore({ directory, notify, now });
  importPages(directory, store);
  const niwa = createNiwa({ directory, store, notes, generate, now }), running = new Set();
  const listed = () => ({ gardens: store.list() });
  const actions = {
    list: listed,
    open: ({ id }) => store.get(id),
    create: input => store.create(input),
    remove: ({ id }) => { store.remove(id); return listed(); },
    restore: ({ id }) => { store.restore(id); return listed(); },
    edit: ({ id, origin, ops }) => store.change(id, garden => apply(garden, ops), origin),
    async echoes({ id, thoughtId, text }) {
      const garden = id && store.get(id), query = garden ? garden.thoughts.find(thought => thought.id === thoughtId)?.text : text;
      return { echoes: query?.trim() ? await findEchoes(notes, query, garden) : [] };
    },
  };
  return {
    async call(action, value) {
      if (!Object.hasOwn(inputs, action)) throw new Error('Unknown garden action.');
      const input = checked(inputs[action], value);
      if (!niwa[action]) return actions[action](input);
      const key = `${action} ${input.id}`;
      if (running.has(key)) throw new Error('Stormy is still working on this. Wait for the answer, then ask again.');
      running.add(key);
      try { return await niwa[action](input); } finally { running.delete(key); }
    },
  };
}
