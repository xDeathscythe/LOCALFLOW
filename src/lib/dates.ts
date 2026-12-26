// Dates people write and read: words such as "tomorrow 5pm" to a DateValue, and a DateValue to text.
import type { DateValue } from './database';

const pad = (value: number) => String(value).padStart(2, '0');
export const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const hasTime = (value?: string | null) => Boolean(value && value.length > 10);
/** A stored value without an offset is local time; a date alone is local midnight. */
export const toDate = (value: string) => new Date(hasTime(value) ? value : `${value}T00:00`);
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const named = (names: string[], word: string) => word.length < 3 ? -1 : names.findIndex(name => name.startsWith(word) || (word === 'sept' && name === 'september'));
const dayFirst = (() => { try { const parts = new Intl.DateTimeFormat(undefined).formatToParts(new Date(2020, 0, 2)).map(part => part.type); return parts.indexOf('day') < parts.indexOf('month'); } catch { return false; } })();

const valid = (year: number, month: number, day: number) => { const date = new Date(year, month, day); return date.getMonth() === month && date.getDate() === day ? date : null; };
function parseDay(text: string, now: Date): Date | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()); let match;
  if (/^(today|now)$/.test(text)) return today;
  if (/^(tomorrow|tmr|tmrw)$/.test(text)) return addDays(today, 1);
  if (text === 'yesterday') return addDays(today, -1);
  if ((match = /^(?:in )?(\d{1,4}|an?|one|two|three) (day|week|month|year)s?( ago| from now)?$/.exec(text)) && (text.startsWith('in ') || match[3])) {
    const count = ({ a: 1, an: 1, one: 1, two: 2, three: 3 } as Record<string, number>)[match[1]] ?? Number(match[1]), amount = match[3] === ' ago' ? -count : count;
    if (match[2] === 'day' || match[2] === 'week') return addDays(today, amount * (match[2] === 'week' ? 7 : 1));
    const month = today.getMonth() + (match[2] === 'month' ? amount : 0), year = today.getFullYear() + (match[2] === 'year' ? amount : 0);
    return new Date(year, month, Math.min(today.getDate(), new Date(year, month + 1, 0).getDate()));
  }
  if ((match = /^(next|last|this) (week|month|year)$/.exec(text))) {
    const step = match[1] === 'next' ? 1 : match[1] === 'last' ? -1 : 0;
    return match[2] === 'week' ? addDays(today, step * 7) : match[2] === 'month' ? new Date(today.getFullYear(), today.getMonth() + step, 1) : new Date(today.getFullYear() + step, 0, 1);
  }
  if ((match = /^(?:(next|last|this|on) )?([a-z]{3,9})$/.exec(text))) {
    const day = named(weekdays, match[2]);
    if (day >= 0) {
      const ahead = (day - today.getDay() + 7) % 7;
      if (match[1] === 'last') return addDays(today, ahead - 7);
      if (match[1] === 'this') return addDays(today, ahead);
      // "next Wednesday" is the one of next week, a plain name the coming one.
      return addDays(today, match[1] === 'next' ? 7 - (today.getDay() + 6) % 7 + (day + 6) % 7 : ahead || 7);
    }
  }
  if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text))) return valid(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if ((match = /^(\d{1,2})\.(\d{1,2})\.?(\d{2,4})?$/.exec(text))) return valid(fullYear(match[3], today), Number(match[2]) - 1, Number(match[1]));
  if ((match = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(text))) {
    const [first, second] = [Number(match[1]), Number(match[2])], swap = second > 12 ? false : first > 12 || dayFirst;
    return valid(fullYear(match[3], today), (swap ? second : first) - 1, swap ? first : second);
  }
  if ((match = /^(\d{1,2})(?:st|nd|rd|th)?\.? (?:of )?([a-z]{3,9})\.?(?:,? (\d{4}))?$/.exec(text)) && named(months, match[2]) >= 0) return valid(fullYear(match[3], today), named(months, match[2]), Number(match[1]));
  if ((match = /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/.exec(text)) && named(months, match[1]) >= 0) return valid(fullYear(match[3], today), named(months, match[1]), Number(match[2]));
  return null;
}
const fullYear = (value: string | undefined, today: Date) => !value ? today.getFullYear() : value.length <= 2 ? 2000 + Number(value) : Number(value);

