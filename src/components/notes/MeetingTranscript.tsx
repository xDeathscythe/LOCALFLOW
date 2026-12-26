import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Copy, Download, Pencil, Search } from 'lucide-react';
import { errorText, isRecording, languageName, meetingClock, meetingTimestamp, speakerOf, type MeetingDetail, type MeetingSegment } from '../../lib/meetings';

const PAGE = 100;
function mark(text: string, query: string): ReactNode {
  const at = query ? text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase()) : -1;
  return at < 0 ? text : <>{text.slice(0, at)}<mark>{text.slice(at, at + query.length)}</mark>{text.slice(at + query.length)}</>;
}
export function MeetingTranscript({ detail, target, editable, beforeChange }: { detail: MeetingDetail; target: string; editable: boolean; beforeChange?: () => Promise<unknown> }) {
  const [editing, setEditing] = useState(''), [name, setName] = useState(''), [merge, setMerge] = useState('');
  const [saving, setSaving] = useState(false), [problem, setProblem] = useState('');
  const [query, setQuery] = useState(''), [page, setPage] = useState(0), [notice, setNotice] = useState('');
  const { transcript: segments, session, translation } = detail;
  const speaker = (segment: MeetingSegment) => segment.speaker || (segment.speakerUncertain ? 'Speaker unclear' : speakerOf(session, segment.source));
  const speakers = useMemo(() => new Map(segments.flatMap(item => item.speakerId ? [[item.speakerId, item.speaker!] as const] : [])), [segments]);
  const canSeparate = editable && !isRecording(session) && session.audioRetained !== false && !session.pendingChunks && !session.failedChunks &&
    (!session.speakerState || session.speakerState === 'error') && segments.some(item => item.source === 'remote');
  const change = async (method: string, values = {}) => {
    setSaving(true); setProblem('');
    try {
      await beforeChange?.();
      await window.localflow.meetingCall(method, { id: session.id, ...values });
      setEditing('');
    } catch (error) { setProblem(errorText(error)); }
    finally { setSaving(false); }
  };
  const translated = (segment: MeetingSegment) => translation?.segments[segment.id];
  const filtered = useMemo(() => { const words = query.trim().toLocaleLowerCase(); return words ? segments.filter(segment => segment.text.toLocaleLowerCase().includes(words) || translation?.segments[segment.id]?.toLocaleLowerCase().includes(words)) : segments; }, [segments, query, translation]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE)), current = Math.min(page, pages - 1);
  useEffect(() => {
    const index = target ? segments.findIndex(segment => segment.id === target) : -1;
    if (index >= 0) { setQuery(''); setPage(Math.floor(index / PAGE)); }
  }, [target]);
  useEffect(() => { if (target) document.getElementById(`meeting-line-${target}`)?.scrollIntoView({ block: 'center', behavior: 'instant' }); }, [target, current, query]);
  const share = async (copy: boolean) => {
    try {
      const text = segments.map(segment => `${meetingTimestamp(segment.startMs)} ${speaker(segment)}\n${translated(segment) || segment.text}`).join('\n\n');
      if (copy) { await window.localflow.copyText(text); setNotice('Copied'); setTimeout(() => setNotice(''), 1600); }
      else await window.localflow.exportText({ text, defaultName: `${session.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'meeting'}.txt` });
    } catch (failure) { setNotice(errorText(failure)); }
  };
  const visible = filtered.slice(current * PAGE, (current + 1) * PAGE), main = session.spoken?.[0]?.language;
  if (!segments.length) return <p className="meetingNothing">{session.summaryState === 'empty' ? 'Nobody spoke in this recording.' : 'Nothing has been said yet.'}</p>;
  return <section className="meetingTranscript" aria-label="Transcript">
    <div className="meetingTranscriptTools">
      <label className="meetingSearch"><Search size={15} /><input aria-label="Search transcript" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} placeholder="Search transcript" /></label>
      <span role="status">{notice || (query.trim() ? `${filtered.length} found` : '')}</span>
      <button className="meetingIconButton" title="Copy transcript" aria-label="Copy transcript" onClick={() => void share(true)}><Copy size={16} /></button>
      <button className="meetingIconButton" title="Save as a text file" aria-label="Save as a text file" onClick={() => void share(false)}><Download size={16} /></button>
    </div>
    {canSeparate && <button className="meetingButton" disabled={saving} onClick={() => void change('separate-speakers')}>Separate speakers</button>}
    {(problem || session.speakerError) && <p className="meetingProblem" role="alert">{problem || session.speakerError}</p>}
    {segments.some(item => item.speakerUncertain) && <p className="meetingFootnote">Some voices were too short or too close together to distinguish. Those lines say “Speaker unclear”.</p>}
    {translation?.state === 'running' && <p className="meetingWork"><progress max={segments.length} value={Object.keys(translation.segments).length} />Translating to {languageName(translation.language)}</p>}
    {visible.map((segment, index) => {
      // One heading for everything a speaker says in a row.
      const previous = visible[index - 1], turn = !previous || previous.source !== segment.source || previous.speakerId !== segment.speakerId || segment.startMs - previous.endMs > 30_000, text = translated(segment);
      return <article id={`meeting-line-${segment.id}`} key={segment.id} data-source={segment.source} data-turn={turn} data-highlighted={segment.id === target}>
        <time>{meetingClock(segment.startMs)}</time>
        <div>{turn && <header>{editable && segment.speakerId
          ? <button className="meetingSpeaker" aria-label={`Edit ${speaker(segment)}`} onClick={() => { setEditing(segment.id); setName(session.speakerNames?.[segment.speakerId!] || ''); setMerge(''); setProblem(''); }}>{speaker(segment)} <Pencil size={12} /></button>
          : speaker(segment)}</header>}
          {editing === segment.id && editable && <div className="meetingSpeakerEdit" onKeyDown={event => {
            event.stopPropagation();
            if (event.key === 'Escape') setEditing('');
            if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing && !saving) void change('edit-speaker', { speakerId: segment.speakerId, name });
          }}>
            <input className="meetingSelect" autoFocus aria-label="Speaker name" maxLength={80} value={name} placeholder={`Speaker ${segment.speakerId}`} onChange={event => setName(event.target.value)} />
            {!!session.calendarEvent?.attendees?.length && <select className="meetingSelect" aria-label="Choose attendee" value="" onChange={event => setName(event.target.value)}>
              <option value="" disabled>Choose attendee</option>{session.calendarEvent.attendees.map(person => <option key={person}>{person}</option>)}
            </select>}
            <button className="meetingButton" disabled={saving} onClick={() => void change('edit-speaker', { speakerId: segment.speakerId, name })}>Save name</button>
            {speakers.size > 1 && <><select className="meetingSelect" aria-label="Merge into" value={merge} onChange={event => setMerge(event.target.value)}>
              <option value="">Merge into…</option>{[...speakers].filter(([id]) => id !== segment.speakerId).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
            </select>
            <button className="meetingButton" disabled={saving || !merge} onClick={() => void change('edit-speaker', { speakerId: segment.speakerId, mergeInto: Number(merge) })}>Merge</button></>}
            <button className="meetingButton" onClick={() => setEditing('')}>Cancel</button>
            <small>Changes apply to this whole meeting. Merging keeps the selected speaker’s name.</small>
          </div>}
          <p dir="auto">{mark(text || segment.text, query.trim())}{!text && segment.language && main && segment.language !== main && segment.language !== 'auto' && <small title={languageName(segment.language)}>{segment.language.toUpperCase()}</small>}</p>
          {text && text !== segment.text && <p className="meetingOriginal" dir="auto">{mark(segment.text, query.trim())}</p>}</div>
      </article>;
    })}
    {!visible.length && <p className="meetingNothing">Nobody said “{query}”.</p>}
    {pages > 1 && <nav className="meetingPages" aria-label="Transcript pages"><button className="meetingIconButton" aria-label="Previous page" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft size={16} /></button><span>{current + 1} of {pages}</span><button className="meetingIconButton" aria-label="Next page" disabled={current === pages - 1} onClick={() => setPage(current + 1)}><ChevronRight size={16} /></button></nav>}
  </section>;
}
