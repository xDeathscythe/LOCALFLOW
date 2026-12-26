import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { errorText, isRecording, languageName, meetingLength, meetingWork, notePlaces, type MeetingDetail, type MeetingState, type SummaryKind } from '../../lib/meetings';
import { MeetingNoteLanguage } from './MeetingNoteLanguage';
import { MeetingSkills } from './MeetingSkills';
import { MeetingSummary, MeetingSummaryKind } from './MeetingSummary';
import { MeetingTranscript } from './MeetingTranscript';
import '../../styles/meeting-note.css';

type View = 'summary' | 'transcript' | 'notes';
/** Save the audio, and the folder or database the note is filed in. */
function MeetingNoteMenu({ detail, busy, work }: { detail: MeetingDetail; busy: boolean; work: (action: () => Promise<unknown>) => Promise<void> }) {
  const { session } = detail, [open, setOpen] = useState(false), [places, setPlaces] = useState<{ id: string; label: string; kind: string; depth: number }[]>([]), [settings, setSettings] = useState<MeetingState['settings'] | null>(null), [notice, setNotice] = useState(''), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    void notePlaces().then(setPlaces).catch(() => setPlaces([]));
    void window.localflow.meetingCall('status').then(state => setSettings(state.settings)).catch(() => {});
    const close = (event: Event) => { if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  const recording = isRecording(session), audio = session.audioRetained !== false && session.chunkCount > 0 && !recording;
  const name = (place: { id: string; label: string }) => place.id === settings?.folderId ? `${place.label} (meetings folder)` : place.id === settings?.databaseId ? `${place.label} (meetings database)` : place.label;
  return <div className="meetingLanguageMenu" ref={root}>
    <button className="meetingIconButton" aria-label="More for this meeting" title="More" aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal size={17} /></button>
    {open && <div role="group" aria-label="More for this meeting">
      <strong>Audio</strong>
      <p>{audio ? `Both sides in one ${session.imported ? `${session.imported.extension.toUpperCase()} file, as uploaded` : 'WAV file'}.` : recording ? 'The audio can be saved after the meeting.' : 'The audio of this meeting was not kept.'}</p>
      {audio && <button className="meetingButton" disabled={busy} onClick={() => void work(async () => { const saved = await window.localflow.meetingCall<{ path: string } | null>('save-audio', { id: session.id }); setNotice(saved ? 'Saved.' : ''); })}>Save the audio…</button>}
      <hr />
      <label><strong>Filed in</strong>
        <select className="meetingSelect" aria-label="Filed in" value="" disabled={busy || !session.noteId || !places.length} onChange={event => { const parentId = event.target.value; if (parentId) { setOpen(false); void work(() => window.localflow.meetingCall('file-in', { id: session.id, parentId })); } }}>
          <option value="">Move to…</option>
          {places.map(place => <option key={place.id} value={place.id}>{'\u2003'.repeat(Math.min(place.depth, 4))}{name(place)}</option>)}
        </select></label>
      <p>A note in the meetings database gets its date, attendees and series. Set it up in Meeting settings.</p>
      {notice && <p role="status">{notice}</p>}
    </div>}
  </div>;
}

type Props = { noteId: string; revision: unknown; visible: boolean; editable: boolean; blockTarget: string; editorRequest: { id: string; sequence: number } | null; beforeChange: () => Promise<void>; children: ReactNode };
export function MeetingNoteView({ noteId, revision, visible, editable, blockTarget, editorRequest, beforeChange, children }: Props) {
  const [detail, setDetail] = useState<MeetingDetail | null | undefined>(), [chosen, setView] = useState<View | null>(null);
  const [target, setTarget] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [language, setLanguage] = useState('');
  const shown = useRef('');
  shown.current = language;
  useEffect(() => {
    if (!visible) return;
    let live = true, timer: ReturnType<typeof setTimeout>, previous = '';
    const refresh = () => { const wanted = shown.current; void window.localflow.meetingCall<MeetingDetail | null>('read-note', { noteId, language: wanted || undefined }).then(value => { if (live && wanted === shown.current) setDetail(value); }).catch(failure => { if (live) { setError(errorText(failure)); setDetail(current => current || null); } }); };
    refresh();
    const off = window.localflow.onMeetingEvent(event => {
      if (event.type !== 'meeting-state') return;
      const session = event.sessions.find(session => session.noteId === noteId);
      const next = session ? JSON.stringify([session.processedChunks, session.chunkCount, session.summaryState, session.state, session.translations, session.spoken, session.noteError, session.summaryKind, session.speakerState, session.speakerNames, session.speakerMerges]) : '';
      if (next !== previous) { previous = next; clearTimeout(timer); timer = setTimeout(refresh, 150); }
    });
    return () => { live = false; clearTimeout(timer); off(); };
  }, [noteId, revision, visible, language]);
  // A translation that every meeting gets is shown at once.
  const translated = detail?.session.translations;
  useEffect(() => { if (!language && translated) { const ready = Object.keys(translated); if (ready.length === 1) setLanguage(ready[0]); } }, [Boolean(translated)]);
  useEffect(() => { if (editorRequest?.id === noteId) setView('notes'); }, [editorRequest]);
  useEffect(() => { if (blockTarget.startsWith('block-meeting-segment-')) { setTarget(blockTarget.slice('block-meeting-segment-'.length)); setView('transcript'); } }, [blockTarget]);
  if (detail === null) return <>{error && <p className="meetingNoteNotice" role="status">The meeting could not be loaded. Its saved note is below.</p>}{children}</>;
  const work = async (action: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await beforeChange(); await action(); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); }
  };
  if (!detail) return chosen === 'notes' ? children : <div className="meetingNote" aria-busy="true" />;
  const { session, summary } = detail, recording = isRecording(session), working = meetingWork(session);
  // Until there is a summary the conversation itself is the page.
  const view = chosen || (summary ? 'summary' : 'transcript');
  const select = (next: View) => void work(async () => setView(next));
  const jump = (id: string) => { setTarget(''); select('transcript'); setTimeout(() => setTarget(id)); };
  const retry = (kind?: SummaryKind) => void work(() => window.localflow.meetingCall('retry', { id: session.id, ...(kind ? { kind } : {}) }));
  const spoken = session.spoken?.filter(item => item.share >= .02) || [];
  return <div className="meetingNoteView">
    <div className="meetingNote">
      <p className="meetingFacts"><time dateTime={new Date(session.startedAt).toISOString()}>{new Date(session.startedAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time><span>{meetingLength(session.elapsedMs)}</span>{session.application && <span>{session.application}</span>}{session.imported && <span dir="auto">{session.imported.name}</span>}
        {!!session.calendarEvent?.attendees?.length && <span dir="auto">{session.calendarEvent.attendees.slice(0, 4).join(', ')}{session.calendarEvent.attendees.length > 4 ? ` +${session.calendarEvent.attendees.length - 4}` : ''}</span>}
        {!!spoken.length && <span>{spoken.map(item => spoken.length > 1 ? `${languageName(item.language)} ${Math.round(item.share * 100)}%` : languageName(item.language)).join(', ')}</span>}</p>
      <div className="meetingBar">
        <nav className="meetingViews" aria-label="Meeting views">
          {(['summary', 'transcript', 'notes'] as const).map(name => <button key={name} aria-pressed={view === name} disabled={busy} onClick={() => select(name)}>{name === 'summary' ? 'Summary' : name === 'transcript' ? 'Transcript' : 'Note'}</button>)}
        </nav>
        <div className="meetingBarTools">
          {view === 'summary' && !recording && !!detail.transcript.length && <MeetingSummaryKind session={session} busy={busy || !editable || session.summaryState === 'running'} retry={retry} />}
          {view !== 'notes' && !recording && !!detail.transcript.length && <MeetingNoteLanguage session={session} language={language} busy={busy} work={work} onLanguage={next => { setLanguage(next); if (next) setView('transcript'); }} />}
          {view !== 'notes' && editable && <MeetingNoteMenu detail={detail} busy={busy} work={work} />}
        </div>
      </div>
      {(recording || working) && <p className="meetingWork" role="status">{recording ? <><i />Recording now. Text appears here at every pause in the conversation.</> : <><progress max={1} value={working!.progress} />{working!.label}</>}</p>}
      {[error, session.noteError, !working && !summary && session.summaryError, session.failedChunks > 0 && 'Some audio could not be transcribed.', session.agentError && `The agent did not start: ${session.agentError}`].filter(Boolean).map((message, index) => <p className="meetingProblem" role="alert" key={index}>{message}{!recording && <button disabled={busy} onClick={() => retry()}>Try again</button>}</p>)}
      {view !== 'notes' && editable && <MeetingSkills detail={detail} jump={jump} />}
      {view === 'summary' && <div className="meetingSummary">
        <MeetingSummary detail={detail} busy={busy} editable={editable} jump={jump} onCheck={(index, checked) => void work(async () => setDetail(await window.localflow.meetingCall<MeetingDetail>('action-check', { id: session.id, index, text: summary!.actions[index].text, checked })))} />
        {session.preservedEdits && <p className="meetingNothing">Your own changes are kept under Note.</p>}
      </div>}
      {view === 'transcript' && <MeetingTranscript key={session.id} detail={detail} target={target} editable={editable} beforeChange={beforeChange} />}
    </div>
    {view === 'notes' && children}
  </div>;
}
