import type { Cell } from '../cell';
import { idleVoice } from '../state';
import type { CoreActions, Recording, VoiceState } from '../types';

const SPOKEN = [
  'I want to go through the plan for next week while it is still fresh.',
  'Prvo moramo da završimo stranicu za povezivanje telefona.',
  'Ana needs an answer by Wednesday, and the price should be in the first line.',
  'И да не заборавим да позовем мајстора за котао.',
  'Everything else can wait until Monday.',
  'その後で少し散歩に行きます。',
];
const wait = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));

/** Hears a new sentence about every two seconds, with a moving level. */
export function fakeVoice(voice: Cell<VoiceState>, recordings: Cell<Recording[]>): Pick<CoreActions, 'startVoice' | 'stopVoice' | 'cancelVoice' | 'onLevel' | 'importAudio' | 'retryRecording' | 'removeRecording'> {
  const listeners = new Set<(level: number) => void>();
  let timers: ReturnType<typeof setInterval>[] = [], started = 0, heard = 0;
  const stop = (): void => { timers.forEach(clearInterval); timers = []; listeners.forEach(listener => listener(0)); };
  const fill = (id: string, text: string): void => {
    const phrases = voice.get().phrases.map(phrase => phrase.id === id ? { ...phrase, text, state: 'done' as const } : phrase);
    voice.patch({ phrases, text: phrases.map(phrase => phrase.text).filter(Boolean).join(' ') });
  };
  const hear = (): void => {
    if (!voice.get().phrases.length && Date.now() - started < 1200) return;
    const id = `phrase-${heard}`, text = SPOKEN[heard++ % SPOKEN.length];
    voice.patch({ phrases: [...voice.get().phrases, { id, state: 'sending' }] });
    setTimeout(() => fill(id, text), 700);
  };
  const add = (recording: Recording): Recording => { recordings.set([recording, ...recordings.get()]); return recording; };
  return {
    async startVoice() {
      if (voice.get().phase !== 'idle') return;
      voice.set({ ...idleVoice, phase: 'starting' }); await wait(250);
      started = Date.now(); voice.patch({ phase: 'listening' });
      timers = [
        setInterval(() => { const t = (Date.now() - started) / 1000, speaking = t % 2.4 < 1.7; const level = speaking ? .45 + .3 * Math.sin(t * 9) * Math.sin(t * 3.1) + Math.random() * .2 : .04 + Math.random() * .04; listeners.forEach(listener => listener(Math.max(0, Math.min(1, level)))); }, 33),
        setInterval(() => voice.patch({ seconds: Math.floor((Date.now() - started) / 1000) }), 250),
        setInterval(hear, 2400),
      ];
    },
    async stopVoice() {
      stop(); voice.patch({ phase: 'finishing' });
      if (!voice.get().phrases.length) hear();
      await wait(900);
      const { text } = voice.get(), recording = add({ id: `recording-${Date.now()}`, createdAt: Date.now(), seconds: Math.round((Date.now() - started) / 1000), text, source: 'voice', state: 'done' });
      voice.set(idleVoice);
      return recording;
    },
    async cancelVoice() { stop(); voice.set(idleVoice); },
    onLevel(listener) { listeners.add(listener); return () => void listeners.delete(listener); },
    async importAudio({ uri, name }) {
      const recording = add({ id: `recording-${Date.now()}`, createdAt: Date.now(), seconds: 34, text: '', title: name, source: 'shared', state: 'transcribing', audio: uri });
      setTimeout(() => recordings.set(recordings.get().map(item => item.id === recording.id ? { ...item, state: 'done', text: `${SPOKEN[2]} ${SPOKEN[1]}` } : item)), 2500);
      return recording;
    },
    async retryRecording(id) {
      const change = (value: Partial<Recording>): void => recordings.set(recordings.get().map(item => item.id === id ? { ...item, error: undefined, ...value } : item));
      change({ state: 'transcribing' }); setTimeout(() => change({ state: 'done', text: SPOKEN[0] }), 1500);
    },
    async removeRecording(id) { recordings.set(recordings.get().filter(item => item.id !== id)); },
  };
}

const hoursAgo = (hours: number): number => Date.now() - hours * 3_600_000;
export const sampleRecordings = (): Recording[] => [
  { id: 'recording-0001', createdAt: hoursAgo(1), seconds: 48, source: 'voice', state: 'done', title: 'Plan for the week', text: `${SPOKEN[0]} ${SPOKEN[2]} ${SPOKEN[4]}` },
  { id: 'recording-0002', createdAt: hoursAgo(2), seconds: 21, source: 'voice', state: 'waiting', text: '' },
  { id: 'recording-0003', createdAt: hoursAgo(5), seconds: 133, source: 'shared', state: 'done', title: 'Voice message from Mila', text: 'Hej, stigla sam. Ključ je kod komšinice na drugom spratu, a cveće sam zalila jutros. Javi se kad krenete.' },
  { id: 'recording-0004', createdAt: hoursAgo(27), seconds: 12, source: 'voice', state: 'failed', text: '', error: 'The computer could not read this recording. Try again.' },
  { id: 'recording-0005', createdAt: hoursAgo(50), seconds: 305, source: 'voice', state: 'done', title: 'Белешка са пута', text: `${SPOKEN[3]} ${SPOKEN[1]}` },
];
