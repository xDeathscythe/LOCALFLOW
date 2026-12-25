// Moments of date values. "2026-12-25" and "2026-12-25T10:30" are local (or in `zone`), a value with Z or an offset is
// an instant. A reminder counts back from the start; a date without a time counts from `at`, normally 09:00.
const pad = value => String(value).padStart(2, '0');
export const dayKey = (time = Date.now()) => { const date = new Date(time); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
export function instantOf(value, zone, at = '00:00') {
  if (typeof value !== 'string' || !value) return NaN; if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value.slice(10))) return Date.parse(value);
  const text = value.length === 10 ? `${value}T${at}` : value; if (!zone) return Date.parse(text);
  const wall = Date.parse(`${text}Z`); let guess = wall;
  try { const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); for (let turn = 0; turn < 2; turn++) { const parts = Object.fromEntries(format.formatToParts(guess).map(part => [part.type, Number(part.value)])); guess += wall - Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second); } return guess; } catch { return Date.parse(text); }
}
export const reminderAt = value => value?.reminder && value.start ? instantOf(value.start, value.timeZone, value.reminder.at || '09:00') - (Number(value.reminder.minutesBefore) || 0) * 60_000 : NaN;
export function nextRepeat(at, repeat, after) {
  if (!repeat?.unit || !(Number(repeat.every) > 0)) return null; const date = new Date(at), every = Math.floor(Number(repeat.every)), day = date.getDate();
  for (let turn = 1; turn < 20_000; turn++) {
    const next = new Date(at);
    if (repeat.unit === 'day') next.setDate(day + turn * every); else if (repeat.unit === 'week') next.setDate(day + turn * every * 7);
    else { next.setDate(1); if (repeat.unit === 'month') next.setMonth(date.getMonth() + turn * every); else if (repeat.unit === 'year') next.setFullYear(date.getFullYear() + turn * every); else return null; next.setDate(Math.min(day, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate())); }
    if (next.getTime() > after) return next.getTime();
  }
  return null;
}
