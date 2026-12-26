import { useEffect, useState } from 'react';
import { Bell, Trash2 } from 'lucide-react';
import type { ReminderEntry, ReminderRepeat } from '../../../lib/features-workspace';
import { errorText, showToast } from './data';
import { snoozeTimes, when } from './InboxView';
import { Dialog } from './parts';

const local = (time: number) => { const date = new Date(time - new Date(time).getTimezoneOffset() * 60_000); return date.toISOString().slice(0, 16); };
export function ReminderDialog({ page, close }: { page: { id: string; label: string }; close: () => void }) {
  const [at, setAt] = useState(() => local(snoozeTimes().find(([label]) => label === 'Tomorrow morning')![1])), [text, setText] = useState(''), [repeat, setRepeat] = useState<ReminderRepeat['unit'] | ''>(''), [every, setEvery] = useState(1), [list, setList] = useState<ReminderEntry[]>([]), [error, setError] = useState('');
  const load = () => window.localflow.notesCall('reminderList', { pageId: page.id, from: Date.now() }).then(setList); useEffect(() => { void load().catch(failure => setError(errorText(failure))); }, [page.id]);
  const save = async () => { try { await window.localflow.notesCall('reminderSave', { pageId: page.id, at: new Date(at).getTime(), text: text.trim(), ...(repeat ? { repeat: { every: Math.max(1, every), unit: repeat } } : {}) }); showToast({ text: `Reminder set for ${when(new Date(at).getTime())}` }); close(); } catch (failure) { setError(errorText(failure)); } };
  return <Dialog label="Remind me" close={close}><p dir="auto">{page.label}</p><form onSubmit={event => { event.preventDefault(); void save(); }}>
    <div className="wsChips">{snoozeTimes().map(([label, time]) => <button key={label} type="button" onClick={() => setAt(local(time))}>{label}</button>)}</div>
    <label>Date and time<input autoFocus type="datetime-local" required value={at} onChange={event => setAt(event.target.value)}/></label><label>Note<input value={text} maxLength={500} placeholder="What to remember" onChange={event => setText(event.target.value)}/></label>
    <label>Repeat<span className="wsInline"><select aria-label="Repeat" value={repeat} onChange={event => setRepeat(event.target.value as ReminderRepeat['unit'] | '')}><option value="">Once</option><option value="day">Days</option><option value="week">Weeks</option><option value="month">Months</option><option value="year">Years</option></select>{repeat && <>every<input type="number" aria-label="Interval" min={1} max={99} value={every} onChange={event => setEvery(Number(event.target.value))}/></>}</span></label>
    <button><Bell size={14}/>Set reminder</button></form>{error && <p role="alert">{error}</p>}
    {list.length > 0 && <div className="wsReminderList"><strong>Set on this page</strong>{list.map((item, index) => <div key={index}><Bell size={13}/><span>{when(item.at)}{item.text ? ` · ${item.text}` : ''}{item.repeat ? ' · repeats' : ''}{!item.id ? ' · from a date' : ''}</span>{item.id && <button type="button" aria-label="Delete reminder" onClick={() => void window.localflow.notesCall('reminderRemove', { id: item.id! }).then(load)}><Trash2 size={13}/></button>}</div>)}</div>}
  </Dialog>;
}
