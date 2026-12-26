import { createPhraseSplitter, phraseToWav } from '~/src/lib/phrases.mjs';
import { cell, type Cell } from '../cell';
import { createLimit } from '../limit';
import { isOffline, sentence } from '../link/errors';
import type { Microphone } from '../platform/types';
import { idleVoice } from '../state';
import type { Context } from '../sync/context';
import type { CoreActions, Phrase, Recording, VoiceState } from '../types';
import { createLevels } from './levels';
import type { Recordings, Stored } from './recordings';
import { joinPhrases, type Transcribe } from './transcribe';

const AT_ONCE = 2, HELD = 12_000_000, PATIENCE = 120_000;
type Take = {
  recording: Stored; microphone?: Microphone; splitter?: ReturnType<typeof createPhraseSplitter>; rate: number; samples: number;
  results: Promise<boolean>[]; held: number; ending: AbortController; cancelled: AbortController;
};
export type Listening = Pick<CoreActions, 'startVoice' | 'stopVoice' | 'cancelVoice' | 'onLevel'> & { voice: Cell<VoiceState> };

/** Records, cuts at every pause and has each phrase transcribed while the owner keeps talking. */
export function createListening(ctx: Context, recordings: Recordings, transcribe: Transcribe): Listening {
  const { platform, link, settings } = ctx, voice = cell<VoiceState>(idleVoice), levels = createLevels();
  let take: Take | undefined, ended: Promise<Recording> | undefined;

  const turn = createLimit(AT_ONCE);
  const mark = (own: Take, id: string, change: Partial<Phrase>): void => {
    if (take !== own) return;
    const phrases = voice.get().phrases.map(phrase => phrase.id === id ? { ...phrase, ...change } : phrase);
    voice.patch({ phrases, text: joinPhrases(phrases.map(phrase => phrase.text)) });
  };
  const backOnline = (stop: AbortSignal): Promise<void> => new Promise(resolve => {
    const check = (): void => { if (stop.aborted || link.state.get().phase === 'online') { leave(); stop.removeEventListener('abort', check); resolve(); } };
    const leave = link.state.subscribe(check); stop.addEventListener('abort', check); check();
  });

  /** True when the phrase has its text. Everything else is covered by the file of the whole recording. */
  async function deliver(own: Take, id: string, bytes: Uint8Array): Promise<boolean> {
    own.held += bytes.length;
    try {
      for (let failures = 0; !own.cancelled.signal.aborted;) {
        try {
          const { text } = await turn(() => transcribe(id, { bytes }, { mime: 'audio/wav', cleanup: 'none', signal: own.cancelled.signal }));
          mark(own, id, { state: 'done', text }); return true;
        } catch (error) {
          if (!isOffline(error)) { if (++failures < 3 && !own.cancelled.signal.aborted) continue; mark(own, id, { state: 'failed' }); return false; }
          mark(own, id, { state: 'waiting' });
          if (own.ending.signal.aborted || own.held > HELD) return false;
          await backOnline(own.ending.signal);
          if (own.ending.signal.aborted && link.state.get().phase !== 'online') return false;
          mark(own, id, { state: 'sending' });
        }
      }
      return false;
    } finally { own.held -= bytes.length; }
  }

  function hear(own: Take, samples: Float32Array, rate: number): void {
    if (take !== own) return;
    if (!own.splitter) {
      own.rate = rate;
      own.splitter = createPhraseSplitter({ sampleRate: rate, onLevel: levels.push, onPhrase: (phrase: Float32Array) => {
        const id = `${own.recording.id}-p${own.results.length + 1}`;
        voice.patch({ phrases: [...voice.get().phrases, { id, state: 'sending' }] });
        own.results.push(deliver(own, id, new Uint8Array(phraseToWav(phrase, rate))));
      } });
    }
    own.samples += samples.length; own.splitter.push(samples);
    const seconds = Math.floor(own.samples / own.rate); if (seconds !== voice.get().seconds) voice.patch({ seconds });
  }

  async function finish(own: Take, error?: string): Promise<Recording> {
    voice.patch({ phase: 'finishing' }); levels.stop(); own.ending.abort();
    await own.microphone?.stop().catch(() => undefined);
    own.splitter?.flush();
    const seconds = Math.round(own.samples / (own.rate || 1)), timeout = new Promise<undefined>(resolve => setTimeout(resolve, PATIENCE));
    const results = await Promise.race([Promise.all(own.results), timeout]), complete = Boolean(results?.length && results.every(Boolean));
    const { text } = voice.get(), { cleanup } = own.recording, done: Stored = { ...own.recording, live: undefined, seconds, text };
    let result: Recording;
    if (!own.samples) { await recordings.removeRecording(own.recording.id); result = { id: done.id, createdAt: done.createdAt, seconds, text, source: 'voice', state: 'failed', error: error ?? 'Nothing was recorded.' }; }
    else if (complete && (cleanup === 'none' || !text)) result = recordings.save(text ? { ...done, state: 'done' } : { ...done, state: 'failed', error: 'No speech was heard in this recording.' });
    else {
      // Cleanup, a phrase that failed, or speech too quiet to cut: the computer gets the whole recording.
      result = recordings.save({ ...done, state: 'waiting' });
      // A computer that is this slow goes on without the owner watching.
      if (!results) { own.cancelled.abort(); void recordings.work(); }
      else if (link.state.get().phase === 'online') result = await recordings.finish(own.recording.id);
      // The words are never lost because their cleanup failed.
      if (complete && result.state === 'failed') result = recordings.save({ ...recordings.get(own.recording.id)!, state: 'done', text, error: undefined });
    }
    if (take === own) { take = undefined; voice.set({ ...idleVoice, error }); }
    return result;
  }

  return {
    voice, onLevel: levels.onLevel,
    async startVoice({ keepAudio } = {}) {
      if (take) return;
      const id = ctx.newId('voice'), recording: Stored = { id, createdAt: Date.now(), seconds: 0, text: '', source: 'voice', state: 'transcribing', file: `${id}.wav`, mime: 'audio/wav', cleanup: settings.get().cleanup, attempt: 1, live: true, keep: keepAudio };
      const own: Take = take = { recording, rate: 0, samples: 0, results: [], held: 0, ending: new AbortController(), cancelled: new AbortController() };
      ended = undefined; voice.set({ ...idleVoice, phase: 'starting' }); recordings.save(recording);
      try {
        const microphone = await platform.microphone(recordings.uri(recording), {
          samples: (samples, rate) => hear(own, samples, rate),
          lost: () => { if (take === own && !ended) ended = finish(own, 'Recording stopped because another app or a call took the microphone. What you said is saved in Recordings.'); },
        });
        own.microphone = microphone;
        if (own.ending.signal.aborted) { await microphone.stop(); platform.files.remove(microphone.uri); return; }
        levels.start(); voice.patch({ phase: 'listening' });
      } catch (error) {
        await recordings.removeRecording(id);
        if (take === own) { take = undefined; voice.set({ ...idleVoice, error: sentence(error) }); }
        throw error;
      }
    },
    stopVoice() {
      if (take && !ended) ended = finish(take);
      return ended ?? Promise.reject(new Error('Nothing is being recorded.'));
    },
    async cancelVoice() {
      const own = take, { phrases } = voice.get(); if (!own || ended) return;
      take = undefined; levels.stop(); own.cancelled.abort(); own.ending.abort(); voice.set(idleVoice);
      await own.microphone?.stop().catch(() => undefined);
      for (const { id, state } of phrases) if (state === 'sending') void link.call('transcribe.cancel', { requestId: id }).catch(() => undefined);
      await recordings.removeRecording(own.recording.id);
    },
  };
}
