import { createActivity } from './activity';
import { createAssets } from './assets';
import { cell } from './cell';
import { createDatabases } from './database';
import { createGardens } from './garden';
import { createLink } from './link/client';
import { encode } from './link/frames';
import type { Platform } from './platform/types';
import { defaultSettings, type Store } from './state';
import { createDocuments } from './store/documents';
import { createOutbox } from './store/outbox';
import { createValues, migrate } from './store/schema';
import { createSearch } from './store/search';
import type { Context } from './sync/context';
import { createEngine, type Engine } from './sync/engine';
import { createServerTree } from './sync/server-tree';
import { emptyTree, type Tree } from './tree';
import type { CoreActions, Settings, SyncState } from './types';
import { createMeetings } from './voice/meetings';
import { createListening } from './voice/listen';
import { createRecordings } from './voice/recordings';
import { createTranscribe } from './voice/transcribe';

export type Core = { store: Store; actions: CoreActions; engine: Engine; close(): void };
export function createCore(platform: Platform): Core {
  const db = migrate(platform.database()), values = createValues(db), outbox = createOutbox(db), link = createLink(platform);
  const settings = cell<Settings>({ ...defaultSettings, ...values.get('settings', {}) });
  const aliases = new Map(db.all<{ id: string; real: string }>('SELECT * FROM aliases').map(({ id, real }) => [id, real]));
  const ctx: Context = {
    platform, db, values, outbox, link, settings, documents: createDocuments(db), server: createServerTree(db, values, platform.sha256),
    tree: cell<Tree>(emptyTree), sync: cell<SyncState>({ phase: 'idle', done: 0, total: 0, unsent: 0, conflicts: 0 }),
    aliases, resolve: id => aliases.get(id) ?? id,
    newId: kind => `${kind}-${encode(platform.random(12))}`,
  };
  const activity = createActivity({
    ...ctx, online: () => link.state.get().phase === 'online',
    call: async <T>(hostId: string, op: string, args: object) => (await link.call<T>(op, args, { hostId })).value,
  });
  link.onPairing(pair => activity.select(pair?.hostId ?? ''));
  const databases = createDatabases(ctx), gardens = createGardens(ctx, () => engine.sendGardens());
  const engine = createEngine(ctx, { activity, databases: databases.changed, gardens });
  const transcribe = createTranscribe(ctx), recordings = createRecordings(ctx, transcribe), listening = createListening(ctx, recordings, transcribe);
  const meetings = createMeetings(ctx, listening.voice, engine.kick);
  const { workspace } = engine;
  let keyboard = '';
  // The Android voice keyboard is a program of its own and keeps a copy of what it needs.
  const shareWithKeyboard = (): void => {
    const pairing = link.pairing(), next = pairing && { deviceId: pairing.deviceId, hostId: pairing.hostId, hostKey: pairing.hostKey, privateKey: pairing.privateKey, endpoints: pairing.endpoints, computer: pairing.name, language: settings.get().language, cleanup: settings.get().cleanup };
    if (JSON.stringify(next) === keyboard) return;
    keyboard = JSON.stringify(next); platform.keyboard(next);
  };
  settings.subscribe(() => { values.set('settings', settings.get()); shareWithKeyboard(); });
  link.onPairing(pairing => {
    shareWithKeyboard();
    if (!pairing || pairing.hostId === values.get('hostId', pairing.hostId)) return values.set('hostId', pairing?.hostId ?? values.get('hostId', null));
    // Another computer has other pages. Everything it already sent stays there; unsent words are sent to the new one.
    values.set('hostId', pairing.hostId); values.set('cursor', 0); values.set('eventsCursor', 0); values.set('trash', []); ctx.server.setRevision('');
  });
  link.onOnline(() => {
    databases.resume(); databases.changed();
    void link.call<{ speech?: { model?: string }; ai?: boolean }>('status').then(({ value }) => link.state.patch({ model: value.speech?.model, ai: Boolean(value.ai) })).catch(() => undefined);
  });

  let started: Promise<void> | undefined;
  const store: Store = {
    link: link.state, sync: ctx.sync, settings, tree: ctx.tree, voice: listening.voice, meetings: meetings.list, recordings: recordings.list, trash: workspace.trash,
    page: workspace.page, search: createSearch(ctx, ctx.tree), database: databases.open, resolve: ctx.resolve,
  };
  const actions: CoreActions = {
    activity,
    start: () => started ??= (async () => { meetings.start(); recordings.start(); engine.start(); await link.restore(); shareWithKeyboard(); workspace.refresh(); })(),
    pair: link.pair, unpair: link.unpair, reconnect: link.reconnect,
    setSettings: patch => settings.patch(patch),
    createPage: workspace.createPage, savePage: workspace.savePage, appendToPage: workspace.appendToPage, renameNode: workspace.renameNode, moveNode: workspace.moveNode,
    removeNode: workspace.removeNode, restoreNode: workspace.restoreNode, resolveConflict: workspace.resolveConflict,
    ...createAssets(ctx),
    ...meetings.actions,
    async startVoice(options) {
      if (meetings.active()) throw new Error('Finish the room meeting before dictating.');
      await listening.startVoice(options);
    },
    stopVoice: listening.stopVoice, cancelVoice: listening.cancelVoice, onLevel: listening.onLevel,
    importAudio: recordings.importAudio, retryRecording: recordings.retryRecording, removeRecording: recordings.removeRecording,
    editLayout: databases.editLayout, resolveLayout: databases.resolveLayout, convertProperty: databases.convertProperty,
    patchRow: databases.patchRow, addRow: databases.addRow, garden: gardens.garden, onGarden: gardens.onGarden,
  };
  return { store, actions, engine, close() { meetings.close(); engine.stop(); link.close(); } };
}
