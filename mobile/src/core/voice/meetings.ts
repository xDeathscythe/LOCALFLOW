import { cell, type Cell } from '../cell';
import { isOffline, sentence } from '../link/errors';
import type { RoomRecorder } from '../platform/types';
import type { Context } from '../sync/context';
import type { CoreActions, Meeting, VoiceState } from '../types';

type Saved = Meeting & { hostId: string; format: string; bytes: number; sealed?: boolean; retry: number };
type Reply = { state: 'sending'; received: number } | { state: 'transcribing' | 'failed' | 'ready'; noteId?: string; title?: string; error?: string };
type Controls = Pick<CoreActions, 'startMeeting' | 'pauseMeeting' | 'resumeMeeting' | 'stopMeeting' | 'retryMeeting'>;
const PART = 64000; // Two seconds of PCM, about eight of AAC.
const pending = (m: Meeting) => ['waiting', 'sending', 'transcribing'].includes(m.state);
export const liveMeeting = (m: Meeting) => !pending(m) && m.state !== 'failed' && m.state !== 'ready';

// CAF's data chunk can still say "unknown length" when the battery ran out.
// All phone CAFs are mono 16-bit PCM. The four-byte edit count belongs to the chunk.
function finishCaf(data: Uint8Array, size: number) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 8; i + 12 <= data.length;) {
    if (view.getUint32(i) === 0x64617461) {
      view.setUint32(i + 4, 0); view.setUint32(i + 8, size - i - 12); return;
    }
    if (view.getUint32(i + 4)) break;
    i += 12 + view.getUint32(i + 8);
  }
}

