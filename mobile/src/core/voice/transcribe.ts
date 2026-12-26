import { LinkError } from '../link/errors';
import type { Context } from '../sync/context';
import type { Cleanup } from '../types';

export type Heard = { text: string; duration?: number };
type Reply = { done: false } | { done: true; result: Heard };
export type Sound = { bytes: Uint8Array } | { uri: string };
export type Transcribe = (requestId: string, sound: Sound, options: { mime: string; cleanup: Cleanup; signal?: AbortSignal }) => Promise<Heard>;
const SMALL = 3_000_000, PART = 2_000_000;

/** Sends one recording and waits for its text. Repeating it with the same id continues where it stopped. */
export function createTranscribe({ platform: { files }, link, settings }: Context): Transcribe {
  async function upload(uploadId: string, uri: string, signal?: AbortSignal): Promise<void> {
    const size = files.size(uri), send = async (offset: number, payload?: Uint8Array): Promise<number> => (await link.call<{ received: number }>('upload', { uploadId, offset }, { payload, timeout: 60_000, signal })).value.received;
    let at = await send(0), stuck = 0;
    while (at < size) {
      const next = await send(at, await files.read(uri, at, PART));
      stuck = next > at ? 0 : stuck + 1; at = next;
      if (stuck > 3) throw new LinkError('failed', 'The computer could not take this recording. Try again.');
    }
  }
  return async function transcribe(requestId, sound, { mime, cleanup, signal }) {
    const args = { requestId, mime, language: settings.get().language || undefined, cleanup }, large = 'uri' in sound && files.size(sound.uri) > SMALL;
    const wait = async (): Promise<Reply> => (await link.call<Reply>('transcribe.wait', { requestId }, { timeout: 40_000, signal })).value;
    const send = async (): Promise<Reply> => {
      if (large) {
        // A repeat may find the job running already; then nothing is uploaded again.
        try { return await wait(); } catch (error) { if (!(error instanceof LinkError) || error.code !== 'gone') throw error; }
        await upload(`${requestId}-file`, sound.uri, signal);
        return (await link.call<Reply>('transcribe', { ...args, uploadId: `${requestId}-file` }, { timeout: 40_000, signal })).value;
      }
      const payload = 'bytes' in sound ? sound.bytes : await files.read(sound.uri, 0, files.size(sound.uri));
      return (await link.call<Reply>('transcribe', args, { payload, timeout: 40_000, signal })).value;
    };
    let reply = await send(), again = 0;
    while (!reply.done) {
      try { reply = await wait(); }
      catch (error) { if (!(error instanceof LinkError) || error.code !== 'gone' || ++again > 2) throw error; reply = await send(); }
    }
    return reply.result;
  };
}

const UNSPACED = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;
/** Joins phrases with a space, except in scripts that do not use them. */
export const joinPhrases = (parts: (string | undefined)[]): string => parts.reduce<string>((out, part) => {
  const next = part?.trim(); if (!next) return out;
  return out ? out + (UNSPACED.test(out.at(-1)!) && UNSPACED.test(next[0]) ? '' : ' ') + next : next;
}, '');
