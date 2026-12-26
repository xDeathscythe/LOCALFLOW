import { cell, type Cell } from '../cell';
import { isOffline, sentence } from '../link/errors';
import type { Context } from '../sync/context';
import type { Cleanup, CoreActions, Recording } from '../types';
import type { Transcribe } from './transcribe';

/** `live` is a recording still being spoken. After a crash its file is all there is, so it is sent whole. */
export type Stored = Omit<Recording, 'audio'> & { file: string; mime: string; cleanup: Cleanup; attempt: number; live?: boolean; keep?: boolean };
export type Recordings = Pick<CoreActions, 'importAudio' | 'retryRecording' | 'removeRecording'> & {
  list: Cell<Recording[]>;
  save(recording: Stored): Recording;
  get(id: string): Stored | undefined;
  uri(recording: Stored): string;
  /** Sends the whole file now and stores the outcome. Leaves it waiting when the computer is away. */
  finish(id: string): Promise<Recording>;
  start(): void; work(): Promise<void>;
};
const SILENT = 'No speech was heard in this recording.';

export function createRecordings(ctx: Context, transcribe: Transcribe): Recordings {
  const { db, platform: { files }, settings, link } = ctx, list = cell<Recording[]>([]), running = new Map<string, Promise<Recording>>();
  const uri = (recording: Stored): string => files.path(recording.file, true);
  const show = (recording: Stored): Recording => {
    const { file: _file, mime: _mime, cleanup: _cleanup, attempt: _attempt, live: _live, keep: _keep, ...rest } = recording;
    return { ...rest, audio: files.exists(uri(recording)) ? uri(recording) : undefined };
  };
  const all = (): Stored[] => db.all<{ data: string }>('SELECT data FROM recordings ORDER BY created_at DESC').map(row => JSON.parse(row.data) as Stored);
  const refresh = (): void => list.set(all().filter(item => !item.live).map(show));
  const get = (id: string): Stored | undefined => { const row = db.get<{ data: string }>('SELECT data FROM recordings WHERE id=?', id); return row && JSON.parse(row.data) as Stored; };
  const save = (recording: Stored): Recording => {
    db.run('INSERT OR REPLACE INTO recordings VALUES(?,?,?)', recording.id, recording.createdAt, JSON.stringify(recording));
    // The sound is only needed until its words are safe.
    if (recording.state === 'done' && !recording.keep && !recording.live) files.remove(uri(recording));
    refresh(); return show(recording);
  };

  const finish = (id: string): Promise<Recording> => {
    const known = running.get(id) ?? (async () => {
      const recording = get(id)!;
      if (!files.exists(uri(recording))) return save({ ...recording, state: recording.text ? 'done' : 'failed', error: recording.text ? undefined : 'The sound of this recording is no longer on the phone.' });
      save({ ...recording, state: 'transcribing', error: undefined });
      let next: Partial<Stored>;
      try {
        const { text, duration } = await transcribe(`${id}-${recording.attempt}`, { uri: uri(recording) }, recording);
        next = text.trim() ? { state: 'done', text: text.trim(), seconds: recording.seconds || Math.round(duration ?? 0) } : { state: 'failed', error: SILENT, seconds: recording.seconds || Math.round(duration ?? 0) };
      } catch (error) { next = isOffline(error) ? { state: 'waiting' } : { state: 'failed', error: sentence(error), attempt: recording.attempt + 1 }; }
      const current = get(id);
      return current ? save({ ...current, ...next }) : show({ ...recording, ...next });
    })().finally(() => running.delete(id));
    running.set(id, known);
    return known;
  };
  let working: Promise<void> | undefined;
  const work = (): Promise<void> => working ??= (async () => {
    for (;;) {
      const next = all().reverse().find(item => item.state === 'waiting' && !item.live && !running.has(item.id));
      if (!next || link.state.get().phase !== 'online') return;
      if ((await finish(next.id)).state === 'waiting') return;
    }
  })().finally(() => { working = undefined; });

  return {
    list, save, get, uri, finish, work,
    start() {
      for (const item of all()) if (item.live || item.state === 'transcribing') save({ ...item, live: undefined, state: 'waiting' });
      refresh(); link.onOnline(() => void work());
    },
    async importAudio({ uri: from, mime = '', name }) {
      const id = ctx.newId('sound'), type = name && /\.[A-Za-z0-9]{1,8}$/.exec(name)?.[0].toLowerCase() || '', file = `${id}${type}`;
      await files.copy(from, files.path(file, true));
      const recording = save({ id, createdAt: Date.now(), seconds: 0, text: '', title: name?.slice(0, name.length - type.length) || undefined, source: 'shared', state: 'waiting', file, attempt: 1, cleanup: settings.get().cleanup,
        // The computer reads the kind of sound from the file itself.
        mime: /^(audio|video)\/[\w.+-]+$|^application\/ogg$/i.test(mime) ? mime : 'audio/unknown' });
      void work();
      return recording;
    },
    async retryRecording(id) { const item = get(id); if (!item || item.state === 'transcribing') return; save({ ...item, state: 'waiting', error: undefined }); if (link.state.get().phase === 'online') void finish(id); else link.reconnect(); },
    async removeRecording(id) { const item = get(id); if (!item) return; db.run('DELETE FROM recordings WHERE id=?', id); files.remove(uri(item)); void link.call('transcribe.cancel', { requestId: `${id}-${item.attempt}` }).catch(() => undefined); refresh(); },
  };
}
