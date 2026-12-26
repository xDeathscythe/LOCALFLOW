import { useCallback, useEffect, useRef } from 'react';
import { cancelVoice, onLevel, type Phrase, removeRecording, startVoice, stopVoice, useVoice } from '@/core';
import { feel } from '@/ui/feel';
import { showToast } from '@/ui/toast';
import type { Signal } from './dom/contract';

const LOST = 'These words were not written down. They are in Recordings.';
/** Sends the core's phrases into the garden while someone talks. */
export function useSpeech(signal: (signal: Signal) => void) {
  const voice = useVoice(), live = useRef(false), told = useRef(new Map<string, Phrase['state']>()), heard = useRef<Phrase[]>([]);
  const tell = useCallback((phrase: Phrase) => {
    const before = told.current.get(phrase.id);
    if (before === undefined) signal({ kind: 'phrase', id: phrase.id });
    if (before === 'done' || phrase.state === before) return;
    told.current.set(phrase.id, phrase.state);
    if (phrase.state === 'done') { feel(); signal({ kind: 'phrase', id: phrase.id, text: phrase.text ?? '' }); }
  }, [signal]);
  useEffect(() => { if (live.current) { heard.current = voice.phrases; voice.phrases.forEach(tell); } }, [voice.phrases, tell]);
  // What never became words leaves the sand, and stays in Recordings.
  const settle = useCallback((text = '') => {
    const missing = heard.current.filter(phrase => told.current.get(phrase.id) !== 'done'), last = heard.current.findLast(phrase => phrase.state === 'done')?.text ?? '', at = text.lastIndexOf(last);
    const rest = missing.length === 1 && missing[0] === heard.current.at(-1) && at >= 0 ? text.slice(at + last.length).trim() : '';
    missing.forEach(phrase => signal(rest ? { kind: 'phrase', id: phrase.id, text: rest } : { kind: 'phrase', id: phrase.id, error: LOST }));
    live.current = false; heard.current = []; told.current.clear();
    return !missing.length || Boolean(rest);
  }, [signal]);
  useEffect(() => onLevel(level => { if (live.current) signal({ kind: 'level', level }); }), [signal]);
  // A call or another app can take the microphone; the core then ends the recording by itself.
  useEffect(() => { if (live.current && voice.phase === 'idle' && voice.error) { settle(); signal({ kind: 'end' }); showToast(voice.error); } }, [voice.phase, voice.error, settle, signal]);

  const listen = useCallback(async () => {
    live.current = true; feel();
    try { await startVoice(); } catch (error) { live.current = false; await cancelVoice().catch(() => undefined); throw error; }
  }, []);
  const silence = useCallback(async () => {
    if (!live.current) return;
    feel();
    const recording = await stopVoice();
    if (settle(recording.text) && recording.state === 'done') await removeRecording(recording.id);
  }, [settle]);
  // Leaving keeps what was said as a recording.
  useEffect(() => () => { if (live.current) { live.current = false; void stopVoice().catch(() => undefined); } }, []);
  return { listen, silence };
}
