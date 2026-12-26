import { applyOps, reverseOps } from './ops';
import type { Echo, Garden, GardenHost, GardenOp, GardenSummary, Verb } from './types';

export type Working = { key: number; what: 'grow' | 'gather' | 'read' | 'write'; ids: string[] };
export type Notice = { key: number; text: string; bad?: boolean; action?: { label: string; run: () => void } };
/** `plain`: Niwa was not connected, so the page holds the thoughts as they are. */
export type Written = { noteId: string; label: string; plain?: boolean };
export type GardenState = {
  gardens: GardenSummary[] | null; garden: Garden | null; loading: boolean;
  working: Working[]; notice: Notice | null; canUndo: boolean; canRedo: boolean;
};

const LAST = 'localflow.garden.last', EDIT_LIMIT = 200;
const message = (error: unknown): string => error instanceof Error ? error.message : String(error);
const remember = (id: string): void => { try { localStorage.setItem(LAST, id); } catch { /* The newest garden opens instead. */ } };
const remembered = (): string => { try { return localStorage.getItem(LAST) || ''; } catch { return ''; } };
const DRAFT: Garden = { id: '', title: '', createdAt: 0, updatedAt: 0, revision: 0, thoughts: [] };

/** One open garden: shows every change at once and sends it to the host in order. */
export class GardenStore {
  state: GardenState = { gardens: null, garden: null, loading: true, working: [], notice: null, canUndo: false, canRedo: false };
  private readonly origin = crypto.randomUUID();
  private readonly listeners = new Set<() => void>();
  private saved: Garden = DRAFT;
  private pending: { key: number; ops: GardenOp[] }[] = [];
  private undone: GardenOp[][] = [];
  private done: GardenOp[][] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private key = 0;
  private stop?: () => void;

  constructor(private readonly host: GardenHost) {}

  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  snapshot = (): GardenState => this.state;
  private set(patch: Partial<GardenState>): void { this.state = { ...this.state, ...patch }; for (const listener of this.listeners) listener(); }
  private show(): void {
    this.set({ garden: this.pending.reduce((garden, { ops }) => applyOps(garden, ops), this.saved), canUndo: this.done.length > 0, canRedo: this.undone.length > 0 });
  }
  private accept(garden: Garden, force = false): void {
    if (!force && garden.id === this.saved.id && garden.revision < this.saved.revision) return;
    this.saved = garden; this.show();
  }
  say(text: string, options: Omit<Notice, 'key' | 'text'> = {}): void { this.set({ notice: { key: ++this.key, text, ...options } }); }
  quiet = (): void => this.set({ notice: null });

  start(id?: string): () => void {
    this.stop = this.host.onChange(({ id: changed, garden }) => {
      if (changed === this.saved.id) {
        if (garden) this.accept(garden);
        else if (this.state.garden) { this.leave(); this.say('This garden was removed on another device.'); }
      }
      if (this.state.gardens) void this.list();
    });
    void this.load(id);
    return () => { this.stop?.(); };
  }
  private async list(): Promise<GardenSummary[]> {
    const { gardens } = await this.host.call<{ gardens: GardenSummary[] }>('list');
    this.set({ gardens }); return gardens;
  }
  async load(id?: string): Promise<void> {
    this.set({ loading: true });
    try {
      const gardens = await this.list(), wanted = id || remembered();
      const next = gardens.find(garden => garden.id === wanted) || gardens[0];
      if (next) await this.open(next.id); else this.leave();
    } catch (error) { this.say(message(error), { bad: true, action: { label: 'Try again', run: () => void this.load(id) } }); }
    this.set({ loading: false });
  }
  private fresh(garden: Garden): void { this.pending = []; this.done = []; this.undone = []; this.accept(garden, true); }
  async open(id: string): Promise<void> {
    await this.queue;
    try { this.fresh(await this.host.call<Garden>('open', { id })); remember(id); }
    catch (error) { this.say(message(error), { bad: true }); }
  }
  /** An empty garden is only saved once something is planted in it. */
  leave = (): void => this.fresh(DRAFT);
  async remove(id: string): Promise<void> {
    await this.queue;
    try {
      const { gardens } = await this.host.call<{ gardens: GardenSummary[] }>('remove', { id });
      this.set({ gardens });
      if (id === this.saved.id) { if (gardens[0]) await this.open(gardens[0].id); else this.leave(); }
      this.say('Garden removed.', { action: { label: 'Undo', run: () => void this.restore(id) } });
    } catch (error) { this.say(message(error), { bad: true }); }
  }
  private async restore(id: string): Promise<void> {
    try { this.set(await this.host.call<{ gardens: GardenSummary[] }>('restore', { id })); await this.open(id); this.quiet(); }
    catch (error) { this.say(message(error), { bad: true }); }
  }

