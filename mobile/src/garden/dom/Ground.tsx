'use dom';
import { useDOMImperativeHandle, type DOMProps } from 'expo/dom';
import { type Ref, useEffect, useMemo, useRef } from 'react';
import { loadFonts } from '@/editor/dom/fonts';
import { stay } from '@/editor/dom/stay';
import { GardenView } from '~/src/garden/GardenView';
import type { GardenChange, GardenHost } from '~/src/garden/types';
import type { Answer, GroundRef, Signal } from './contract';
import './ground.css';

type Props = {
  id: string; theme: 'night' | 'day'; topInset: number; bottomInset: number; ref?: Ref<GroundRef>; dom?: DOMProps;
  onCall(action: string, value: unknown): Promise<Answer>; onListen(): Promise<Answer>; onSilence(): Promise<void>; onOpenNote(id: string): Promise<void>; onOpenLink(url: string): Promise<void>; onBack(): Promise<void>;
};
loadFonts();
const read = <T,>(answer: Answer): T => { if ('error' in answer) throw new Error(answer.error); return answer.value as T; };

/** The desktop's garden, with the phone's core behind it. */
export default function Ground(props: Props) {
  const { id, theme, topInset, bottomInset, ref } = props, now = useRef(props), changes = useRef(new Set<(change: GardenChange) => void>()), voice = useRef<Parameters<GardenHost['listen']>[0] | null>(null);
  now.current = props;
  useDOMImperativeHandle(ref ?? null, () => ({
    signal: (signal: Signal) => {
      if (signal.kind === 'change') changes.current.forEach(listener => listener(signal.change));
      else if (signal.kind === 'level') voice.current?.onLevel(signal.level);
      else if (signal.kind === 'phrase') voice.current?.onPhrase(signal.id, signal.text, signal.error);
      else voice.current?.onEnd();
    },
  }) as GroundRef, []);
  const host = useMemo<GardenHost>(() => ({
    call: async (action, value) => read(await now.current.onCall(action, value ?? null)),
    onChange: listener => { changes.current.add(listener); return () => { changes.current.delete(listener); }; },
    async listen(events) { voice.current = events; read(await now.current.onListen()); return { stop: () => now.current.onSilence() }; },
    openNote: note => void now.current.onOpenNote(note),
    // ponytail: pictures planted on the computer show their words only; the phone needs an operation that sends a garden's pictures first.
    assetUrl: () => 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=',
  }), []);
  useEffect(() => stay(url => void now.current.onOpenLink(url)), []);
  useEffect(() => { const { style } = document.documentElement; style.setProperty('--inset-top', `${topInset}px`); style.setProperty('--inset-bottom', `${bottomInset}px`); }, [topInset, bottomInset]);
  return <GardenView host={host} theme={theme} id={id} compact back={() => void now.current.onBack()} />;
}
