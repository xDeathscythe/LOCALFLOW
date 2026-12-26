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
      {session.audioRetained !== false && session.chunkCount > 0 && <button role="menuitem" disabled={busy} onClick={() => act('save-audio')}>Save the audio…</button>}
      {session.audioRetained !== false && <button role="menuitem" disabled={busy} onClick={() => act('delete', { audioOnly: true })}>Delete the audio</button>}
      {confirm ? <button role="menuitem" className="meetingDanger" disabled={busy} onClick={() => act('delete')}>Delete audio and transcript?</button> : <button role="menuitem" className="meetingDanger" onClick={() => setConfirm(true)}>Delete meeting</button>}
    </div>}
  </div>;
}
function Row({ session, busy, run, dated }: { session: MeetingSession; busy: boolean; run: MeetingRun; /** outside a day group the row names its day */ dated: boolean }) {
  const [renaming, setRenaming] = useState(false), work = meetingWork(session);
  const problem = session.failedChunks ? 'Some audio could not be transcribed' : session.summaryError ? 'The summary could not be written' : session.noteError ? 'The note could not be saved' : session.captureFailed ? session.errors.at(-1) || 'Recording failed' : '';
  const facts = [meetingLength(session.elapsedMs), session.imported ? 'Uploaded' : session.application, session.calendarEvent?.attendees?.length ? `${session.calendarEvent.attendees.length} ${session.calendarEvent.attendees.length === 1 ? 'attendee' : 'attendees'}` : '', session.spoken?.filter(item => item.share >= .05).slice(0, 3).map(item => languageName(item.language)).join(' and ')].filter(Boolean);
  const save = (title: string) => { setRenaming(false); if (title.trim() && title.trim() !== session.title) void run('rename', { id: session.id, title: title.trim() }); };
  return <li className="meetingRow" data-problem={Boolean(problem)}>
    <time dateTime={new Date(session.startedAt).toISOString()}>{dated ? new Date(session.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : new Date(session.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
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
type Filter = 'all' | 'open' | 'problems' | 'uploaded' | 'recorded';
type Period = 'any' | 'week' | 'month' | 'quarter';
type Group = 'day' | 'week' | 'month' | 'series' | 'app' | 'none';
const filters: [Filter, string][] = [['all', 'All meetings'], ['open', 'With open action items'], ['problems', 'With problems'], ['recorded', 'Recorded calls'], ['uploaded', 'Uploaded recordings']];
const periods: [Period, string, number][] = [['any', 'Any time', Infinity], ['week', 'Last 7 days', 7], ['month', 'Last 30 days', 30], ['quarter', 'Last 3 months', 91]];
const groups: [Group, string][] = [['day', 'By day'], ['week', 'By week'], ['month', 'By month'], ['series', 'By series'], ['app', 'By app'], ['none', 'No groups']];
const problemOf = (session: MeetingSession) => Boolean(session.failedChunks || session.summaryError || session.noteError || session.captureFailed);
const weekStart = (time: number) => { const date = new Date(time); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - (date.getDay() + 6) % 7); return date.getTime(); };
/** The group of a meeting: its key and its heading. */
function groupOf(session: MeetingSession, group: Group): [string, string] {
  const time = session.startedAt;
  if (group === 'day') return [dayOf(time), dayName(time)];
  if (group === 'week') { const start = weekStart(time), now = weekStart(Date.now()), weeks = Math.round((now - start) / (7 * 86_400_000)); return [String(start), weeks === 0 ? 'This week' : weeks === 1 ? 'Last week' : `Week of ${new Date(start).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(new Date(start).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })}`]; }
  if (group === 'month') { const date = new Date(time); return [`${date.getFullYear()}-${date.getMonth()}`, date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })]; }
  if (group === 'series') return session.calendarEvent?.seriesId ? [session.calendarEvent.seriesId, session.calendarEvent.title || 'Repeating meeting'] : ['', 'Not in a series'];
  if (group === 'app') return session.imported ? ['\0upload', 'Uploaded recordings'] : session.application ? [session.application, session.application] : ['\0system', 'All computer audio'];
  return ['', ''];
}
const saved = (): { filter: Filter; period: Period; group: Group } => { try { return { filter: 'all', period: 'any', group: 'day', ...JSON.parse(localStorage.getItem('localflow.meetings.view') || '{}') }; } catch { return { filter: 'all', period: 'any', group: 'day' }; } };

export function MeetingHistory({ sessions, busy, run }: { sessions: MeetingSession[]; busy: boolean; run: MeetingRun }) {
  const [query, setQuery] = useState(''), [view, setView] = useState(saved);
  const change = (next: Partial<typeof view>) => { const value = { ...view, ...next }; setView(value); try { localStorage.setItem('localflow.meetings.view', JSON.stringify(value)); } catch { /* Only a convenience. */ } };
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean), days = periods.find(([id]) => id === view.period)![2], since = Date.now() - days * 86_400_000;
  const found = sessions.filter(session => {
    const text = `${session.title} ${session.excerpt || ''} ${session.application || ''} ${session.imported?.name || ''} ${session.calendarEvent?.attendees?.join(' ') || ''}`.toLocaleLowerCase();
    if (!words.every(word => text.includes(word)) || session.startedAt < since) return false;
    return view.filter === 'open' ? Boolean(session.openActionCount) : view.filter === 'problems' ? problemOf(session) : view.filter === 'uploaded' ? Boolean(session.imported) : view.filter === 'recorded' ? !session.imported : true;
  });
  // Sessions come newest first, so every group is in the order of its newest meeting.
  const grouped = found.reduce<Map<string, { title: string; sessions: MeetingSession[] }>>((all, session) => { const [key, title] = groupOf(session, view.group); if (!all.has(key)) all.set(key, { title, sessions: [] }); all.get(key)!.sessions.push(session); return all; }, new Map());
  if (!sessions.length) return <p className="meetingEmpty">Finished meetings appear here, each with its summary, action items and full transcript.</p>;
  const narrowed = view.filter !== 'all' || view.period !== 'any';
  return <section className="meetingHistory" aria-label="Meetings">
    {sessions.length > 3 && <div className="meetingHistoryTools">
      <label className="meetingSearch"><Search size={15} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search meetings" aria-label="Search meetings" /></label>
      <select className="meetingSelect" aria-label="Show" value={view.filter} onChange={event => change({ filter: event.target.value as Filter })}>{filters.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      <select className="meetingSelect" aria-label="Time" value={view.period} onChange={event => change({ period: event.target.value as Period })}>{periods.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      <select className="meetingSelect" aria-label="Group" value={view.group} onChange={event => change({ group: event.target.value as Group })}>{groups.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
    </div>}
    {[...grouped].map(([key, group]) => <section key={key || 'all'} aria-label={group.title || 'Meetings'}>{group.title && <h2>{group.title}{view.group !== 'day' && <small>{group.sessions.length}</small>}</h2>}<ul>{group.sessions.map(session => <Row key={session.id} session={session} busy={busy} run={run} dated={view.group !== 'day'} />)}</ul></section>)}
    {!found.length && <p className="meetingEmpty">{query ? `No meeting matches “${query}”.` : 'No meeting fits these filters.'}{narrowed && <button className="meetingButton" onClick={() => change({ filter: 'all', period: 'any' })}>Show all</button>}</p>}
  </section>;
}
