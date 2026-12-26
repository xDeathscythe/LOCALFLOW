// When repeating templates, scheduled automations and sprints are due. Pure calendar arithmetic on local (or zoned) clock time.
import { dateText, dayKey, dayNumber, daysInMonth, readDate, shiftDay, weekday } from './database-values.mjs';
const pad = value => String(value).padStart(2, '0');
const monthKey = (year, month, day) => { const index = year * 12 + month - 1, y = Math.floor(index / 12), m = index - y * 12 + 1; return `${String(y).padStart(4, '0')}-${pad(m)}-${pad(Math.min(day, daysInMonth(y, m)))}`; };
/** Days of one period (0 is the period of the start day). */
function daysOf(repeat, period) {
  const { start, unit } = repeat, every = repeat.every * period, year = +start.slice(0, 4), month = +start.slice(5, 7), day = repeat.monthDay || +start.slice(8, 10);
  if (unit === 'day') return [shiftDay(start, every)];
  if (unit === 'week') { const monday = shiftDay(start, 1 - weekday(start) + every * 7); return [...(repeat.weekdays?.length ? new Set(repeat.weekdays) : [weekday(start)])].sort((a, b) => a - b).map(value => shiftDay(monday, value - 1)); }
  return [unit === 'month' ? monthKey(year, month + every, day) : monthKey(year + every, month, day)];
}
/** The first occurrence after an instant, in milliseconds, or null when the series is over. */
export function nextOccurrence(repeat, after) {
  if (repeat.paused) return null; const { start } = repeat, length = { day: 1, week: 7, month: 28, year: 365 }[repeat.unit] * repeat.every, now = dayKey({ start: dateText(after) });
  for (let period = Math.max(0, Math.floor((dayNumber(now) - dayNumber(start)) / (repeat.unit === 'month' ? 31 * repeat.every : repeat.unit === 'year' ? 366 * repeat.every : length)) - 1), tries = 0; tries < 400; period++, tries++) for (const day of daysOf(repeat, period)) {
    if (day < start) continue; if (repeat.end && day > repeat.end) return null; const time = readDate(`${day}T${repeat.time}`, repeat.timeZone).time; if (time > after) return time;
  }
  return null;
}
/** Newest occurrence in (last, now]: a computer that was off makes one page, not one for every missed day. */
export function dueOccurrence(repeat, now) {
  const last = Date.parse(repeat.last || ''); if (!Number.isFinite(last)) return null; let due = null;
  for (let time = nextOccurrence(repeat, last), count = 0; time !== null && time <= now && count < 5000; time = nextOccurrence(repeat, time), count++) due = time; return due;
}
/** Remembers from when on a new or changed repeat setting counts. */
export function startRepeat(repeat, before, now) {
  const key = value => value && JSON.stringify(Object.fromEntries(Object.entries({ ...value, last: undefined, paused: Boolean(value.paused) }).sort(([a], [b]) => a.localeCompare(b)))); return before?.last && key(before) === key(repeat) ? { ...repeat, last: before.last } : { ...repeat, last: new Date(now).toISOString() };
}
