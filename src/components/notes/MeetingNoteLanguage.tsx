import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Languages } from 'lucide-react';
import { languageName, translationState, type MeetingSession } from '../../lib/meetings';
import { LanguageSelect, MeetingLanguages } from '../MeetingLanguages';

type Props = { session: MeetingSession; language: string; busy: boolean; work: (action: () => Promise<unknown>) => Promise<void>; onLanguage: (language: string) => void };
// Two different questions in one place: read the conversation in another language, or correct the languages it was heard in.
export function MeetingNoteLanguage({ session, language, busy, work, onLanguage }: Props) {
  const [open, setOpen] = useState(false), [spoken, setSpoken] = useState<string[]>([]), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    setSpoken(session.languages?.length ? session.languages : session.spoken?.filter(item => item.share >= .05).map(item => item.language) || []);
    const close = (event: Event) => { if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  const running = language ? translationState(session, language) : undefined;
  const translate = (next: string) => {
    setOpen(false); onLanguage(next);
    if (next && translationState(session, next)?.state !== 'ready') void work(() => window.localflow.meetingCall('translate', { id: session.id, language: next }));
  };
  return <div className="meetingLanguageMenu" ref={root}>
    <button className="meetingButton" aria-expanded={open} onClick={() => setOpen(!open)}><Languages size={15} />{language ? `${languageName(language)}${running?.state === 'running' ? '…' : ''}` : 'Original'}<ChevronDown size={13} /></button>
    {open && <div role="group" aria-label="Language">
      <label><strong>Read in</strong><LanguageSelect label="Read in" empty="Original" value={language} disabled={busy} onChange={translate} /></label>
      {running?.state === 'error' && <p className="meetingProblem">The translation stopped.<button disabled={busy} onClick={() => translate(language)}>Try again</button></p>}
      <hr />
      <strong>Wrong words or language?</strong>
      <p>{session.audioRetained === false ? 'The audio was deleted, so this meeting cannot be transcribed again.' : 'Choose what was spoken and transcribe the recording again.'}</p>
      {session.audioRetained !== false && <><MeetingLanguages value={spoken} disabled={busy} onChange={setSpoken} />
        <button className="meetingPrimary" disabled={busy} onClick={() => { setOpen(false); onLanguage(''); void work(() => window.localflow.meetingCall('set-languages', { id: session.id, languages: spoken, retranscribe: true })); }}>Transcribe again</button></>}
    </div>}
  </div>;
}
