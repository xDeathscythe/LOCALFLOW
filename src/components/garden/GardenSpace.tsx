import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { GardenView } from '../../garden/GardenView';
import type { GardenTheme } from '../../garden/rake';
import type { GardenChange, GardenHost } from '../../garden/types';
import { assetUrl } from '../../lib/asset-url';
import { startWindowDrag, windowControl } from '../../lib/desktop';
import type { PolishOptions } from '../../types';
import { openPhraseMicrophone } from './microphone';

const AS_SPOKEN: PolishOptions = { cleanup: false, cleanupLevel: 'none', removeFillers: false, punctuation: false, logicalCorrection: false };
const currentTheme = (): GardenTheme => (document.documentElement.dataset.theme || 'dark') as GardenTheme;
const message = (error: unknown): string => error instanceof Error ? error.message : String(error);

interface GardenSpaceProps { visible: boolean; claimMicrophone: () => boolean; releaseMicrophone: () => void; openNote: (id: string) => void; openChat: () => void }

export function GardenSpace({ visible, claimMicrophone, releaseMicrophone, openNote, openChat }: GardenSpaceProps) {
  const [theme, setTheme] = useState(currentTheme), [opened, setOpened] = useState(visible);
  const shell = useRef({ claimMicrophone, releaseMicrophone, openNote }); shell.current = { claimMicrophone, releaseMicrophone, openNote };
  const section = useRef<HTMLElement>(null), recording = useRef<{ stop(): Promise<void>; onEnd(): void } | null>(null);
  useEffect(() => { if (visible) setOpened(true); else { recording.current?.onEnd(); void recording.current?.stop(); } }, [visible]);
  // Space talks at once, without a click into the garden first.
  useEffect(() => { if (visible && opened) section.current?.querySelector<HTMLElement>('.garden')?.focus({ preventScroll: true }); }, [visible, opened]);
  useEffect(() => { const observer = new MutationObserver(() => setTheme(currentTheme())); observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => observer.disconnect(); }, []);
  const host = useMemo<GardenHost>(() => ({
    call: <T,>(action: string, value?: unknown) => window.localflow.gardenCall<T>(action, value),
    onChange: listener => window.localflow.onGardenState(value => listener(value as GardenChange)),
    async listen({ onLevel, onPhrase, onEnd }) {
      if (!shell.current.claimMicrophone()) throw new Error('The microphone is in use. Finish the current recording first.');
      try {
        // Phrases are written down one at a time, so they arrive in the order they were spoken.
        let queue = Promise.resolve();
        const microphone = await openPhraseMicrophone({ onLevel, onPhrase: wav => {
          const id = crypto.randomUUID(); onPhrase(id);
          queue = queue.then(async () => {
            try {
              const path = await window.localflow.saveAudioBuffer({ buffer: wav, extension: '.wav' });
              onPhrase(id, (await window.localflow.transcribeFile({ path, options: AS_SPOKEN, requestId: `garden-${id}`, discard: true })).rawText);
            } catch (error) { onPhrase(id, undefined, `These words were not written down. ${message(error)}`); }
          });
        } });
        const session = { onEnd, async stop() { if (recording.current !== session) return; recording.current = null; try { await microphone.stop(); } finally { shell.current.releaseMicrophone(); } } };
        recording.current = session;
        return session;
      } catch (error) { shell.current.releaseMicrophone(); throw error instanceof DOMException ? new Error('LocalFlow cannot use the microphone. Check that one is connected and allowed in the system settings.') : error; }
    },
    openNote: id => shell.current.openNote(id),
    assetUrl: url => assetUrl(url) ?? url,
    uploadImages: async files => window.localflow.notesUploadAssets(await Promise.all(files.map(async file => ({ name: file.name || 'image.png', data: new Uint8Array(await file.arrayBuffer()) })))),
  }), []);
  return <section className="gardenSpace" ref={section} hidden={!visible}>
    {opened && <GardenView host={host} theme={theme} titleBar={{ onPointerDown: startWindowDrag, onDoubleClick: () => void windowControl('maximize') }} actions={<button type="button" onClick={openChat} aria-label="Open Stormy" title="Open Stormy"><MessageCircle size={16} /></button>} />}
  </section>;
}
