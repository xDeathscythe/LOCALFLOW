import { useEffect, useRef, useState } from 'react';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { AudioLines, ChevronDown, ExternalLink, Link2, Mic, MicOff, MoreHorizontal, Pause, Play, Unlink } from 'lucide-react';
import { errorText, isRecording, meetingLength, meetingWork, useMeetingClock, useMeetings, type MeetingDetail, type MeetingSession, type MeetingSources, type SummaryKind } from '../../lib/meetings';
import { MeetingConsent } from '../MeetingConsent';
import { MeetingIcon } from '../MeetingIcon';
import { MeetingPermissions } from '../MeetingStart';
import { bridgeOf } from './blocks/bridge';
import { usePage } from './blocks/pages';
import { MeetingSkills } from './MeetingSkills';
import { MeetingSummary, MeetingSummaryKind } from './MeetingSummary';
import { MeetingTranscript } from './MeetingTranscript';
import '../../styles/meeting-note.css';

type Tab = 'summary' | 'notes' | 'transcript';
function Clock({ session }: { session: MeetingSession }) { return <time>{useMeetingClock(session)}</time>; }
const stateText = (session: MeetingSession) => session.state === 'paused' ? 'Paused' : session.state === 'stopping' ? 'Saving' : session.state === 'starting' ? 'Starting' : session.callEnded ? 'The call has ended' : 'Transcribing';

