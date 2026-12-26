import { Check, NotebookPen, RefreshCw } from 'lucide-react';
import { meetingClock, OWN_NOTES, summaryKinds, type MeetingDetail, type MeetingPoint, type MeetingSession, type SummaryKind } from '../../lib/meetings';

type Props = { detail: MeetingDetail; busy: boolean; editable: boolean; jump: (id: string) => void; onCheck: (index: number, checked: boolean) => void };
/** The summary of a meeting: overview, action items and topics; every point leads to its place in the transcript. */
export function MeetingSummary({ detail, busy, editable, jump, onCheck }: Props) {
  const { summary, session } = detail, labels = summary?.labels || {};
  const segments = new Map(detail.transcript.map(segment => [segment.id, segment]));
  const evidence = (ids: string[]) => {
    const first = ids.find(id => id !== OWN_NOTES && segments.has(id));
    const source = first ? segments.get(first) : null;
    return <>{first && <button className="meetingSource" title="Go to this part of the conversation" aria-label={`Go to ${meetingClock(source?.startMs || 0)} in the transcript`} disabled={busy} onClick={() => jump(first)}>{source?.speaker && <bdi>{source.speaker} · </bdi>}{meetingClock(source?.startMs || 0)}</button>}
      {ids.includes(OWN_NOTES) && <span className="meetingSource meetingFromNotes" title="From what you wrote in the note"><NotebookPen size={11} />Your notes</span>}</>;
  };
  const points = (items: MeetingPoint[]) => <ul>{items.map((point, index) => <li key={index}><span dir="auto">{point.text}</span>{evidence(point.evidence)}</li>)}</ul>;
  if (!summary) return <p className="meetingNothing">{session.summaryState === 'empty' ? 'Nobody spoke in this recording, so there is nothing to summarize.' : 'The summary is written after the meeting. The transcript is already saved.'}</p>;
  const sections = [
    ...(summary.topics?.map(topic => ({ title: topic.title, items: topic.points })) || []),
    ...(!summary.topics?.length ? [{ title: labels.keyPoints || 'Key points', items: summary.keyPoints || [] }] : []),
    { title: labels.decisions || 'Decisions', items: summary.decisions || [] },
    { title: labels.openQuestions || 'Open questions', items: summary.openQuestions || [] },
    { title: labels.nextSteps || 'Next steps', items: summary.nextSteps || [] },
  ].filter(section => section.items.length);
  const done = detail.actionStatus.filter(Boolean).length;
  return <>
    {!!summary.overview.length && <div className="meetingLead">{summary.overview.map((point, index) => <p key={index} dir="auto">{point.text}{point.evidence.includes(OWN_NOTES) && evidence([OWN_NOTES])}</p>)}</div>}
    {!!summary.actions.length && <section className="meetingTasks"><h2 dir="auto">{labels.actions || 'Action items'}<small>{done} / {summary.actions.length}</small></h2><ul>{summary.actions.map((action, index) => <li key={index}><label><input type="checkbox" checked={detail.actionStatus[index] || false} disabled={busy || !editable} onChange={event => onCheck(index, event.target.checked)} /><i><Check size={12} strokeWidth={3} /></i><span dir="auto">{action.text}</span></label>{(action.owner || action.dueDate) && <span className="meetingOwner" dir="auto">{[action.owner, action.dueDate].filter(Boolean).join(', ')}</span>}{evidence(action.evidence)}</li>)}</ul></section>}
    {sections.map((section, index) => <section key={index}><h2 dir="auto">{section.title}</h2>{points(section.items)}</section>)}
  </>;
}

/** The kind of summary of one meeting; choosing another one writes it again. */
export function MeetingSummaryKind({ session, busy, retry }: { session: MeetingSession; busy: boolean; retry: (kind?: SummaryKind) => void }) {
  return <div className="meetingKind">
    <select className="meetingSelect" aria-label="Kind of summary" title={summaryKinds.find(kind => kind.id === session.summaryKind)?.hint || 'The kind chosen in Meeting settings'} value={session.summaryKind || ''} disabled={busy} onChange={event => retry(event.target.value as SummaryKind)}>
      {!session.summaryKind && <option value="">Usual kind</option>}
      {summaryKinds.map(kind => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
    </select>
    <button className="meetingIconButton" title="Write the summary again" aria-label="Write the summary again" disabled={busy} onClick={() => retry(session.summaryKind)}><RefreshCw size={15} /></button>
  </div>;
}
