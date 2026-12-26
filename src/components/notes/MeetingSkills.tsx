import { useState } from 'react';
import { Copy, Gavel, History, ListPlus, MessageCircleQuestionMark, Plus, X, ZoomIn } from 'lucide-react';
import { errorText, meetingClock, notePlaces, OWN_NOTES, type MeetingDetail, type MeetingSkill, type MeetingSkillAnswer } from '../../lib/meetings';

const skills: [MeetingSkill, string, typeof History][] = [['catch-up', 'Catch me up', History], ['decisions', 'Decisions', Gavel], ['questions', 'Questions to ask', MessageCircleQuestionMark], ['detail', 'More detail', ZoomIn]];
const answerMarkdown = (answer: MeetingSkillAnswer) => `**${answer.title}**\n\n${answer.points.map(point => `- ${point.text}${point.owner || point.dueDate ? ` (${[point.owner, point.dueDate].filter(Boolean).join(', ')})` : ''}`).join('\n') || '- Nothing found.'}`;

type Props = { detail: MeetingDetail; jump: (id: string) => void; /** puts the answer into the notes of the meeting block */ onAdd?: (markdown: string) => void };
/** Questions over the transcript, answered on request; and the action items as tasks in a database. */
export function MeetingSkills({ detail, jump, onAdd }: Props) {
  const { session } = detail, id = session.id;
  const [answer, setAnswer] = useState<MeetingSkillAnswer | null>(null), [running, setRunning] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [topic, setTopic] = useState<string | null>(null), [places, setPlaces] = useState<{ id: string; label: string }[] | null>(null), [target, setTarget] = useState('');
  const starts = new Map(detail.transcript.map(segment => [segment.id, segment.startMs]));
  const empty = !detail.transcript.length;
  const ask = async (skill: MeetingSkill, value: string | null = null) => {
    setRunning(skill); setError(''); setNotice('');
    try { const result = await window.localflow.meetingCall<MeetingSkillAnswer>('skill', { id, skill, ...(value ? { topic: value } : {}) }); setAnswer(result); setTopic(null); return result; }
    catch (failure) { setError(errorText(failure)); }
    finally { setRunning(''); }
  };
  const openTasks = async () => {
    setError(''); setNotice(''); setTopic(null);
    try { const found = (await notePlaces()).filter(place => place.kind === 'database'); setPlaces(found); setTarget(current => found.some(place => place.id === current) ? current : found[0]?.id || ''); }
    catch (failure) { setError(errorText(failure)); }
  };
  const fileTasks = async () => {
    setRunning('tasks'); setError('');
    try {
      // The action items of the summary are the tasks; before there is a summary they are asked for.
      const tasks = detail.summary?.actions.length ? undefined : (await window.localflow.meetingCall<MeetingSkillAnswer>('skill', { id, skill: 'tasks' })).points.map(({ text, owner, dueDate }) => ({ text, owner, dueDate }));
      const result = await window.localflow.meetingCall<{ created: number; skipped: number }>('tasks', { id, databaseId: target, ...(tasks ? { tasks } : {}) });
      const name = places?.find(place => place.id === target)?.label || 'the database';
      setNotice(result.created ? `Added ${result.created} ${result.created === 1 ? 'task' : 'tasks'} to ${name}.` : `These tasks are already in ${name}.`); setPlaces(null);
    } catch (failure) { setError(errorText(failure)); }
    finally { setRunning(''); }
  };
  const copy = async () => { if (!answer) return; try { await window.localflow.copyText(answerMarkdown(answer)); setNotice('Copied.'); } catch (failure) { setError(errorText(failure)); } };
  return <section className="meetingSkills" aria-label="Ask about this meeting">
    <div className="meetingSkillButtons">
      {skills.map(([skill, label, Icon]) => <button key={skill} type="button" className="meetingButton" aria-busy={running === skill} disabled={Boolean(running) || empty} onClick={() => skill === 'detail' ? setTopic(topic === null ? '' : null) : void ask(skill)}><Icon size={14} />{running === skill ? 'Thinking…' : label}</button>)}
      <button type="button" className="meetingButton" aria-expanded={places !== null} disabled={Boolean(running) || empty} onClick={() => places ? setPlaces(null) : void openTasks()}><ListPlus size={14} />{running === 'tasks' ? 'Adding…' : 'Make tasks'}</button>
    </div>
    {topic !== null && <form className="meetingSkillForm" onSubmit={event => { event.preventDefault(); void ask('detail', topic.trim() || null); }}>
      <input autoFocus aria-label="Topic" placeholder="Which topic? Leave empty for the main one." value={topic} maxLength={300} onChange={event => setTopic(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') setTopic(null); }} />
      <button className="meetingPrimary" disabled={Boolean(running)}>Explain</button>
    </form>}
    {places && <div className="meetingSkillForm" role="group" aria-label="Make tasks">
      {places.length ? <><select className="meetingSelect" aria-label="Database for the tasks" value={target} onChange={event => setTarget(event.target.value)}>{places.map(place => <option key={place.id} value={place.id}>{place.label}</option>)}</select>
        <span>{detail.summary?.actions.length ? `${detail.summary.actions.length} action ${detail.summary.actions.length === 1 ? 'item' : 'items'} become pages of this database.` : 'The tasks said so far become pages of this database.'}</span>
        <button className="meetingPrimary" disabled={Boolean(running) || !target} onClick={() => void fileTasks()}>Add tasks</button></>
        : <span>Make a database in Notes first, for example with /database, then add the tasks to it.</span>}
    </div>}
    {(error || notice) && <p className={error ? 'meetingProblem' : 'meetingSkillNotice'} role={error ? 'alert' : 'status'}>{error || notice}</p>}
    {answer && <article className="meetingAnswer" aria-label={answer.title}>
      <header><h3 dir="auto">{answer.title}</h3>
        <button type="button" className="meetingIconButton" title="Copy" aria-label="Copy the answer" onClick={() => void copy()}><Copy size={14} /></button>
        {onAdd && <button type="button" className="meetingIconButton" title="Add to notes" aria-label="Add the answer to the notes" onClick={() => { onAdd(answerMarkdown(answer)); setNotice('Added to the notes.'); }}><Plus size={15} /></button>}
        <button type="button" className="meetingIconButton" title="Close" aria-label="Close the answer" onClick={() => setAnswer(null)}><X size={15} /></button></header>
      {answer.points.length ? <ul>{answer.points.map((point, index) => { const first = point.evidence.find(item => item !== OWN_NOTES && starts.has(item)); return <li key={index}><span dir="auto">{point.text}</span>{(point.owner || point.dueDate) && <span className="meetingOwner" dir="auto">{[point.owner, point.dueDate].filter(Boolean).join(', ')}</span>}{first && <button className="meetingSource" aria-label={`Go to ${meetingClock(starts.get(first) || 0)} in the transcript`} onClick={() => jump(first)}>{meetingClock(starts.get(first) || 0)}</button>}</li>; })}</ul>
        : <p className="meetingNothing">Nothing of this kind was said.</p>}
    </article>}
  </section>;
}
