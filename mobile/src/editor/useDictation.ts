import { useEffect, useRef, useState } from 'react';
import { cancelVoice, type Phrase, startVoice, stopVoice, useVoice } from '@/core';
import { feel } from '@/ui/feel';
import { showError, showToast } from '@/ui/toast';
import type { Command } from './contract';

/** Sends phrases to the page as they become text. The page decides where they land. */
export function useDictation(run: (command: Command) => void) {
  const voice = useVoice(), [on, setOn] = useState(false), heard = useRef<Phrase[]>([]), live = useRef(false);
  const landed = voice.phrases.filter(phrase => phrase.state === 'done').length;

  useEffect(() => { if (on && voice.phrases.length) { heard.current = voice.phrases; run({ do: 'hear', phrases: voice.phrases }); } }, [on, voice.phrases, run]);
  useEffect(() => { if (on && landed) feel(); }, [on, landed]);

  const end = (phrases: Phrase[]) => { if (!live.current) return; live.current = false; run({ do: 'heard', phrases }); setOn(false); };
  // A call or another app can take the microphone; the core then ends the recording by itself.
  useEffect(() => { if (live.current && voice.phase === 'idle' && voice.error) { end(heard.current); showToast(voice.error); } }, [voice.phase, voice.error]);

  const start = async () => {
    heard.current = []; live.current = true; setOn(true); feel(); run({ do: 'listen' });
    try { await startVoice(); } catch (error) { end([]); await cancelVoice().catch(() => undefined); showError(error); }
  };
  const stop = async () => {
    feel();
    try {
      const { text, state, error } = await stopVoice(), phrases = heard.current, missing = phrases.filter(phrase => phrase.state !== 'done');
      // The last phrase can finish in the same moment as the recording. Then its words are the end of the recording's text.
      const before = phrases.findLast(phrase => phrase.state === 'done')?.text ?? '', at = text.lastIndexOf(before), rest = missing.length === 1 && missing[0] === phrases.at(-1) && at >= 0 ? text.slice(at + before.length).trim() : '';
      end(rest ? phrases.map(phrase => phrase === missing[0] ? { ...phrase, text: rest, state: 'done' } : phrase) : phrases);
      if (state === 'waiting') showToast('Your computer is not reachable. The rest will appear in Recordings.');
      else if (missing.length && !rest) showToast(error ?? 'Some words could not be written down. They are in Recordings.');
      else if (!text.trim()) showToast('No speech was heard.');
    } catch (error) { end(heard.current); showError(error); }
  };
  // Leaving the page keeps what was said as a recording.
  useEffect(() => () => { if (live.current) { live.current = false; void stopVoice().catch(() => undefined); } }, []);
  return { on, free: voice.phase === 'idle', start, stop };
}
