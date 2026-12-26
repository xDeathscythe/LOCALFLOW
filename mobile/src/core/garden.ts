import type { Garden, GardenOp, GardenSummary } from '~/src/garden/types';
import { editGarden, mergeOps, newGarden, summarize } from './garden-ops';
import { isOffline } from './link/errors';
import type { Entry } from './store/outbox';
import type { Context } from './sync/context';
import type { CoreActions } from './types';

type Value = { id?: string; title?: string; origin?: string; ops?: GardenOp[] };
type Listener = Parameters<CoreActions['onGarden']>[0];
const OPS = 200, THOUGHTS = 600, LETTERS = 4000, NEEDS_COMPUTER = 'This needs your computer, and it is not reachable right now.';
export type Gardens = Pick<CoreActions, 'garden' | 'onGarden'> & { push(): Promise<void>; pull(ids?: string[]): Promise<void> };

/** The table holds the computer's gardens; what is shown is that plus the edits still in the outbox. */
export function createGardens({ db, outbox, link, newId }: Context, changed: () => void): Gardens {
  const listeners = new Set<Listener>();
  const saved = (id: string): Garden | undefined => { const row = db.get<{ data: string }>('SELECT data FROM gardens WHERE id=?', id); return row && JSON.parse(row.data) as Garden; };
  const save = (garden: Garden): void => db.run('INSERT OR REPLACE INTO gardens VALUES(?,?)', garden.id, JSON.stringify(garden));
  const waiting = (id?: string): Entry[] => outbox.all().filter(entry => entry.op === 'garden' && (!id || entry.page === id));
  const show = (id: string): Garden | undefined => {
    let garden = saved(id);
    for (const { value: { action, value } } of waiting(id) as unknown as { value: { action: string; value: Value } }[]) {
      if (action === 'edit' && garden) garden = editGarden(garden, value.ops ?? []);
      if (action === 'remove') garden = undefined;
      if (action === 'restore') garden = saved(id);
    }
    return garden;
  };
  const list = (): { gardens: GardenSummary[] } => ({ gardens: db.all<{ id: string }>('SELECT id FROM gardens').flatMap(({ id }) => show(id) ?? []).sort((a, b) => b.updatedAt - a.updatedAt).map(summarize) });
  const tell = (id: string, origin?: string): void => { const garden = show(id) ?? null; listeners.forEach(listener => listener({ id, origin, garden })); };
  const call = async <T>(action: string, value?: unknown, timeout = 30_000): Promise<T> => (await link.call<T>('garden', { action, value }, { timeout })).value;
  /** Keeps what the computer answered, unless the phone already has it. */
  const take = (garden: Garden, origin?: string): void => { if (saved(garden.id)?.revision === garden.revision && !origin) return; save(garden); tell(garden.id, origin); };

  // One at a time: a list asked for before a garden was sent must not make the phone forget it.
  let line: Promise<unknown> = Promise.resolve();
  const inLine = <T>(work: () => Promise<T>): Promise<T> => { const next = line.then(work); line = next.catch(() => undefined); return next; };
  async function send(): Promise<void> {
    for (let entry = waiting()[0]; entry; [entry] = waiting()) {
      const { action, value } = entry.value as { action: string; value: Value };
      if (!entry.sent) outbox.send(entry.seq, { operationId: '', value: null });
      const attempt = async (input: Value): Promise<Garden | undefined> => {
        try { const result = await call<Garden | { gardens: unknown }>(action, input); return 'thoughts' in result ? result : undefined; }
        catch (error) { if (isOffline(error)) throw error; return undefined; }
      };
      let garden = await attempt(value);
      // One refused thought must not take the others with it.
      if (!garden && action === 'edit' && (value.ops?.length ?? 0) > 1) for (const op of value.ops ?? []) garden = await attempt({ ...value, ops: [op] }) ?? garden;
      db.transaction(() => { outbox.remove(entry.seq); if (garden) save(garden); });
      tell(entry.page, value.origin);
    }
  }
  const push = (): Promise<void> => inLine(send), pull = (ids?: string[]): Promise<void> => inLine(() => fetchThem(ids));

  async function fetchThem(ids?: string[]): Promise<void> {
    if (!ids) {
      const { gardens } = await call<{ gardens: GardenSummary[] }>('list'), there = new Set(gardens.map(garden => garden.id));
      for (const { id } of db.all<{ id: string }>('SELECT id FROM gardens')) if (!there.has(id) && !waiting(id).length) { db.run('DELETE FROM gardens WHERE id=?', id); tell(id); }
      ids = gardens.filter(garden => saved(garden.id)?.updatedAt !== garden.updatedAt).map(garden => garden.id);
    }
    for (const id of ids) {
      try { take(await call<Garden>('open', { id })); }
      catch (error) { if (isOffline(error)) throw error; if (!waiting(id).length && saved(id)) { db.run('DELETE FROM gardens WHERE id=?', id); tell(id); } }
    }
  }

  const local: Record<string, (value: Value) => unknown> = {
    list,
    async open({ id = '' }) {
      const garden = show(id); if (garden) return garden;
      try { take(await call<Garden>('open', { id })); } catch (error) { throw isOffline(error) ? new Error('This garden is not on the phone yet. It opens when your computer is reachable.') : error; }
      return show(id);
    },
    create({ id = newId('garden'), title }) {
      if (!saved(id)) { db.transaction(() => { save(newGarden(id, title)); outbox.add('garden', id, { action: 'create', value: { id, title } }); }); changed(); tell(id); }
      return show(id);
    },
    edit({ id = '', origin, ops = [] }) {
      const garden = show(id);
      if (!garden) throw new Error('This garden is no longer here. It may have been removed.');
      // The computer would refuse these later, when the owner no longer has the words at hand.
      for (const op of ops) if (op.type === 'put') {
        if (op.thought.text.length > LETTERS) throw new Error('A thought holds up to 4,000 characters. Split this one in two.');
        if (!op.thought.text.trim() && !op.thought.image) throw new Error('A thought needs some words or a picture.');
      }
      if (editGarden(garden, ops).thoughts.length > THOUGHTS) throw new Error('A garden holds up to 600 thoughts. Remove some or start another garden.');
      const last = waiting(id).at(-1), open = last && !last.sent && last.value.action === 'edit' ? last : undefined, before = (open?.value.value as Value | undefined)?.ops ?? [], merged = mergeOps(before, ops);
      if (open && merged.length <= OPS) outbox.change(open.seq, { action: 'edit', value: { id, origin, ops: merged } });
      else for (let at = 0; at < ops.length; at += OPS) outbox.add('garden', id, { action: 'edit', value: { id, origin, ops: ops.slice(at, at + OPS) } });
      changed(); tell(id, origin);
      return show(id);
    },
    remove({ id = '' }) { outbox.add('garden', id, { action: 'remove', value: { id } }); changed(); tell(id); return list(); },
    restore({ id = '' }) {
      const last = waiting(id).at(-1);
      if (last?.value.action === 'remove' && !last.sent) outbox.remove(last.seq); else outbox.add('garden', id, { action: 'restore', value: { id } });
      changed(); tell(id); return list();
    },
  };

  return {
    push, pull,
    onGarden(listener) { listeners.add(listener); return () => void listeners.delete(listener); },
    async garden<T>(action: string, value?: unknown): Promise<T> {
      if (Object.hasOwn(local, action)) return await local[action]((value ?? {}) as Value) as T;
      try {
        await push();
        // Niwa thinks for up to a few minutes.
        const result = await call<T>(action, value, 240_000), garden = (result as { garden?: Garden } | null)?.garden ?? result as Garden | null;
        if (garden && typeof garden === 'object' && Array.isArray(garden.thoughts)) take(garden);
        return result;
      } catch (error) { throw isOffline(error) ? new Error(NEEDS_COMPUTER, { cause: error }) : error; }
    },
  };
}
