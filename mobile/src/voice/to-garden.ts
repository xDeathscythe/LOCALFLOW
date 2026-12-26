import { garden } from '@/core';
import { placeNear, sizeOf } from '~/src/garden/geometry.mjs';
import type { Garden, GardenSummary, Thought } from '~/src/garden/types';

const LONGEST = 4000;
export const listGardens = async (): Promise<GardenSummary[]> => (await garden<{ gardens: GardenSummary[] }>('list')).gardens;

/** Each paragraph becomes a thought beside the newest one. Without an id a new garden is made. */
export async function plant(text: string, id?: string): Promise<Garden> {
  const place = await (id ? garden<Garden>('open', { id }) : garden<Garden>('create', {})), latest = place.thoughts.reduce<Thought | undefined>((last, thought) => !last || thought.createdAt > last.createdAt ? thought : last, undefined);
  const parts = text.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean).flatMap(part => Array.from({ length: Math.ceil(part.length / LONGEST) }, (_, i) => part.slice(i * LONGEST, (i + 1) * LONGEST)));
  const thoughts = parts.reduce<Thought[]>((made, part, i) => {
    const base: Thought = { id: `thought-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 8)}`, text: part, x: 0, y: 0, kind: 'thought', by: 'me', createdAt: Date.now() + i };
    return [...made, { ...base, ...placeNear([...place.thoughts, ...made], latest ?? { x: 0, y: 0 }, sizeOf(base)) }];
  }, []);
  return garden<Garden>('edit', { id: place.id, ops: thoughts.map(thought => ({ type: 'put', thought })) });
}