function parseTime(text: string): string | null {
  if (text === 'noon') return '12:00';
  if (text === 'midnight') return '00:00';
  const match = /^(\d{1,2})(?::(\d{2}))? ?(am|pm|a\.m\.|p\.m\.|h|uhr)?$/.exec(text);
  if (!match || (!match[2] && !match[3])) return null;
  let hour = Number(match[1]); const minute = Number(match[2] || 0), half = match[3]?.[0];
  if (half === 'a' || half === 'p') { if (hour < 1 || hour > 12) return null; hour = hour % 12 + (half === 'p' ? 12 : 0); }
  return hour > 23 || minute > 59 ? null : `${pad(hour)}:${pad(minute)}`;
}
function parseMoment(text: string, now: Date): string | null {
  const value = text.replace(/\s+/g, ' ').trim();
  const day = parseDay(value, now); if (day) return dateKey(day);
  let match;
  if ((match = /^in (\d{1,4}) (minute|min|hour|hr)s?$/.exec(value))) { const at = new Date(now.getTime() + Number(match[1]) * (match[2].startsWith('m') ? 60_000 : 3_600_000)); return `${dateKey(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}`; }
  const words = value.split(' ');
  for (let split = 1; split < words.length; split++) {
    const left = words.slice(0, split).join(' '), right = words.slice(split).join(' ').replace(/^at /, '');
    const plain = /(^| )at /.test(value) && /^\d{1,2}$/.test(right) ? `${right}:00` : right;
    const date = parseDay(left.replace(/ at$/, ''), now), time = date && parseTime(plain); if (date && time) return `${dateKey(date)}T${time}`;
    const later = parseDay(right.replace(/^on /, ''), now), early = later && parseTime(left); if (later && early) return `${dateKey(later)}T${early}`;
  }
  const time = parseTime(value.replace(/^at /, '')); // A time alone is the next time the clock shows it.
  if (!time) return null;
  const today = dateKey(now); return `${toDate(`${today}T${time}`) > now ? today : dateKey(addDays(now, 1))}T${time}`;
}
/** Null when the words are no date. Ranges use "to", "until", "→" or a dash between spaces. */
export function parseDateWords(text: string, now = new Date()): DateValue | null {
  const value = text.toLowerCase().replace(/[,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!value) return null;
  const parts = value.split(/ (?:to|until|till|–|—|-|→|->) /);
  if (parts.length > 2) return null;
  const start = parseMoment(parts[0], now); if (!start) return null;
  if (parts.length === 1) return { start };
  let end = parseMoment(parts[1], parts[1].match(/^\d{1,2}(:\d{2})? ?(am|pm)?$/) ? new Date(toDate(start).getTime() - 1) : toDate(start) > now ? toDate(start) : now);
  if (end && hasTime(start) !== hasTime(end)) end = hasTime(start) ? null : end.slice(0, 10);
  return end && end >= start ? { start, end } : null;
}

/** How the user wants dates to look (Notes settings). A format chosen on a date or a property goes first. */
export type Moments = { time?: '12' | '24'; date?: 'dmy' | 'mdy' | 'ymd' | 'long'; zone?: string; /** first day of the week */ weekStart?: number };
let wanted: Moments = {}; export const setMoments = (value: Moments) => { wanted = value; }, moments = () => wanted;
type Moment = Date | number | string;
const moment = (value: Moment) => typeof value === 'string' ? toDate(value) : new Date(value);
// A stored local time stays what it says; a moment such as "edited at" is shown in the chosen time zone.
const options = (value: Moment, own: Own = {}) => own.zone ? { timeZone: own.zone } : ({ ...(wanted.zone && !(typeof value === 'string' && !/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value.slice(10))) ? { timeZone: wanted.zone } : {}) });
const hours = (time = wanted.time) => time ? { hourCycle: time === '12' ? 'h12' as const : 'h23' as const } : {};
/** A view with its own choice (the calendar): its time format, and a zone that every moment is shown in. */
export type Own = { time?: '12' | '24'; zone?: string };
export const showTime = (value: Moment, own: Own = {}) => { const time = own.time || wanted.time; return moment(value).toLocaleTimeString(time === '12' ? 'en-US' : undefined, { hour: time === '24' ? '2-digit' : 'numeric', minute: '2-digit', ...hours(time), ...options(value, own) }); };
/** "short" leaves out this year; "long" names the month, with the weekday when asked for. */
export function showDay(value: Moment, { length = 'normal', weekday, zone: own }: { length?: 'short' | 'normal' | 'long'; weekday?: 'short' | 'long'; zone?: string } = {}) {
  const date = moment(value); if (Number.isNaN(date.getTime())) return ''; const zone = options(value, { zone: own }), part = (name: 'day' | 'month' | 'year', style: string) => date.toLocaleDateString('en', { [name]: style, ...zone });
  const before = weekday ? `${date.toLocaleDateString(wanted.date ? 'en' : undefined, { weekday, ...zone })}, ` : '', [day, month, year] = [part('day', 'numeric').padStart(2, '0'), part('month', 'numeric').padStart(2, '0'), part('year', 'numeric')], here = length === 'short' && year === String(new Date().getFullYear());
  if (wanted.date === 'dmy') return `${before}${day}/${month}${here ? '' : `/${year}`}`; if (wanted.date === 'mdy') return `${before}${month}/${day}${here ? '' : `/${year}`}`; if (wanted.date === 'ymd') return `${before}${here ? '' : `${year}-`}${month}-${day}`;
  if (length === 'normal' && !weekday && !wanted.date) return date.toLocaleDateString(undefined, zone);
  return date.toLocaleDateString(wanted.date ? 'en-GB' : undefined, { day: 'numeric', month: length === 'long' || wanted.date ? 'long' : 'short', ...(here ? {} : { year: 'numeric' }), ...(weekday ? { weekday } : {}), ...zone });
}
export const showMoment = (value?: Moment | null) => value === undefined || value === null || value === '' ? '—' : `${showDay(value)}, ${showTime(value)}`;

