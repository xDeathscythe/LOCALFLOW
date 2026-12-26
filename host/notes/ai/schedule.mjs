// Next time of a repeat setting (Repeat in src/lib/database.ts), in local time so that 09:00 stays 09:00 across clock changes.
const day = value => { const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || ''); return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null; };
const days = (left, right) => Math.round((Date.UTC(left.getFullYear(), left.getMonth(), left.getDate()) - Date.UTC(right.getFullYear(), right.getMonth(), right.getDate())) / 86_400_000);
export function checkRepeat(repeat) {
  const valid = repeat && ['day', 'week', 'month', 'year'].includes(repeat.unit) && Number.isInteger(repeat.every) && repeat.every >= 1 && repeat.every <= 365 && day(repeat.start) && /^([01]\d|2[0-3]):[0-5]\d$/.test(repeat.time) && (!repeat.end || day(repeat.end)) && (repeat.unit !== 'week' || !repeat.weekdays || repeat.weekdays.every(value => Number.isInteger(value) && value >= 0 && value <= 7));
  if (!valid) throw new Error('Choose a start day, a time and how often it repeats.');
  return repeat;
}
/** The first time after `after` (milliseconds), or null when the repeat has ended. */
export function nextRun(repeat, after) {
  checkRepeat(repeat);
  const start = day(repeat.start), end = repeat.end ? day(repeat.end) : null, [hour, minute] = repeat.time.split(':').map(Number);
  const from = new Date(Math.max(after, start.getTime() - 1)), weekStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - (start.getDay() + 6) % 7);
  const fits = date => {
    const passed = days(date, start); if (passed < 0) return false;
    if (repeat.unit === 'day') return passed % repeat.every === 0;
    if (repeat.unit === 'week') return Math.floor(days(date, weekStart) / 7) % repeat.every === 0 && (repeat.weekdays?.length ? repeat.weekdays.map(day => day % 7) : [start.getDay()]).includes(date.getDay());
    const wanted = Math.min(repeat.monthDay || start.getDate(), new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate());
    if (date.getDate() !== wanted) return false;
    if (repeat.unit === 'month') return ((date.getFullYear() - start.getFullYear()) * 12 + date.getMonth() - start.getMonth()) % repeat.every === 0;
    return date.getMonth() === start.getMonth() && (date.getFullYear() - start.getFullYear()) % repeat.every === 0;
  };
  // Days are walked by calendar date; a year rule needs at most every × 366 steps.
  for (let step = 0; step < Math.max(800, repeat.every * 367 + 1); step++) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + step);
    if (end && days(date, end) > 0) return null;
    const time = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute).getTime();
    if (time > after && fits(date)) return time;
  }
  return null;
}
