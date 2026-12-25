import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { CalendarEntry, CalendarSettings } from '../../../lib/features-workspace';
import { below, moveFocus, Popover, type Anchor } from '../blocks/Popover';
import { freeText, freeTimes } from './calendar-free';
import { showToast } from './data';

const names = ['blue', 'green', 'orange', 'purple', 'red', 'pink', 'yellow', 'brown', 'gray'];
const hex: Record<string, string> = { blue: '#6c9bd2', green: '#58a27c', orange: '#d98a45', purple: '#9d7cc9', red: '#d0615c', pink: '#cc729f', yellow: '#c9a443', brown: '#a0785e', gray: '#8c8c8c' };
const swatch = (value: string) => ({ style: { '--entry': value.startsWith('#') ? value : hex[value] || hex.blue } as React.CSSProperties });

/** The color of one calendar: a small square that opens the colors to choose from. */
export function Swatches({ value, label, change }: { value: string; label: string; change: (color: string) => void }) {
  const [open, setOpen] = useState<Anchor | null>(null);
  return <><button type="button" className="wsColor" {...swatch(value)} aria-label={`Color of ${label}`} aria-haspopup="menu" onClick={event => setOpen(below(event.currentTarget))}/>
    {open && <Popover anchor={open} close={() => setOpen(null)} label={`Color of ${label}`} role="menu" className="wsMenu wsSwatches"><div onKeyDown={event => moveFocus(event, 'button', 9)}>{names.map(name => <button key={name} type="button" role="menuitemradio" aria-checked={value === name} aria-label={name} title={name[0].toUpperCase() + name.slice(1)} style={{ '--entry': hex[name] } as React.CSSProperties} onClick={() => { change(name); setOpen(null); }}>{value === name && <Check size={11}/>}</button>)}</div></Popover>}</>;
}

/** Free stretches inside working hours, as text to paste into a message or mail. */
export function FreeTimes({ anchor, close, entries, from, to, calendar, set }: { anchor: Anchor; close: () => void; entries: CalendarEntry[]; from: string; to: string; calendar: CalendarSettings; set: (patch: Partial<CalendarSettings>) => void }) {
  const [hours, setHours] = useState<[number, number]>(calendar.workHours || [9, 17]), [length, setLength] = useState(30), [weekends, setWeekends] = useState(false);
  const text = useMemo(() => freeText(freeTimes(entries, { from, to, hours, minutes: length, weekends }), { hour12: calendar.hour12, zone: calendar.zone || Intl.DateTimeFormat().resolvedOptions().timeZone }), [entries, from, to, hours, length, weekends, calendar.hour12, calendar.zone]);
  const hour = (at: 0 | 1) => <select aria-label={at ? 'Until' : 'From'} value={hours[at]} onChange={event => { const next: [number, number] = at ? [hours[0], Number(event.target.value)] : [Number(event.target.value), hours[1]]; if (next[0] < next[1]) { setHours(next); set({ workHours: next }); } }}>{Array.from({ length: 25 }, (_, value) => <option key={value} value={value}>{new Date(2026, 0, 1, value % 24).toLocaleTimeString(undefined, { hour: 'numeric', ...(calendar.hour12 === undefined ? {} : { hour12: calendar.hour12 }) })}{value === 24 ? ' (end of day)' : ''}</option>)}</select>;
  const copy = () => void navigator.clipboard.writeText(text).then(() => { showToast({ text: 'Free times copied' }); close(); }, () => showToast({ text: 'Copying did not work. Select the text and copy it.', error: true }));
  return <Popover anchor={anchor} close={close} label="Free times" className="wsMenu wsFreeTimes"><div>
    <h4>Free times</h4><p className="wsEmpty">{new Date(`${from}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – {new Date(`${to}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, from this calendar. Nothing is sent anywhere.</p>
    <div className="wsFreeRow"><label>From{hour(0)}</label><label>Until{hour(1)}</label><label>At least<select aria-label="Shortest free time" value={length} onChange={event => setLength(Number(event.target.value))}>{[15, 30, 45, 60, 90, 120].map(value => <option key={value} value={value}>{value < 60 ? `${value} min` : `${value / 60} h`}</option>)}</select></label></div>
    <label className="wsCheck"><input type="checkbox" checked={weekends} onChange={event => setWeekends(event.target.checked)}/>Include weekends</label>
    <textarea aria-label="Free times text" readOnly rows={Math.min(9, Math.max(3, text.split('\n').length))} value={text || 'No free time in this range.'} onFocus={event => event.currentTarget.select()}/>
    <div className="wsDialogActions"><button type="button" onClick={close}>Close</button><button type="button" disabled={!text} onClick={copy}><Copy size={13}/>Copy</button></div>
  </div></Popover>;
}