export function createMeetings(ctx: Context, voice: Cell<VoiceState>, sync: () => void) {
  const { values, platform: { room, files }, link } = ctx;
  // An optional key in the existing kv store. Earlier apps leave it untouched.
  const entries = values.get<Saved[]>('roomMeetings', []), list = cell<Meeting[]>([]);
  let current: Saved | undefined, mic: RoomRecorder | undefined, closed = false, working = false;
  let watch: ReturnType<typeof setInterval> | undefined, poll: ReturnType<typeof setTimeout> | undefined;
  let copying: Promise<void> | undefined;
  const publish = () => {
    if (closed) return;
    values.set('roomMeetings', entries);
    list.set(entries.map(item => ({ ...item })));
  };
  const part = (m: Saved, offset: number) => files.path(m.id + '-' + offset + '.part', true);
  const fail = (m: Saved, error: unknown) => { m.state = 'failed'; m.error = sentence(error); publish(); };

  // Native recording never stops for a checkpoint. Advance the journal only after the
  // whole part was written. The native file also covers time when JS was suspended.
  async function checkpoint(m: Saved, final: boolean) {
    const source = room.uri(m.id), end = files.exists(source) ? files.size(source) : 0;
    while (!closed && end - m.bytes >= (final ? 1 : PART)) {
      const length = Math.min(PART, end - m.bytes), data = await files.read(source, m.bytes, length);
      if (data.length !== length) throw new Error('The recording could not be read. Check free space.');
      const path = part(m, m.bytes);
      files.remove(path); await files.append(path, data);
      m.bytes += length; publish();
    }
    if (!final || closed) return;
    if (m.bytes < 64) throw new Error('No audio was saved. Check the microphone and start a new meeting.');
    if (m.format === 'aac') {
      // An interrupted ADTS stream may end halfway through the last AAC frame.
      const recorded = m.bytes;
      let next = 0, header: number[] = [];
      for (let at = 0; at < m.bytes; at += PART) {
        const block = await files.read(part(m, at), 0, Math.min(PART, m.bytes - at));
        for (let i = 0; i < block.length;) {
          if (at + i < next) { i = next - at; continue; }
          header.push(block[i++]);
          if (header.length < 7) continue;
          const length = ((header[3] & 3) << 11) | (header[4] << 3) | (header[5] >> 5);
          if (header[0] !== 255 || (header[1] & 246) !== 240 || length < 7) throw new Error('This AAC recording could not be read.');
          if (next + length > m.bytes) { m.bytes = next; break; }
          next += length; header = [];
        }
      }
      m.bytes = next;
      if (!m.bytes) throw new Error('No complete audio frames were saved.');
      // The last partial frame may have been the only thing in the last file.
      if (Math.ceil(recorded / PART) > Math.ceil(next / PART)) files.remove(part(m, Math.ceil(next / PART) * PART));
    }
    m.sealed = true; m.error = undefined; m.state = 'waiting'; publish();
    files.remove(source);
  }

  async function deliver(m: Saved) {
    if (!m.sealed) await checkpoint(m, true);
    const send = async (offset: number, payload?: Uint8Array) => {
      if (closed || link.pairing()?.hostId !== m.hostId) throw new Error('Reconnect to the computer paired when this meeting started.');
      return (await link.call<Reply>('meeting.upload', {
        requestId: m.id, startedAt: m.startedAt, format: m.format, pageId: m.pageId && ctx.resolve(m.pageId),
        title: m.title, total: m.bytes, retry: m.retry, offset,
      }, { hostId: m.hostId, payload })).value;
    };
    let reply = await send(0);
    while (reply.state === 'sending' && !closed) {
      if (m.state !== 'sending') { m.state = 'sending'; publish(); }
      const offset = reply.received;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset >= m.bytes) throw new Error('Invalid meeting offset.');
      // Combine checkpoints into larger encrypted requests, also resuming in the middle of one.
      const payload = new Uint8Array(Math.min(16 * PART, m.bytes - offset));
      for (let i = 0; i < payload.length;) {
        const start = offset + i, within = start % PART, length = Math.min(PART - within, payload.length - i);
        const header = start < PART && m.format === 'caf';
        const bytes = await files.read(part(m, start - within), header ? 0 : within, header ? within + length : length);
        if (header) finishCaf(bytes, m.bytes);
        const data = header ? bytes.subarray(within) : bytes;
        if (data.length !== length) throw new Error('A saved part is incomplete.');
        payload.set(data, i); i += length;
      }
      reply = await send(offset, payload);
      if (reply.state === 'sending' && reply.received === offset) throw new Error('Your computer could not save the audio.');
    }
    if (closed || reply.state === 'sending') return;
    m.state = reply.state; m.noteId = reply.noteId; m.title = reply.title || m.title; m.error = reply.error; publish();
    if (m.state === 'ready') {
      sync();
      for (let at = 0; at < m.bytes; at += PART) {
        try { files.remove(part(m, at)); } catch { /* The meeting is already safe. */ }
        if (at % (64 * PART) === 0) await new Promise(done => setTimeout(done, 0));
      }
    }
  }

  async function work() {
    if (closed || working || link.state.get().phase !== 'online') return;
    working = true;
    try {
      for (const m of entries.filter(pending)) {
        if (closed || link.state.get().phase !== 'online') break;
        try { await deliver(m); }
        catch (error) {
          if (!isOffline(error)) fail(m, error);
          else { m.state = 'waiting'; publish(); break; }
        }
      }
    } finally {
      working = false; clearTimeout(poll);
      if (!closed && entries.some(pending)) poll = setTimeout(work, 2500);
    }
  }

  function tick() {
    if (!current || !mic || current.state === 'saving') return;
    const m = current;
    let status;
    try { status = mic.status(); } catch { void actions.stopMeeting(); return; }
    m.seconds = Math.max(m.seconds, status.seconds);
    if (!status.canRecord) { void actions.stopMeeting(); return; }
    if (m.state !== 'paused') {
      m.state = status.recording ? 'recording' : 'interrupted';
      // Expo resumes on a system "should resume" event. Some routes only return
      // the session, in which case retry until the microphone is actually back.
      if (!status.recording) {
        const own = mic;
        void own.reactivate().then(() => {
          if (!closed && mic === own && m.state === 'interrupted' && !own.status().recording) own.resume();
        }).catch(() => { /* still in the call */ });
      }
    }
    if (!copying) copying = checkpoint(m, false).catch(() => {
      m.error = 'Could not save a part. Check free space on this phone.'; publish();
    }).finally(() => { copying = undefined; });
    publish();
  }

  const actions: Controls = {
    async startMeeting(pageId) {
      if (current || voice.get().phase !== 'idle') throw new Error('Finish the current recording first.');
      const pairing = link.pairing();
      if (!pairing) throw new Error('Pair this phone with your computer first.');
      const label = pageId && ctx.tree.get().byId.get(ctx.resolve(pageId))?.label;
      const m: Saved = { id: ctx.newId('meeting'), title: label ? 'Meeting · ' + label : 'Room meeting', pageId,
        hostId: pairing.hostId, startedAt: Date.now(), seconds: 0, state: 'starting', format: room.format, bytes: 0, retry: 0 };
      current = m; entries.unshift(m); publish();
      try {
        mic = await room.start(m.id);
        m.state = 'recording'; publish(); watch = setInterval(tick, 1000);
      } catch (error) { entries.shift(); current = undefined; publish(); throw error; }
    },
    pauseMeeting() {
      if (!current || !mic || current.state === 'saving') return;
      mic.pause(); current.state = 'paused'; publish();
    },
    resumeMeeting() {
      if (!current || !mic || current.state !== 'paused') return;
      mic.resume(); current.state = 'recording'; publish();
    },
    async stopMeeting() {
      if (!current || !mic || current.state === 'saving') return;
      const m = current;
      clearInterval(watch); m.state = 'saving'; publish();
      try {
        try { m.seconds = Math.max(m.seconds, mic.status().seconds); }
        catch { /* A system stop may already have released the microphone. */ }
        await mic.stop().catch(() => undefined);
        await copying;
        await checkpoint(m, true);
      } catch (error) { fail(m, error); }
      finally { current = undefined; mic = undefined; void work(); }
    },
    retryMeeting(id) {
      const m = entries.find(item => item.id === id);
      if (!m || !['waiting', 'failed'].includes(m.state)) return;
      m.state = 'waiting'; m.error = undefined; m.retry++; publish();
      if (link.state.get().phase !== 'online') link.reconnect();
      else void work();
    },
  };
  return {
    actions, list, active: () => Boolean(current),
    start() {
      for (const m of entries) if (liveMeeting(m) || pending(m)) m.state = 'waiting';
      publish(); link.onOnline(work);
    },
    close() { closed = true; clearInterval(watch); clearTimeout(poll); },
  };
}