  edit(ops: GardenOp[], history = true): void {
    if (!ops.length) return;
    if (history && this.state.garden) { this.done = [...this.done.slice(-199), reverseOps(this.state.garden, ops)]; this.undone = []; }
    this.send(ops);
  }
  private send(ops: GardenOp[]): void {
    const key = ++this.key;
    this.pending = [...this.pending, { key, ops }]; this.show();
    this.queue = this.queue.then(async () => {
      try {
        await this.settle();
        let garden = this.saved;
        for (let at = 0; at < ops.length; at += EDIT_LIMIT) garden = await this.host.call<Garden>('edit', { id: this.saved.id, origin: this.origin, ops: ops.slice(at, at + EDIT_LIMIT) });
        this.pending = this.pending.filter(entry => entry.key !== key); this.accept(garden);
      } catch (error) {
        this.pending = this.pending.filter(entry => entry.key !== key); this.show();
        this.say(`This change was not saved. ${message(error)}`, { bad: true, action: { label: 'Try again', run: () => { this.quiet(); this.send(ops); } } });
      }
    });
  }
  private async settle(): Promise<void> {
    if (this.saved.id) return;
    const garden = await this.host.call<Garden>('create', {});
    this.saved = { ...garden }; remember(garden.id);
  }
  undo = (): void => { const ops = this.done.at(-1); if (!ops || !this.state.garden) return; this.undone = [...this.undone, reverseOps(this.state.garden, ops)]; this.done = this.done.slice(0, -1); this.send(ops); };
  redo = (): void => { const ops = this.undone.at(-1); if (!ops || !this.state.garden) return; this.done = [...this.done, reverseOps(this.state.garden, ops)]; this.undone = this.undone.slice(0, -1); this.send(ops); };

  private async work<T>(what: Working['what'], ids: string[], run: () => Promise<T>): Promise<T | undefined> {
    const key = ++this.key;
    this.set({ working: [...this.state.working, { key, what, ids }] });
    try { await this.queue; return await run(); }
    catch (error) { this.say(message(error), { bad: true }); return undefined; }
    finally { this.set({ working: this.state.working.filter(entry => entry.key !== key) }); }
  }
  isWorking(what: Working['what']): boolean { return this.state.working.some(entry => entry.what === what); }
  grow(ids: string[], verb: Verb, text?: string): Promise<string[] | undefined> {
    return this.work('grow', ids, async () => {
      const id = this.saved.id, { garden, added } = await this.host.call<{ garden: Garden; added: string[] }>('grow', { id, ids, verb, ...(text ? { text } : {}) });
      if (id !== this.saved.id) return added;
      this.done = [...this.done, [{ type: 'remove', ids: added }]]; this.undone = []; this.accept(garden);
      return added;
    });
  }
  gather(): Promise<boolean | undefined> {
    return this.work('gather', [], async () => {
      const before = this.state.garden!, { garden } = await this.host.call<{ garden: Garden }>('gather', { id: this.saved.id });
      if (garden.id !== this.saved.id) return true;
      this.done = [...this.done, [{ type: 'move', moves: before.thoughts.map(({ id, x, y }) => ({ id, x, y })) }]]; this.undone = []; this.accept(garden);
      return true;
    });
  }
  read(): Promise<unknown> { return this.work('read', [], async () => { const garden = await this.host.call<Garden>('read', { id: this.saved.id }); if (garden.id === this.saved.id) this.accept(garden); }); }
  write(ids: string[], text: string): Promise<Written | undefined> {
    return this.work('write', ids, () => this.host.call<Written>('write', { id: this.saved.id, ...(ids.length ? { ids } : {}), ...(text ? { text } : {}) }));
  }
  /** Quiet on failure: a memory that does not surface is not an error worth interrupting for. */
  async echoes(thoughtId: string): Promise<Echo[]> {
    try { await this.queue; return (await this.host.call<{ echoes: Echo[] }>('echoes', { id: this.saved.id, thoughtId })).echoes; } catch { return []; }
  }
}