export type DateStyle = { format?: 'full' | 'short' | 'mdy' | 'dmy' | 'ymd' | 'relative'; time?: '12' | '24' | 'hidden' };
export function formatMoment(value: string, { format = wanted.date === 'long' ? 'full' : wanted.date || 'full', time = wanted.time }: DateStyle = {}, now = new Date(), timeZone?: string) {
  const date = toDate(value), days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
  if (Number.isNaN(date.getTime())) return value;
  const [day, month, year] = [pad(date.getDate()), pad(date.getMonth() + 1), String(date.getFullYear())];
  const near = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : days > 1 && days < 7 ? date.toLocaleDateString('en', { weekday: 'long' }) : days < -1 && days > -7 ? `Last ${date.toLocaleDateString('en', { weekday: 'long' })}` : '';
  const text = format === 'relative' && near ? near : format === 'mdy' ? `${month}/${day}/${year}` : format === 'dmy' ? `${day}/${month}/${year}` : format === 'ymd' ? `${year}-${month}-${day}`
    : date.toLocaleDateString('en', { month: format === 'full' ? 'long' : 'short', day: 'numeric', ...(format === 'full' || year !== String(now.getFullYear()) ? { year: 'numeric' } : {}) });
  if (!hasTime(value) || time === 'hidden') return text;
  const clock = time === '24' ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : date.toLocaleTimeString(time === '12' ? 'en-US' : undefined, { hour: 'numeric', minute: '2-digit', ...(time === '12' ? { hour12: true } : {}) });
  return `${text} ${clock}${timeZone ? ` ${timeZone.split('/').at(-1)!.replaceAll('_', ' ')}` : ''}`;
}
export function formatDate(value: DateValue | string | null | undefined, style: DateStyle = {}, now = new Date()) {
  const date = typeof value === 'string' ? { start: value } : value; if (!date?.start) return '';
  const start = formatMoment(date.start, style, now, date.timeZone);
  if (!date.end || date.end === date.start) return start;
  if (hasTime(date.start) && hasTime(date.end) && date.start.slice(0, 10) === date.end.slice(0, 10)) return `${start} → ${formatMoment(date.end, { ...style, format: 'ymd' }, now).slice(11)}`;
  return `${start} → ${formatMoment(date.end, style, now, date.timeZone)}`;
}
/** The moment a reminder rings, as an ISO instant. */
export function reminderAt(value: DateValue): string | null {
  if (!value.start || !value.reminder) return null;
  const base = hasTime(value.start) ? toDate(value.start) : new Date(`${value.start}T${value.reminder.at || '09:00'}`);
  return new Date(base.getTime() - value.reminder.minutesBefore * 60_000).toISOString();
}
export const reminderChoices = (timed: boolean): [string, number, string?][] => timed
  ? [['At the time', 0], ['5 minutes before', 5], ['10 minutes before', 10], ['15 minutes before', 15], ['30 minutes before', 30], ['1 hour before', 60], ['2 hours before', 120], ['1 day before', 1440], ['2 days before', 2880]]
  : [['On the day at 09:00', 0, '09:00'], ['1 day before at 09:00', 1440, '09:00'], ['2 days before at 09:00', 2880, '09:00'], ['1 week before at 09:00', 10080, '09:00']];
