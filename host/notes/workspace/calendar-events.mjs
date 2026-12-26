// Calendar events made of database rows: their details come from properties with the usual names (Location, Description,
// Guests, Color), and a date value may repeat ({ every, unit, until?, skip? } in DateValue.repeat, src/lib/database.ts).
import { displayValue } from '../database-values.mjs';

const pad = number => String(number).padStart(2, '0');
const key = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const day = value => { const [year, month, date] = value.slice(0, 10).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const absolute = value => value.length > 10 && /[zZ]$|[+-]\d{2}:?\d{2}$/.test(value.slice(10));
/** The day of a date value as the calendar shows it: a local day for absolute times. */
export const dayOf = value => absolute(value) ? key(new Date(value)) : value.slice(0, 10);
/** The same moment `days` later, written as before: a date stays a date, a local time a local time. */
export function shiftDays(value, days) {
  if (!value || !days) return value;
  if (absolute(value)) { const date = new Date(value); date.setDate(date.getDate() + days); return date.toISOString(); }
  const next = day(value); next.setDate(next.getDate() + days); return key(next) + value.slice(10);
}
const between = (from, to) => Math.round((day(to) - day(from)) / 86_400_000);

/** Ids of the properties that hold the details of events, found by their names. */
export function eventProperties(properties) {
  const named = (pattern, types) => properties.find(property => pattern.test(property.name.trim()) && types.includes(property.type))?.id;
  return {
    location: named(/^(location|place|where|venue)$/i, ['text', 'place', 'url', 'select']),
    description: named(/^(description|details|notes|agenda)$/i, ['text']),
    guests: named(/^(guests|attendees|participants|people|invitees)$/i, ['text', 'person', 'email', 'multi_select']),
    color: named(/^colou?r$/i, ['select']),
  };
}
const plain = value => { if (value && typeof value === 'object' && !Array.isArray(value) && ('address' in value || 'name' in value || 'lat' in value)) return [value.name, value.address].filter(Boolean).join(', '); const text = displayValue(value); return Array.isArray(text) ? text.join(', ') : String(text ?? ''); };
const palette = ['blue', 'green', 'orange', 'purple', 'red', 'pink', 'yellow', 'brown', 'gray'];
/** Location, description, guests as text, and the colour of the row when its Color option is one of the calendar's. */
export function eventDetails(row, fields, properties) {
  const details = {};
  for (const name of ['location', 'description', 'guests']) { const value = fields[name] && plain(row.values[fields[name]]).trim(); if (value) details[name] = value.slice(0, 4000); }
  const option = fields.color && row.values[fields.color], property = fields.color && properties.find(item => item.id === fields.color);
  const tint = option && (palette.includes(String(option).toLowerCase()) ? String(option).toLowerCase() : property?.options?.find(item => item.name === option)?.color);
  if (tint && palette.includes(tint)) details.tint = tint;
  return details;
}

const units = { day: 1, week: 7 };
/** Valid rule or null: every 1–99 days, weeks, months or years, until a day, without some days. */
export function repeatOf(value) {
  const rule = value?.repeat; if (!rule || typeof rule !== 'object') return null;
  const every = rule.every === undefined ? 1 : Math.floor(Number(rule.every)), unit = rule.unit;
  if (!['day', 'week', 'month', 'year'].includes(unit) || every < 1 || every > 99) return null;
  return { every, unit, until: typeof rule.until === 'string' && /^\d{4}-\d\d-\d\d$/.test(rule.until) ? rule.until : undefined, skip: Array.isArray(rule.skip) ? rule.skip.filter(entry => typeof entry === 'string').slice(0, 1000) : [] };
}
/** Days of a repeating value between first and last (day keys), with start and end moved along; at most 500. */
export function occurrences(value, first, last) {
  const rule = repeatOf(value); if (!rule || typeof value.start !== 'string') return [];
  const base = dayOf(value.start), out = [], length = value.end ? between(dayOf(value.start), dayOf(value.end)) : 0, origin = day(base), date0 = origin.getDate();
  for (let index = 0; out.length < 500 && index < 40_000; index++) {
    let next;
    if (units[rule.unit]) { next = new Date(origin); next.setDate(date0 + index * rule.every * units[rule.unit]); }
    else { const months = index * rule.every * (rule.unit === 'year' ? 12 : 1); next = new Date(origin.getFullYear(), origin.getMonth() + months, 1, 12); if (date0 > new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()) continue; next.setDate(date0); }
    const at = key(next); if (rule.until && at > rule.until) break; if (at > last) break;
    // An occurrence that started before the shown days still counts while it lasts into them.
    if (key(new Date(next.getFullYear(), next.getMonth(), next.getDate() + length, 12)) < first) continue;
    if (rule.skip.includes(at)) continue;
    const by = between(base, at); out.push({ occurrence: at, start: shiftDays(value.start, by), end: value.end ? shiftDays(value.end, by) : null });
  }
  return out;
}
