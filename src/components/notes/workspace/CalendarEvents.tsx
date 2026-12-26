// Events of database rows in the Notes calendar: details in the event popover (location, description, guests, colour,
// reminder, repeat), and writing, moving and deleting one or several entries with undo. Details live in properties with
// the usual names (Location, Description, Guests, Color; host/notes/workspace/calendar-events.mjs reads them); missing
// ones are added to the database when something is typed. Google events stay read only: the account has no write access.
import { useEffect, useState } from 'react';
import { CalendarClock, ExternalLink, MapPin, Repeat, Trash2, Users } from 'lucide-react';
import type { DateRepeat, DateValue, NotesDatabase, Property } from '../../../lib/database';
import type { CalendarEntry } from '../../../lib/features-workspace';
import { showDay } from '../../../lib/dates';
import { Popover, type Anchor } from '../blocks/Popover';
import { errorText, showToast } from './data';

export const entryKey = (entry: CalendarEntry) => `${entry.kind}-${entry.id}-${entry.reminderId || entry.property || ''}-${entry.occurrence || ''}`;
const palette = ['blue', 'green', 'orange', 'purple', 'red', 'pink', 'yellow', 'brown', 'gray'];
type Field = 'location' | 'description' | 'guests' | 'color';
const names: Record<Field, [RegExp, Property['type'][], string]> = {
  location: [/^(location|place|where|venue)$/i, ['text', 'place', 'url', 'select'], 'Location'], description: [/^(description|details|notes|agenda)$/i, ['text'], 'Description'],
  guests: [/^(guests|attendees|participants|people|invitees)$/i, ['text', 'person', 'email', 'multi_select'], 'Guests'], color: [/^colou?r$/i, ['select'], 'Color'],
};
const find = (database: NotesDatabase, field: Field) => database.properties.find(property => names[field][0].test(property.name.trim()) && names[field][1].includes(property.type));
let queue: Promise<unknown> = Promise.resolve();
const meta = async (id: string) => (await window.localflow.notesDatabasePage({ id, metadataOnly: true })).database;

/** The current date value of an entry's row. */
async function dateOf(entry: CalendarEntry) {
  const { database, rows } = await window.localflow.notesDatabaseRow({ id: entry.databaseId!, pageId: entry.id }), row = rows.find(item => item.id === entry.rowId) || rows[0] || database.rows.find(item => item.id === entry.rowId);
  return { database, row, value: (row?.values[entry.property!] || {}) as DateValue };
}
/** Writes the date of a row; `change` gets the stored value and returns the new one. */
export async function writeDate(entry: CalendarEntry, change: (value: DateValue) => DateValue) {
  const { database, value } = await dateOf(entry);
  await window.localflow.notesDatabasePatch({ id: entry.databaseId!, revision: database.revision, rows: [{ id: entry.rowId!, values: { [entry.property!]: change(value) } }] });
  return value;
}
/** Writes one detail as text; a missing property with the usual name is added first. */
async function writeDetail(entry: CalendarEntry, field: Field, text: string) {
  let database = await meta(entry.databaseId!), property = find(database, field);
  if (!property) {
    if (!text) return; property = { id: crypto.randomUUID(), name: database.properties.some(item => item.name === names[field][2]) ? `${names[field][2]} (calendar)` : names[field][2], type: field === 'color' ? 'select' : 'text', ...(field === 'color' ? { options: palette.map(name => ({ name, color: name })) } : {}) } as Property;
    await window.localflow.notesDatabasePatch({ id: database.id, revision: database.revision, properties: [...database.properties, property] }); database = await meta(entry.databaseId!);
  }
  if (property.type === 'select' && field === 'color' && text && !property.options?.some(option => option.name === text)) { await window.localflow.notesDatabasePatch({ id: database.id, revision: database.revision, properties: database.properties.map(item => item.id === property!.id ? { ...item, options: [...(item.options || []), { name: text, color: text }] } : item) }); database = await meta(entry.databaseId!); }
  const { row } = await dateOf(entry), old = row?.values[property.id] as { name?: string } | undefined;
  const value = !text ? null : property.type === 'place' ? { ...(old && typeof old === 'object' ? old : {}), name: text } : text;
  await window.localflow.notesDatabasePatch({ id: database.id, revision: database.revision, rows: [{ id: entry.rowId!, values: { [property.id]: value } }] });
}
/** Details that cannot be written as text (a person or an option list) are changed on the page. */
const textOnly = (database: NotesDatabase | null, field: Field) => { const property = database && find(database, field); return !property || ['text', 'place', 'url'].includes(property.type) || (field === 'color' && property.type === 'select'); };

