import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { DateValue } from '../../lib/database';
import { dateDefaults, dateKey, formatDate, hasTime, parseDateWords, reminderChoices, toDate } from '../../lib/dates';
import './blocks/pickers.css';

export type DatePickerOptions = { range?: boolean; time?: boolean; timeZone?: boolean; reminder?: boolean; clear?: boolean; /** Monday unless the system says otherwise */ weekStart?: 0 | 1 };
const locale = () => { try { const info = new Intl.Locale(navigator.language) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } }; return (info.getWeekInfo?.() || info.weekInfo)?.firstDay === 7 ? 0 : 1; } catch { return 1; } };
const zones = () => (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') || ['UTC'];
/** Every part is optional: a day, a range, times, a time zone and a reminder. Words such as "tomorrow 5pm" work in the field. */
export function DatePicker({ value, onChange, close, options = {} }: { value?: DateValue | null; onChange: (value: DateValue | null) => void; close: () => void; options?: DatePickerOptions }) {
  const allow = { range: true, time: true, timeZone: true, reminder: true, clear: true, ...options };
  const now = new Date(), today = dateKey(now), [month, setMonth] = useState(() => { const date = value?.start ? toDate(value.start) : now; return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [text, setText] = useState<string | null>(null), [invalid, setInvalid] = useState(false), [ranged, setRanged] = useState(Boolean(value?.end)), [side, setSide] = useState<'start' | 'end'>('start'), [hover, setHover] = useState('');
  const start = value?.start || '', end = value?.end || '', timed = hasTime(start), weekStart = options.weekStart ?? dateDefaults().weekStart ?? locale();
  const days = useMemo(() => { const first = new Date(month.getFullYear(), month.getMonth(), 1 - (month.getDay() - weekStart + 7) % 7); return Array.from({ length: 42 }, (_, index) => dateKey(new Date(first.getFullYear(), first.getMonth(), first.getDate() + index))); }, [month, weekStart]);
  const change = (next: Partial<DateValue>) => { const merged: DateValue = { ...value, ...next }; if (!merged.end) delete merged.end; if (!merged.timeZone) delete merged.timeZone; if (!merged.reminder) delete merged.reminder; if (merged.end && merged.start && merged.end < merged.start) [merged.start, merged.end] = [merged.end, merged.start]; onChange(merged); };
  const time = (moment: string) => hasTime(moment) ? moment.slice(10, 16) : '';
  const pick = (day: string) => {
    setText(null); setInvalid(false);
    if (!ranged || !start) { change({ start: day + time(start) }); if (ranged) setSide('end'); return; }
    if (side === 'start') { change(end && day + time(start) > end ? { start: day + time(start), end: null } : { start: day + time(start) }); setSide('end'); } else { change({ end: day + (time(end) || time(start)) }); setSide('start'); }
  };
  const words = () => {
    if (text === null) return true;
    if (!text.trim()) { setText(null); return true; }
    const parsed = parseDateWords(text); if (!parsed) { setInvalid(true); return false; }
    if (parsed.end && allow.range) setRanged(true);
    const clean = (moment?: string | null) => moment && !allow.time ? moment.slice(0, 10) : moment;
    change({ start: clean(parsed.start), end: allow.range ? clean(parsed.end) || (ranged ? value?.end : null) : null }); const date = toDate(parsed.start!); setMonth(new Date(date.getFullYear(), date.getMonth(), 1)); setText(null); setInvalid(false); return true;
  };
  const move = (event: React.KeyboardEvent, day: string) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]; if (!step) return; event.preventDefault();
    const date = toDate(day), next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + step), key = dateKey(next), grid = event.currentTarget.closest('.noteDateGrid')!;
    if (next.getMonth() !== month.getMonth()) setMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    requestAnimationFrame(() => grid.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus());
  };
  const [first, last] = [start.slice(0, 10), (end || (ranged && side === 'end' && hover > start ? hover : '')).slice(0, 10)];
  return <div className="noteDatePicker" role="group" aria-label="Date picker">
    <form onSubmit={event => { event.preventDefault(); event.stopPropagation(); if (words()) close(); }}>
      <input autoFocus aria-label="Date" aria-invalid={invalid} placeholder="Today, tomorrow 5pm, 12 Mar…" value={text ?? formatDate(value)} onFocus={event => event.target.select()} onChange={event => { setText(event.target.value); setInvalid(false); }} onBlur={() => { words(); }}/>
      {text && !invalid && <small aria-live="polite">{formatDate(parseDateWords(text)) || 'Keep typing…'}</small>}{invalid && <small role="alert">That is no date. Try “next Friday 10:00”.</small>}
    </form>
    <div className="noteDateHead"><strong aria-live="polite">{month.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</strong><button type="button" onClick={() => { setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); }}>Today</button><button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={15}/></button><button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={15}/></button></div>
    <div className="noteDateGrid" onMouseLeave={() => setHover('')}>{Array.from({ length: 7 }, (_, index) => <small key={index}>{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][(index + weekStart) % 7]}</small>)}
      {days.map(day => <button key={day} type="button" data-day={day} aria-label={toDate(day).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })} aria-pressed={day === first || day === last} data-between={Boolean(first && last && day > first && day < last)} data-outside={day.slice(5, 7) !== String(month.getMonth() + 1).padStart(2, '0')} aria-current={day === today ? 'date' : undefined} tabIndex={day === (first || today) ? 0 : -1} onMouseEnter={() => setHover(day)} onClick={() => pick(day)} onKeyDown={event => move(event, day)}>{Number(day.slice(8))}</button>)}</div>
    {timed && <div className="noteDateTimes"><label>{ranged ? 'Start time' : 'Time'}<input type="time" aria-label="Start time" value={start.slice(11, 16)} onChange={event => event.target.value && change({ start: `${start.slice(0, 10)}T${event.target.value}` })}/></label>{ranged && end && <label>End time<input type="time" aria-label="End time" value={end.slice(11, 16)} onChange={event => event.target.value && change({ end: `${end.slice(0, 10)}T${event.target.value}` })}/></label>}</div>}
    <div className="noteDateOptions">
      {allow.range && <button type="button" role="switch" aria-checked={ranged} onClick={() => { setRanged(!ranged); setSide(ranged ? 'start' : 'end'); if (ranged) change({ end: null }); }}>End date<span className="noteSwitch"/></button>}
      {allow.time && <button type="button" role="switch" aria-checked={timed} disabled={!start} onClick={() => { const at = `T${String((now.getHours() + 1) % 24).padStart(2, '0')}:00`; change(timed ? { start: start.slice(0, 10), end: end ? end.slice(0, 10) : null, timeZone: undefined, reminder: value?.reminder ? { minutesBefore: 0, at: '09:00' } : null } : { start: start.slice(0, 10) + at, end: end ? end.slice(0, 10) + at : null, reminder: value?.reminder ? { minutesBefore: 0 } : null }); }}>Include time<span className="noteSwitch"/></button>}
      {allow.timeZone && timed && <label>Time zone<select aria-label="Time zone" value={value?.timeZone || ''} onChange={event => change({ timeZone: event.target.value || undefined })}><option value="">This computer</option>{zones().map(zone => <option key={zone}>{zone}</option>)}</select></label>}
      {allow.reminder && start && <label>Remind<select aria-label="Remind" value={value?.reminder ? String(value.reminder.minutesBefore) : ''} onChange={event => { const choice = reminderChoices(timed).find(entry => String(entry[1]) === event.target.value); change({ reminder: choice ? { minutesBefore: choice[1], ...(choice[2] ? { at: choice[2] } : {}) } : null }); }}><option value="">None</option>{reminderChoices(timed).map(([label, minutes]) => <option key={minutes} value={minutes}>{label}</option>)}{value?.reminder && !reminderChoices(timed).some(entry => entry[1] === value.reminder!.minutesBefore) && <option value={value.reminder.minutesBefore}>{value.reminder.minutesBefore} minutes before</option>}</select></label>}
      {allow.clear && start && <button type="button" onClick={() => { onChange(null); close(); }}>Clear</button>}
    </div>
  </div>;
}
