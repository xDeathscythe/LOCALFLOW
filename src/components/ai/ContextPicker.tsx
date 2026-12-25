import { useEffect, useState } from 'react';
import { CalendarDays, FileText, Search, User } from 'lucide-react';
import { PagePicker } from './PagePicker';
import type { PageEntry } from './ai';

export type Days = { from: string; to?: string; label?: string };
const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return key(date); };
const week = (offset: number) => { const date = new Date(), monday = date.getDate() - (date.getDay() + 6) % 7 + offset * 7, from = new Date(date.getFullYear(), date.getMonth(), monday), to = new Date(date.getFullYear(), date.getMonth(), monday + 6); return { from: key(from), to: key(to) }; };
export const dayText = ({ from, to, label }: Days) => label || (to && to !== from ? `${from} – ${to}` : from);
/** What a question is about: pages and databases, people, or days. */
export function ContextPicker({ entries, pages, togglePage, people, togglePerson, days, toggleDay, close }: { entries: PageEntry[]; pages: string[]; togglePage: (id: string) => void; people: string[]; togglePerson: (name: string) => void; days: Days[]; toggleDay: (value: Days) => void; close: () => void }) {
  const [tab, setTab] = useState<'pages' | 'people' | 'days'>('pages'), [known, setKnown] = useState<string[] | null>(null), [query, setQuery] = useState(''), [from, setFrom] = useState(day(0)), [to, setTo] = useState('');
  useEffect(() => { if (tab === 'people' && !known) void window.localflow.notesCall('peopleList').then(value => setKnown(value.people.map(person => person.name))).catch(() => setKnown([])); }, [tab]);
  const found = (known || []).filter(name => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), ready: Days[] = [{ from: day(0), label: 'Today' }, { from: day(1), label: 'Tomorrow' }, { from: day(-1), label: 'Yesterday' }, { ...week(0), label: 'This week' }, { ...week(1), label: 'Next week' }, { ...week(-1), label: 'Last week' }], chosen = (value: Days) => days.some(item => dayText(item) === dayText(value));
  return <div className="aiContextPicker" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}>
    <div className="aiPickerTabs" role="tablist" aria-label="Kind">{([['pages', 'Pages', FileText], ['people', 'People', User], ['days', 'Days', CalendarDays]] as const).map(([id, label, Icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><Icon size={12} />{label}</button>)}</div>
    {tab === 'pages' && <PagePicker entries={entries} chosen={pages} choose={entry => togglePage(entry.id)} close={close} label="Add pages to the question" />}
    {tab === 'people' && <div className="aiPicker" role="group" aria-label="Add people to the question"><label className="aiPickerSearch"><Search size={13} /><input autoFocus aria-label="Search people" placeholder="Search people" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && found[0]) { event.preventDefault(); togglePerson(found[0]); } }} /></label>
      <div className="aiPickerList">{found.map(name => <button key={name} type="button" aria-pressed={people.includes(name)} onClick={() => togglePerson(name)}><input type="checkbox" tabIndex={-1} readOnly checked={people.includes(name)} aria-hidden="true" /><User size={13} /><span>{name}</span></button>)}{known && !found.length && <p>No person found. People come from person properties, comments and mentions.</p>}</div></div>}
    {tab === 'days' && <div className="aiPicker" role="group" aria-label="Add days to the question"><div className="aiLanguages aiReadyDays">{ready.map(value => <button key={value.label} type="button" aria-pressed={chosen(value)} onClick={() => toggleDay(value)}>{value.label}</button>)}</div>
      <div className="aiFormRow aiDayRange"><label>From<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label><label>To<input type="date" min={from} value={to} onChange={event => setTo(event.target.value)} /></label><button type="button" disabled={!from || Boolean(to && to < from)} onClick={() => toggleDay({ from, ...(to && to !== from ? { to } : {}) })}>Add</button></div></div>}
  </div>;
}
