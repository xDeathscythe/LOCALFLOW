// STAND-IN for the date picker of the editor area (same path, same props); take the owner's file when merging.
import { useState } from 'react';
import type { DateValue } from '../../lib/database';
export type DatePickerOptions = { range?: boolean; time?: boolean; reminder?: boolean; timeZone?: boolean };
export function DatePicker({ value, onChange, close }: { value: DateValue | null; onChange: (value: DateValue | null) => void; close: () => void; options?: DatePickerOptions }) {
  const start = value?.start || '', end = value?.end || '', timed = start.length > 10, [range, setRange] = useState(Boolean(end)), type = timed ? 'datetime-local' : 'date';
  return <div className="dbDateStandIn"><label>Date<input data-autofocus aria-label="Start date" type={type} value={start.slice(0, timed ? 16 : 10)} onChange={event => onChange(event.target.value ? { ...value, start: event.target.value } : null)}/></label>
    {range && <label>End<input aria-label="End date" type={type} value={end.slice(0, timed ? 16 : 10)} onChange={event => onChange({ ...value, end: event.target.value || null })}/></label>}
    <label><input type="checkbox" checked={range} onChange={event => { setRange(event.target.checked); if (!event.target.checked) onChange(start ? { ...value, end: null } : null); }}/>End date</label>
    <label><input type="checkbox" checked={timed} disabled={!start} onChange={event => { const change = (text: string) => text && (event.target.checked ? `${text.slice(0, 10)}T09:00` : text.slice(0, 10)); onChange({ ...value, start: change(start), ...(end ? { end: change(end) } : {}) }); }}/>Include time</label>
    <button type="button" onClick={() => { onChange(null); close(); }}>Clear</button></div>;
}
