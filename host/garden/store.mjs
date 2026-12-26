import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readJsonFile, writeJsonFile } from '../niwa/host/niwa-store.mjs';
import { sizeOf } from '../../src/garden/geometry.mjs';
import { clip } from './text.mjs';

export const MAX_THOUGHTS = 600;
const FULL = 'A garden holds up to 600 thoughts. Remove some or start another garden.';
const nameOf = thoughts => clip(thoughts.find(thought => thought.kind !== 'moss' && thought.text.trim())?.text || '', 60);

// Each change is one synchronous step: read, write, announce. Two edits can never interleave.
export function createGardenStore({ directory, notify, now }) {
  const root = join(directory, 'gardens'), trash = join(root, 'trash'), gardens = new Map();
  const live = id => join(root, `${id}.json`), removed = id => join(trash, `${id}.json`);
  mkdirSync(trash, { recursive: true });
  for (const name of readdirSync(root).filter(name => name.endsWith('.json'))) {
    try {
      const garden = readJsonFile(join(root, name));
      if (`${garden.id}.json` !== name || !Array.isArray(garden.thoughts)) throw new Error('unexpected contents');
      gardens.set(garden.id, garden);
    } catch (error) { console.error(`The garden file ${name} could not be read and was left as it is: ${error.message}`); }
  }
  const get = id => { const garden = gardens.get(id); if (!garden) throw new Error('This garden is no longer here. It may have been removed.'); return garden; };
  const put = (garden, origin) => {
    writeJsonFile(live(garden.id), garden); gardens.set(garden.id, garden);
    notify({ id: garden.id, revision: garden.revision, origin, garden });
    return garden;
  };
  const known = id => gardens.has(id) || existsSync(removed(id));
  return {
    get, put, known,
    has: id => gardens.has(id),
    list: () => [...gardens.values()].sort((a, b) => b.updatedAt - a.updatedAt).map(({ id, title, updatedAt, thoughts }) => ({
      id, title, updatedAt, count: thoughts.filter(thought => thought.kind !== 'moss').length,
      shape: thoughts.map(thought => { const { w, h } = sizeOf(thought); return [thought.x, thought.y, w, h]; }),
    })),
    // The phone names a garden while it is offline and may send it twice.
    create: ({ id = randomUUID(), title = '' }) => known(id) ? get(id) : put({ id, title: title.trim(), createdAt: now(), updatedAt: now(), revision: 1, thoughts: [] }),
    /** `work` returns the changed fields of the garden as it is at this moment. */
    change(id, work, origin) {
      const before = get(id), next = { ...before, ...work(before), revision: before.revision + 1, updatedAt: now() };
      if (next.thoughts.length > MAX_THOUGHTS) throw new Error(FULL);
      // The name follows the first thought until the owner writes one. A reading stays current while no thought changes.
      const unnamed = !next.title || next.title === nameOf(before.thoughts), current = next.thoughts === before.thoughts && next.reading?.revision === before.revision;
      return put({ ...next, ...(unnamed ? { title: nameOf(next.thoughts) } : {}), ...(current ? { reading: { ...next.reading, revision: next.revision } } : {}) }, origin);
    },
    remove(id) {
      const { revision } = get(id);
      renameSync(live(id), removed(id)); gardens.delete(id);
      notify({ id, revision: revision + 1, garden: null });
    },
    restore(id) {
      if (gardens.has(id)) return;
      if (!existsSync(removed(id))) throw new Error('This garden is no longer in the trash.');
      const garden = readJsonFile(removed(id));
      put({ ...garden, revision: garden.revision + 2 }); rmSync(removed(id));
    },
  };
}