export type Removal = { undo: () => Promise<void> };
/** Deletes entries: rows go to the archive of their database (with undo); occurrences of a repeating row only skip
 * their day unless `series` is set; reminders are removed and can be put back. */
export async function removeEntries(entries: CalendarEntry[], series = false): Promise<Removal> {
  const rows = new Map<string, Set<string>>(), skips = new Map<string, { entry: CalendarEntry; days: string[] }>(), reminders: CalendarEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === 'reminder' && entry.reminderId) reminders.push(entry);
    else if (entry.kind === 'page' && entry.editable && entry.databaseId && entry.rowId) {
      if (entry.occurrence && !series) { const key = `${entry.databaseId}\n${entry.rowId}\n${entry.property}`; const known = skips.get(key) || { entry, days: [] }; known.days.push(entry.occurrence); skips.set(key, known); }
      else { const set = rows.get(entry.databaseId) || new Set(); set.add(entry.rowId); rows.set(entry.databaseId, set); }
    }
  }
  const undo: (() => Promise<unknown>)[] = [];
  for (const { entry, days } of skips.values()) {
    const before = await writeDate(entry, value => ({ ...value, repeat: value.repeat ? { ...value.repeat, skip: [...new Set([...(value.repeat.skip || []), ...days])] } : value.repeat }));
    undo.push(() => writeDate(entry, value => ({ ...value, repeat: before.repeat })));
  }
  for (const [id, set] of rows) {
    const database = await meta(id); await window.localflow.notesCall('databaseRowsRemove', { id, revision: database.revision, rowIds: [...set] });
    undo.push(() => window.localflow.notesCall('databaseRowsRestore', { id, rowIds: [...set] }));
  }
  for (const entry of reminders) {
    const [saved] = (await window.localflow.notesCall('reminderList', { pageId: entry.id })).filter(item => item.id === entry.reminderId);
    await window.localflow.notesCall('reminderRemove', { id: entry.reminderId! });
    if (saved) undo.push(() => window.localflow.notesCall('reminderSave', { pageId: saved.pageId, blockId: saved.blockId, at: saved.at, text: saved.text, repeat: saved.repeat }));
  }
  return { undo: async () => { for (const step of undo.reverse()) await step(); } };
}

const reminders: [string, number | null][] = [['None', null], ['At the start', 0], ['5 minutes before', 5], ['10 minutes before', 10], ['15 minutes before', 15], ['30 minutes before', 30], ['1 hour before', 60], ['2 hours before', 120], ['1 day before', 1440], ['2 days before', 2880], ['1 week before', 10080]];
const repeats: [string, DateRepeat | null][] = [['Does not repeat', null], ['Every day', { every: 1, unit: 'day' }], ['Every week', { every: 1, unit: 'week' }], ['Every 2 weeks', { every: 2, unit: 'week' }], ['Every month', { every: 1, unit: 'month' }], ['Every year', { every: 1, unit: 'year' }]];
const repeatName = (rule?: { every: number; unit: string } | null) => !rule ? 'Does not repeat' : repeats.find(([, value]) => value && value.every === rule.every && value.unit === rule.unit)?.[0] || `Every ${rule.every} ${rule.unit}s`;

