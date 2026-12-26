import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { errorText, isRecording, languageName, meetingClock, meetingLength, meetingWork, type MeetingDetail, type MeetingPoint } from '../../lib/meetings';
import { MeetingNoteLanguage } from './MeetingNoteLanguage';
import { MeetingTranscript } from './MeetingTranscript';
import '../../styles/meeting-note.css';

type View = 'summary' | 'transcript' | 'notes';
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
      const next = session ? JSON.stringify([session.processedChunks, session.summaryState, session.state, session.translations, session.spoken, session.noteError]) : '';
      if (next !== previous) { previous = next; clearTimeout(timer); timer = setTimeout(refresh, 150); }
    });
    return () => { live = false; clearTimeout(timer); off(); };
  }, [noteId, revision, visible, language]);
  // A translation that every meeting gets is shown at once.
  const translated = detail?.session.translations;
  useEffect(() => { if (!language && translated) { const ready = Object.keys(translated); if (ready.length === 1) setLanguage(ready[0]); } }, [Boolean(translated)]);
  useEffect(() => { if (editorRequest?.id === noteId) setView('notes'); }, [editorRequest]);
  useEffect(() => { if (blockTarget.startsWith('block-meeting-segment-')) { setTarget(blockTarget.slice('block-meeting-segment-'.length)); setView('transcript'); } }, [blockTarget]);
  const starts = useMemo(() => new Map(detail?.transcript.map(segment => [segment.id, segment.startMs]) || []), [detail?.transcript]);
  if (detail === null) return <>{error && <p className="meetingNoteNotice" role="status">The meeting could not be loaded. Its saved note is below.</p>}{children}</>;
  const work = async (action: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await beforeChange(); await action(); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); }
  };
  if (!detail) return chosen === 'notes' ? children : <div className="meetingNote" aria-busy="true" />;
  const { session, summary } = detail, labels = summary?.labels || {}, recording = isRecording(session), working = meetingWork(session);
  // Until there is a summary the conversation itself is the page.
  const view = chosen || (summary ? 'summary' : 'transcript');
  const select = (next: View) => void work(async () => setView(next));
  const evidence = (ids: string[]) => ids.length > 0 && <button className="meetingSource" title="Go to this part of the conversation" aria-label={`Go to ${meetingClock(starts.get(ids[0]) || 0)} in the transcript`} disabled={busy} onClick={() => { setTarget(''); select('transcript'); setTimeout(() => setTarget(ids[0])); }}>{meetingClock(starts.get(ids[0]) || 0)}</button>;
  const points = (items: MeetingPoint[]) => <ul>{items.map((point, index) => <li key={index}><span dir="auto">{point.text}</span>{evidence(point.evidence)}</li>)}</ul>;
  const sections = [
    ...(summary?.topics?.map(topic => ({ title: topic.title, items: topic.points })) || []),
    ...(!summary?.topics?.length ? [{ title: labels.keyPoints || 'Key points', items: summary?.keyPoints || [] }] : []),
    { title: labels.decisions || 'Decisions', items: summary?.decisions || [] },
    { title: labels.openQuestions || 'Open questions', items: summary?.openQuestions || [] },
    { title: labels.nextSteps || 'Next steps', items: summary?.nextSteps || [] },
  ].filter(section => section.items.length);
  const spoken = session.spoken?.filter(item => item.share >= .02) || [];
  const done = detail.actionStatus.filter(Boolean).length;
  return <div className="meetingNoteView">
    <div className="meetingNote">
      <p className="meetingFacts"><time dateTime={new Date(session.startedAt).toISOString()}>{new Date(session.startedAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time><span>{meetingLength(session.elapsedMs)}</span>{session.application && <span>{session.application}</span>}
        {!!spoken.length && <span>{spoken.map(item => spoken.length > 1 ? `${languageName(item.language)} ${Math.round(item.share * 100)}%` : languageName(item.language)).join(', ')}</span>}</p>
      <div className="meetingBar">
        <nav className="meetingViews" aria-label="Meeting views">
          {(['summary', 'transcript', 'notes'] as const).map(name => <button key={name} aria-pressed={view === name} disabled={busy} onClick={() => select(name)}>{name === 'summary' ? 'Summary' : name === 'transcript' ? 'Transcript' : 'Note'}</button>)}
        </nav>
        {view !== 'notes' && !recording && !!detail.transcript.length && <MeetingNoteLanguage session={session} language={language} busy={busy} work={work} onLanguage={next => { setLanguage(next); if (next) setView('transcript'); }} />}
      </div>
      {(recording || working) && <p className="meetingWork" role="status">{recording ? <><i />Recording now. Text appears here at every pause in the conversation.</> : <><progress max={1} value={working!.progress} />{working!.label}</>}</p>}
      {[error, session.noteError, !working && !summary && session.summaryError, session.failedChunks > 0 && 'Some audio could not be transcribed.'].filter(Boolean).map((message, index) => <p className="meetingProblem" role="alert" key={index}>{message}{!recording && <button disabled={busy} onClick={() => void work(() => window.localflow.meetingCall('retry', { id: session.id }))}>Try again</button>}</p>)}
      {view === 'summary' && <div className="meetingSummary">
        {summary ? <>
          {!!summary.overview.length && <div className="meetingLead">{summary.overview.map((point, index) => <p key={index} dir="auto">{point.text}</p>)}</div>}
          {!!summary.actions.length && <section className="meetingTasks"><h2 dir="auto">{labels.actions || 'Action items'}<small>{done} / {summary.actions.length}</small></h2><ul>{summary.actions.map((action, index) => <li key={index}><label><input type="checkbox" checked={detail.actionStatus[index] || false} disabled={busy || !editable} onChange={event => { const { checked } = event.target; void work(async () => setDetail(await window.localflow.meetingCall<MeetingDetail>('action-check', { id: session.id, index, text: action.text, checked }))); }} /><i><Check size={12} strokeWidth={3} /></i><span dir="auto">{action.text}</span></label>{(action.owner || action.dueDate) && <span className="meetingOwner" dir="auto">{[action.owner, action.dueDate].filter(Boolean).join(', ')}</span>}{evidence(action.evidence)}</li>)}</ul></section>}
          {sections.map((section, index) => <section key={index}><h2 dir="auto">{section.title}</h2>{points(section.items)}</section>)}
        </> : <p className="meetingNothing">{session.summaryState === 'empty' ? 'Nobody spoke in this recording, so there is nothing to summarize.' : 'The summary is written after the meeting. The transcript is already saved.'}</p>}
        {session.preservedEdits && <p className="meetingNothing">Your own changes are kept under Note.</p>}
      </div>}
      {view === 'transcript' && <MeetingTranscript detail={detail} target={target} />}
    </div>
    {view === 'notes' && children}
  </div>;
}
