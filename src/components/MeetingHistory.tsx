import { useEffect, useRef, useState } from 'react';
import { ListTodo, MoreHorizontal, Search } from 'lucide-react';
import { languageName, meetingLength, meetingWork, type MeetingRun, type MeetingSession } from '../lib/meetings';

const dayOf = (time: number) => new Date(time).toDateString();
function dayName(time: number) {
  const today = new Date(), yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dayOf(time) === today.toDateString()) return 'Today';
  if (dayOf(time) === yesterday.toDateString()) return 'Yesterday';
  return new Date(time).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(time).getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
}
function Menu({ session, busy, run, rename }: { session: MeetingSession; busy: boolean; run: MeetingRun; rename: () => void }) {
  const [open, setOpen] = useState(false), [confirm, setConfirm] = useState(false), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) { setConfirm(false); return; }
    const close = (event: Event) => { if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  const act = (method: string, value: object = {}) => { setOpen(false); void run(method, { id: session.id, ...value }); };
  return <div className="meetingMenu" ref={root}>
    <button className="meetingIconButton" aria-label={`Actions for ${session.title}`} aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal size={17} /></button>
    {open && <div role="menu">
      <button role="menuitem" onClick={() => { setOpen(false); rename(); }}>Rename</button>
      <button role="menuitem" disabled={busy} onClick={() => act('retry')}>Write the summary again</button>
      {session.audioRetained !== false && <button role="menuitem" disabled={busy} onClick={() => act('delete', { audioOnly: true })}>Delete the audio</button>}
      {confirm ? <button role="menuitem" className="meetingDanger" disabled={busy} onClick={() => act('delete')}>Delete audio and transcript?</button> : <button role="menuitem" className="meetingDanger" onClick={() => setConfirm(true)}>Delete meeting</button>}
    </div>}
  </div>;
}
function Row({ session, busy, run }: { session: MeetingSession; busy: boolean; run: MeetingRun }) {
  const [renaming, setRenaming] = useState(false), work = meetingWork(session);
  const problem = session.failedChunks ? 'Some audio could not be transcribed' : session.summaryError ? 'The summary could not be written' : session.noteError ? 'The note could not be saved' : session.captureFailed ? session.errors.at(-1) || 'Recording failed' : '';
  const facts = [meetingLength(session.elapsedMs), session.application, session.spoken?.filter(item => item.share >= .05).slice(0, 3).map(item => languageName(item.language)).join(' and ')].filter(Boolean);
  const save = (title: string) => { setRenaming(false); if (title.trim() && title.trim() !== session.title) void run('rename', { id: session.id, title: title.trim() }); };
  return <li className="meetingRow" data-problem={Boolean(problem)}>
    <time dateTime={new Date(session.startedAt).toISOString()}>{new Date(session.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
    <div className="meetingRowText">
      {renaming ? <input autoFocus defaultValue={session.title} aria-label="Meeting title" maxLength={160} onBlur={event => save(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') setRenaming(false); }} />
        : <button className="meetingRowTitle" dir="auto" disabled={!session.noteId} onClick={() => void run('open-note', { id: session.id })}>{session.title}</button>}
      {session.excerpt && !work && !problem && <p dir="auto">{session.excerpt}</p>}
      {problem && <p className="meetingProblem" title={session.summaryError || session.errors.at(-1)}>{problem}<button disabled={busy} onClick={() => void run('retry', { id: session.id })}>Try again</button></p>}
      {work ? <p className="meetingWork"><progress max={1} value={work.progress} />{work.label}</p> : <small>{facts.join(' · ')}</small>}
    </div>
    {!!session.openActionCount && <span className="meetingTodo" title={`${session.openActionCount} open action items`}><ListTodo size={14} />{session.openActionCount}</span>}
    <Menu session={session} busy={busy} run={run} rename={() => setRenaming(true)} />
  </li>;
}
export function MeetingHistory({ sessions, busy, run }: { sessions: MeetingSession[]; busy: boolean; run: MeetingRun }) {
  const [query, setQuery] = useState('');
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const found = sessions.filter(session => { const text = `${session.title} ${session.excerpt || ''} ${session.application || ''}`.toLocaleLowerCase(); return words.every(word => text.includes(word)); });
  const days = found.reduce<MeetingSession[][]>((groups, session) => { const last = groups.at(-1); if (last && dayOf(last[0].startedAt) === dayOf(session.startedAt)) last.push(session); else groups.push([session]); return groups; }, []);
  if (!sessions.length) return <p className="meetingEmpty">Finished meetings appear here, each with its summary, action items and full transcript.</p>;
  return <section className="meetingHistory" aria-label="Meetings">
    {sessions.length > 6 && <label className="meetingSearch"><Search size={15} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search meetings" aria-label="Search meetings" /></label>}
    {days.map(day => <section key={day[0].startedAt}><h2>{dayName(day[0].startedAt)}</h2><ul>{day.map(session => <Row key={session.id} session={session} busy={busy} run={run} />)}</ul></section>)}
    {!found.length && <p className="meetingEmpty">No meeting matches “{query}”.</p>}
  </section>;
}