/** The popover of an entry of a database. */
export function EventDetails({ entry, anchor, when, close, changed, open, remove }: { entry: CalendarEntry; anchor: Anchor; when: string; close: () => void; changed: () => void; open: (newTab: boolean) => void; remove: (series: boolean) => void }) {
  const [database, setDatabase] = useState<NotesDatabase | null>(null), [draft, setDraft] = useState({ location: entry.location || '', description: entry.description || '', guests: entry.guests || '' }), [error, setError] = useState('');
  useEffect(() => { void meta(entry.databaseId!).then(setDatabase).catch(() => {}); }, [entry.databaseId]);
  // One write after the other: each one reads the revision the one before left.
  const run = (work: () => Promise<unknown>) => { const next = queue.then(work); queue = next.catch(() => {}); void next.then(() => { setError(''); changed(); }).catch(failure => setError(errorText(failure))); };
  const commit = (field: 'location' | 'description' | 'guests') => { if (draft[field] !== (entry[field] || '')) run(() => writeDetail(entry, field, draft[field].trim())); };
  const editable = entry.editable, rule = entry.repeat;
  const input = (field: 'location' | 'guests', label: string, Icon: typeof MapPin) => <label className="wsEventField"><Icon size={13}/><input aria-label={label} placeholder={label} value={draft[field]} disabled={!editable || !textOnly(database, field)} title={textOnly(database, field) ? undefined : 'Change it on the page'} onChange={event => setDraft({ ...draft, [field]: event.target.value })} onBlur={() => commit(field)} onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }}/></label>;
  return <Popover anchor={anchor} close={close} label={entry.title} className="wsMenu wsEventDetail wsEventEdit"><div>
    <strong dir="auto">{entry.title}</strong><p>{when}</p>
    {input('location', 'Location', MapPin)}{input('guests', 'Guests', Users)}
    <label className="wsEventField"><textarea aria-label="Description" placeholder="Description" rows={3} value={draft.description} disabled={!editable} onChange={event => setDraft({ ...draft, description: event.target.value })} onBlur={() => commit('description')}/></label>
    <div className="wsEventRow"><span>Color</span><span className="wsEventColors" role="radiogroup" aria-label="Color">{['', ...palette].map(name => <button key={name || 'calendar'} type="button" role="radio" aria-checked={(entry.tint || '') === name} aria-label={name || 'Color of the calendar'} title={name ? name[0].toUpperCase() + name.slice(1) : 'Color of the calendar'} data-color={name || undefined} disabled={!editable || !textOnly(database, 'color')} onClick={() => run(() => writeDetail(entry, 'color', name))}/>)}</span></div>
    <label className="wsEventRow"><CalendarClock size={13}/><span>Reminder</span><select aria-label="Reminder" disabled={!editable} value={entry.reminder === undefined ? '' : String(entry.reminder)} onChange={event => { const minutes = event.target.value === '' ? null : Number(event.target.value); run(() => writeDate(entry, value => ({ ...value, reminder: minutes === null ? null : { minutesBefore: minutes } }))); }}>{reminders.map(([label, minutes]) => <option key={label} value={minutes === null ? '' : minutes}>{label}</option>)}</select></label>
    <label className="wsEventRow"><Repeat size={13}/><span>Repeat</span><select aria-label="Repeat" disabled={!editable} value={repeatName(rule)} onChange={event => { const next = repeats.find(([label]) => label === event.target.value)?.[1] || null; run(() => writeDate(entry, value => ({ ...value, repeat: next ? { ...next, until: value.repeat?.until, skip: value.repeat?.skip } : null }))); }}>{repeats.map(([label]) => <option key={label}>{label}</option>)}{rule && !repeats.some(([label]) => label === repeatName(rule)) && <option>{repeatName(rule)}</option>}</select></label>
    {rule && <label className="wsEventRow"><span>Until</span><input type="date" aria-label="Repeat until" disabled={!editable} value={rule.until || ''} onChange={event => { const until = event.target.value || undefined; run(() => writeDate(entry, value => ({ ...value, repeat: value.repeat ? { ...value.repeat, until } : value.repeat }))); }}/></label>}
    {entry.occurrence && <small>This is the entry of {showDay(entry.occurrence, { length: 'long' })}; moving it moves every repeat.</small>}
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" onClick={event => open(event.metaKey || event.ctrlKey)}><ExternalLink size={12}/>Open</button>{editable && (entry.occurrence ? <><button type="button" onClick={() => remove(false)}><Trash2 size={12}/>Delete this day</button><button type="button" onClick={() => remove(true)}>Delete all</button></> : <button type="button" onClick={() => remove(false)}><Trash2 size={12}/>Delete</button>)}</footer>
  </div></Popover>;
}
export const undoToast = (text: string, undo: () => Promise<unknown>, after: () => void) => showToast({ text, action: { label: 'Undo', run: () => void undo().then(after).catch(failure => showToast({ text: errorText(failure), error: true })) } });