/** Before a meeting is linked: start one now, or show one that exists. */
function Empty({ title, editable, onLinked }: { title: string; editable: boolean; onLinked: (id: string) => void }) {
  const { state, busy, error, run } = useMeetings();
  const [sources, setSources] = useState<MeetingSources | null>(null), [processId, setProcessId] = useState('system'), [problem, setProblem] = useState('');
  const refresh = async () => { try { const next = await window.localflow.meetingCall<MeetingSources>('sources'); setSources(next); setProcessId(current => current === 'system' && next.candidates.length === 1 ? String(next.candidates[0].processId) : current); } catch (failure) { setProblem(errorText(failure)); } };
  useEffect(() => { if (editable) void refresh(); }, [editable]);
  const offer = state?.offer, active = state?.active;
  const applications = [...new Map([...(sources?.sessions || []), ...(offer?.processId ? [{ processId: offer.processId, application: offer.application || 'Call' }] : [])].map(item => [item.processId, item.application])).entries()];
  const application = applications.find(([id]) => String(id) === processId)?.[1];
  // The recorder starts first; the meeting note and this block follow once it records.
  const start = async () => {
    const value = { processId: processId === 'system' ? 0 : Number(processId), loopbackMode: processId === 'system' ? 'system' : 'process', application, title: offer?.title || title };
    const next = await run<{ active: MeetingSession | null }>(offer ? 'accept' : 'start', value);
    if (next?.active) onLinked(next.active.id);
  };
  const earlier = (state?.sessions || []).filter(session => session.id !== active?.id).slice(0, 30);
  if (!editable) return <p className="meetingNothing">No meeting is linked to this block.</p>;
  return <div className="meetingBlockStart" data-meeting-ui>
    {sources && <MeetingPermissions sources={sources} refresh={refresh} />}
    <p>{offer ? (offer.application ? `${offer.application} is in a call.` : 'A meeting is starting.') : 'Transcribe the call here. Type your own notes below while it runs; the summary reads them too.'}</p>
    <div className="meetingStartRow">
      {active ? <button className="meetingPrimary" disabled={busy} onClick={() => onLinked(active.id)}><MeetingIcon size={16} />Show the meeting that is recording</button> : <>
        <label className="meetingPick"><AudioLines size={15} /><span>{application || 'All computer audio'}</span><ChevronDown size={13} />
          <select value={processId} aria-label="Call audio" onFocus={() => void refresh()} onChange={event => setProcessId(event.target.value)}><option value="system">All computer audio</option>{sources?.processLoopback !== false && applications.map(([id, name]) => <option key={id} value={id}>{name || `Application ${id}`}</option>)}</select></label>
        <button className="meetingPrimary" disabled={busy || !state || sources?.supported === false} onClick={() => void start()}><MeetingIcon size={16} />Start transcribing</button></>}
      {!!earlier.length && <label className="meetingPick"><Link2 size={15} /><span>Link a meeting</span><ChevronDown size={13} />
        <select value="" aria-label="Link a meeting" onChange={event => { if (event.target.value) onLinked(event.target.value); }}><option value="">Choose a meeting</option>{earlier.map(session => <option key={session.id} value={session.id}>{session.title} · {new Date(session.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</option>)}</select></label>}
      <MeetingConsent text={state?.consent} />
    </div>
    {[error, problem, ...(sources?.warnings || [])].filter(Boolean).map((message, index) => <p className="meetingProblem" role="alert" key={index}>{message}</p>)}
  </div>;
}

/** The node view of a meeting block (blocks/meeting.tsx). The blocks inside it are the user's notes; they stay in the page. */
export function MeetingBlockView({ editor, node, getPos, updateAttributes }: NodeViewProps) {
  const id = node.attrs.meetingId as string | null, editable = editor.isEditable, pageId = bridgeOf(editor).noteId;
  const page = usePage(pageId), { state, busy, run } = useMeetings();
  const session = id ? state?.sessions.find(item => item.id === id) || (state?.active?.id === id ? state.active : undefined) : undefined;
  const [detail, setDetail] = useState<MeetingDetail | null>(null), [chosen, setTab] = useState<Tab | null>(null), [target, setTarget] = useState(''), [menu, setMenu] = useState(false), [error, setError] = useState('');
  const pushed = useRef<string | null>(null), root = useRef<HTMLDivElement>(null);
  const key = session ? JSON.stringify([session.processedChunks, session.chunkCount, session.summaryState, session.state, session.summaryKind, session.speakerState, session.speakerNames, session.speakerMerges]) : '';
  useEffect(() => {
    if (!id || !session) { setDetail(null); return; }
    let live = true; const timer = setTimeout(() => void window.localflow.meetingCall<MeetingDetail>('read', { id }).then(value => { if (live) { setDetail(value); pushed.current ??= value.typedNotes || ''; } }).catch(failure => { if (live) setError(errorText(failure)); }), 120);
    return () => { live = false; clearTimeout(timer); };
  }, [id, key]);
  // What is typed into the block reaches the meeting, so that the summary reads it.
  const notes = editable && id && session ? editor.markdown?.serialize({ type: 'doc', content: node.content.toJSON() }).trim() || '' : null;
  useEffect(() => {
    if (notes === null || !id || pushed.current === null || notes === pushed.current) return;
    const timer = setTimeout(() => { pushed.current = notes; void window.localflow.meetingCall('typed-notes', { id, text: notes.slice(0, 20_000), pageId }).catch(failure => setError(errorText(failure))); }, 900);
    return () => clearTimeout(timer);
  }, [notes, id, Boolean(detail)]);
  useEffect(() => {
    if (!menu) return;
    const close = (event: Event) => { if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setMenu(false); };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, [menu]);
  const link = (meetingId: string) => { updateAttributes({ meetingId }); setTab(null); pushed.current = null; void window.localflow.meetingCall('link', { id: meetingId, pageId }).catch(failure => setError(errorText(failure))); };
  const recording = session ? isRecording(session) : false, working = session ? meetingWork(session) : null, summary = detail?.summary;
  const tab: Tab = chosen || (recording || !summary ? 'notes' : 'summary');
  // A summary that has just been written is shown once; the user's choice of tab counts again from there.
  const written = summary ? `${id}:${session?.summaryState}` : '';
  useEffect(() => { if (written && session?.summaryState === 'ready') setTab(null); }, [written]);
  const jump = (segment: string) => { setTab('transcript'); setTarget(''); setTimeout(() => setTarget(segment)); };
  const add = (markdown: string) => {
    const at = getPos(); if (typeof at !== 'number') return;
    const current = editor.state.doc.nodeAt(at); if (current?.type.name !== 'meetingBlock') return;
    const content = editor.markdown?.parse(markdown).content || [];
    editor.chain().insertContentAt(at + current.nodeSize - 1, content).run(); setTab('notes');
  };
  const control = (method: string, value?: object) => void run(method, value);
  const retry = (kind?: SummaryKind) => void run('retry', { id, ...(kind ? { kind } : {}) });
  return <NodeViewWrapper className="meetingBlock" data-tab={tab} data-linked={Boolean(session)}>
    <header contentEditable={false} data-meeting-ui ref={root}>
      <MeetingIcon size={17} />
      <div><strong dir="auto">{session?.title || 'Meeting notes'}</strong>
        {session && <small>{recording ? <><i className="meetingBlockLight" data-state={session.state} />{stateText(session)} · <Clock session={session} /></> : working ? working.label : `${new Date(session.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${meetingLength(session.elapsedMs)}`}</small>}</div>
      {session && recording && editable && <span className="meetingBlockControls">
        {session.state === 'paused' ? <button className="meetingButton" disabled={busy} onClick={() => control('resume')}><Play size={14} />Resume</button> : <button className="meetingIconButton" title="Pause" aria-label="Pause" disabled={busy || session.state !== 'recording'} onClick={() => control('pause')}><Pause size={15} /></button>}
        <button className="meetingIconButton" aria-pressed={session.muted} title={session.muted ? 'Unmute' : 'Mute me'} aria-label={session.muted ? 'Unmute' : 'Mute me'} disabled={busy} onClick={() => control('mute', { muted: !session.muted })}>{session.muted ? <MicOff size={15} /> : <Mic size={15} />}</button>
        <MeetingConsent text={state?.consent} label="Notice" />
        <button className="meetingPrimary" disabled={busy || session.state === 'stopping'} onClick={() => control('stop')}>Finish</button></span>}
      {id && <span className="meetingLanguageMenu"><button className="meetingIconButton" aria-label="Meeting block options" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={16} /></button>
        {menu && <div role="menu" aria-label="Meeting block options">
          {session?.noteId && <button role="menuitem" className="meetingButton" onClick={() => { setMenu(false); control('open-note', { id }); }}><ExternalLink size={14} />Open the meeting page</button>}
          {editable && <button role="menuitem" className="meetingButton" onClick={() => { setMenu(false); updateAttributes({ meetingId: null }); }}><Unlink size={14} />Unlink the meeting</button>}
          <p>Unlinking keeps your notes in this block and the meeting on the Meetings page.</p>
        </div>}</span>}
    </header>
    {id && !session && state && <p className="meetingNothing" contentEditable={false}>This meeting is not on this computer, or it was deleted. Your notes below stay in the page.</p>}
    {!id && <div contentEditable={false}><Empty title={page?.label || 'Meeting'} editable={editable} onLinked={link} /></div>}
    {session && <div className="meetingBlockBar" contentEditable={false} data-meeting-ui>
      <nav className="meetingViews" aria-label="Meeting block views">{(['summary', 'notes', 'transcript'] as const).map(name => <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name === 'summary' ? 'Summary' : name === 'notes' ? 'Notes' : 'Transcript'}</button>)}</nav>
      {tab === 'summary' && !recording && !!detail?.transcript.length && <MeetingSummaryKind session={session} busy={busy || !editable || session.summaryState === 'running'} retry={retry} />}
    </div>}
    {session && detail && tab !== 'notes' && <div className="meetingBlockBody" contentEditable={false} data-meeting-ui>
      {[error, session.summaryError && !summary && !working ? session.summaryError : '', session.failedChunks > 0 && 'Some audio could not be transcribed.'].filter(Boolean).map((message, index) => <p className="meetingProblem" role="alert" key={index}>{message}{!recording && <button disabled={busy} onClick={() => retry()}>Try again</button>}</p>)}
      {editable && <MeetingSkills detail={detail} jump={jump} onAdd={add} />}
      {tab === 'summary' && <div className="meetingSummary"><MeetingSummary detail={detail} busy={busy} editable={editable} jump={jump} onCheck={(index, checked) => void window.localflow.meetingCall<MeetingDetail>('action-check', { id, index, text: summary!.actions[index].text, checked }).then(setDetail).catch(failure => setError(errorText(failure)))} /></div>}
      {tab === 'transcript' && <MeetingTranscript key={session.id} detail={detail} target={target} editable={editable} />}
    </div>}
    <NodeViewContent className="meetingBlockNotes" hidden={Boolean(session) && tab !== 'notes'} />
  </NodeViewWrapper>;
}
