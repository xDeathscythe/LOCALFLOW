import { isOffline, sentence } from '../link/errors';
import type { SyncState } from '../types';
import type { Context } from './context';
import type { Known } from './push';
import { createPull } from './pull';
import { createPush } from './push';
import { createWorkspace, type Workspace } from './workspace';

export type Engine = { workspace: Workspace; start(): void; kick(): void; sendGardens(): void; idle(): Promise<void>; stop(): void };
export type Neighbours = { activity: { refresh(): Promise<void> }; databases(ids: string[]): void; gardens: { push(): Promise<void>; pull(ids?: string[]): Promise<void> } };

/** One run at a time: local edits out, news in, missing text down. `kick` asks for another round. */
export function createEngine(ctx: Context, neighbours: Neighbours): Engine {
  const { link, sync, server, values } = ctx, known: Known = new Map();
  const isOnline = (): boolean => link.state.get().phase === 'online';
  let wanted = false, running: Promise<void> | undefined, retry: ReturnType<typeof setTimeout> | undefined, stopped = false, listening: AbortController | undefined;

  const workspace: Workspace = createWorkspace(ctx, { changed: () => kick(), wanted: id => pull.page(id) });
  const push = createPush(ctx, workspace, { snapshot: () => pull.snapshot(), known });
  const pull = createPull(ctx, workspace, { known, databases: ids => neighbours.databases(ids), push });

  async function round(): Promise<void> {
    if (!server.revision()) await pull.snapshot();
    await push();
    await pull.changes();
    void neighbours.activity.refresh();
    await pull.download();
  }
  const rest = (): SyncState['phase'] => sync.get().unsent ? 'waiting' : 'idle';
  /** False when the round has to be repeated later. */
  async function run(): Promise<boolean> {
    clearTimeout(retry);
    try {
      while (wanted && !stopped && isOnline()) { wanted = false; sync.patch({ phase: 'syncing' }); await round(); values.set('lastSync', Date.now()); }
      if (link.state.get().error) link.state.patch({ error: undefined });
      workspace.count(); sync.patch({ phase: rest(), done: 0, total: 0, lastSync: values.get<number | undefined>('lastSync', undefined) });
      return true;
    } catch (error) {
      wanted = true; sync.patch({ phase: rest(), done: 0, total: 0 });
      if (!isOffline(error)) link.state.patch({ error: sentence(error) });
      // When the link is down its return starts the next run.
      if (isOnline() && !stopped) retry = setTimeout(kick, isOffline(error) ? 1500 : 10_000);
      return false;
    }
  }
  function kick(): void {
    if (stopped) return;
    wanted = true; workspace.count();
    if (running) return;
    if (!isOnline()) return sync.patch({ phase: rest(), done: 0, total: 0 });
    running = run().then(complete => { running = undefined; if (complete && wanted) kick(); });
  }

  /** Gardens have a line of their own, so they do not wait for a long first sync. */
  function sendGardens(): void {
    const settle = (): void => { workspace.count(); if (!running) sync.patch({ phase: rest() }); };
    settle(); if (isOnline()) void neighbours.gardens.push().then(settle, () => undefined);
  }

  /** News from the computer while the app is in front. */
  async function listen(): Promise<void> {
    listening?.abort(); const mine = listening = new AbortController();
    let after = values.get('eventsCursor', 0);
    while (!mine.signal.aborted && !stopped && isOnline()) {
      try {
        const { value } = await link.call<{ cursor: number; changes: { kind: 'notes' | 'garden'; ids: string[] }[] }>('events', { after }, { timeout: 40_000, signal: mine.signal });
        if (value.cursor !== after) { after = value.cursor; values.set('eventsCursor', after); }
        for (const { kind, ids } of value.changes) if (kind === 'notes') kick(); else void neighbours.gardens.pull(ids.length ? ids : undefined).catch(() => undefined);
      } catch (error) { if (isOffline(error)) return; await new Promise(done => setTimeout(done, 5000)); }
    }
  }

  return {
    workspace, kick, sendGardens,
    start() {
      workspace.refresh(); sync.patch({ lastSync: values.get<number | undefined>('lastSync', undefined) });
      link.state.subscribe(() => { if (!ctx.tree.get().ready) workspace.refresh(); });
      // Nothing is asked for while the phone is in a pocket.
      ctx.platform.onActive(active => { if (!active) listening?.abort(); else if (isOnline()) { kick(); void listen(); } });
      link.onOnline(() => { sync.patch({ phase: 'idle' }); kick(); sendGardens(); void listen(); void neighbours.gardens.pull().catch(() => undefined); });
    },
    async idle() { while (running) await running; },
    stop() { stopped = true; clearTimeout(retry); listening?.abort(); },
  };
}
