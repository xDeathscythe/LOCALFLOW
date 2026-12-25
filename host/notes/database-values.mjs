// Values of database properties: reading, dates, numbers, texts and conversion. Used by the store and the interface,
// so nothing here may import from node. Dates without a zone are local time; see DateValue in src/lib/database.ts.
export const dayMs = 86400000;
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const pad = (value, size = 2) => String(value).padStart(size, '0');

export const isRich = value => Boolean(value) && typeof value === 'object' && Array.isArray(value.rich);
export const plainText = value => value.rich.map(part => part.text).join('');
export const displayValue = value => {
  if (value == null) return '';
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return value.map(displayValue).join(', ');
  if (isRich(value)) return plainText(value);
  if (value.start) return value.start;
  if ('start' in value) return '';
  if (value.state) return value.state;
  return value.name || value.address || value.plain_text || value.email || (Number.isFinite(value.lat) ? `${value.lat}, ${value.lon}` : JSON.stringify(value));
};
export const isEmpty = value => value == null || value === '' || (typeof value === 'object' && (Array.isArray(value) ? !value.length
  : isRich(value) ? !plainText(value) : 'start' in value ? !value.start : 'state' in value ? value.state !== 'verified' : !Object.keys(value).length));

// ---------- dates ----------
const pattern = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:[.,](\d{1,9}))?)?\s*(Z|[+-]\d\d:?\d\d)?)?$/i;
const zones = new Map();
const zoneFormat = zone => {
  if (!zones.has(zone)) { let format = null; try { format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch { /* unknown zone: local time */ } zones.set(zone, format); }
  return zones.get(zone);
};
/** What a clock in the zone shows at an instant, as if it were UTC. */
const wallTime = (time, zone) => { const parts = Object.fromEntries(zoneFormat(zone).formatToParts(time).map(part => [part.type, Number(part.value)])); return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) + ((time % 1000) + 1000) % 1000; };
export const validZone = zone => typeof zone === 'string' && zone.length < 60 && Boolean(zoneFormat(zone));
/** {time, day, zoned} of an ISO text: day is true without a time of day, zoned when it names an instant. */
export function readDate(text, zone) {
  if (text && typeof text === 'object') return readDate(text.start, zone || text.timeZone);
  if (typeof text !== 'string') return null;
  const match = pattern.exec(text.trim()); if (!match) return null;
  const year = +match[1], month = +match[2], date = +match[3], hour = +(match[4] || 0), minute = +(match[5] || 0), second = +(match[6] || 0), ms = match[7] ? Math.trunc(+`0.${match[7]}` * 1000) : 0;
  if (month < 1 || month > 12 || date < 1 || date > daysInMonth(year, month) || hour > 23 || minute > 59 || second > 59) return null;
  const day = match[4] === undefined, offset = match[8];
  if (offset) {
    const sign = offset[0] === '-' ? -1 : 1, shift = /z/i.test(offset) ? 0 : sign * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(-2)));
    return { time: Date.UTC(year, month - 1, date, hour, minute, second, ms) - shift * 60000, day, zoned: true };
  }
  if (zone && !day && zoneFormat(zone)) {
    const wall = Date.UTC(year, month - 1, date, hour, minute, second, ms); let time = wall - (wallTime(wall, zone) - wall);
    time = wall - (wallTime(time, zone) - time); return { time, day, zoned: true };
  }
  return { time: new Date(year, month - 1, date, hour, minute, second, ms).getTime(), day, zoned: false };
}
export const daysInMonth = (year, month) => month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
export const dayText = date => `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** Local ISO text of an instant. The second pass of a repeated hour in autumn is written as an instant, so that nothing is lost. */
export function dateText(time, day = false) {
  const date = new Date(time); if (Number.isNaN(date.getTime())) return null;
  if (day) return dayText(date);
  const text = `${dayText(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}${date.getSeconds() || date.getMilliseconds() ? `:${pad(date.getSeconds())}` : ''}${date.getMilliseconds() ? `.${pad(date.getMilliseconds(), 3)}` : ''}`;
  return readDate(text)?.time === date.getTime() ? text : date.toISOString();
}
/** Day the date falls on for the user, "2026-12-25", or ''. */
export function dayKey(value, part = 'start') {
  const text = value && typeof value === 'object' && !Array.isArray(value) ? value[part] : part === 'start' ? value : null;
  if (typeof text !== 'string') return '';
  if (text.length === 10) return readDate(text) ? text : '';
  const date = readDate(text, value?.timeZone); if (!date) return '';
  return date.zoned ? dayText(new Date(date.time)) : text.slice(0, 10);
}
export const dayNumber = key => Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / dayMs);
export const shiftDay = (key, days) => new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) + days * dayMs).toISOString().slice(0, 10);
export const weekday = key => ((dayNumber(key) + 3) % 7 + 7) % 7 + 1; // 1 Monday … 7 Sunday
const units = { year: 'years', y: 'years', quarter: 'quarters', q: 'quarters', month: 'months', m: 'months', week: 'weeks', w: 'weeks', day: 'days', d: 'days', hour: 'hours', h: 'hours', minute: 'minutes', second: 'seconds', s: 'seconds', millisecond: 'milliseconds', ms: 'milliseconds' };
const clockUnits = { hours: 3600000, minutes: 60000, seconds: 1000, milliseconds: 1 };
export const dateUnit = unit => { const name = String(unit).trim(), key = units[name] || (Object.values(units).includes(name) ? name : units[name.toLowerCase()] || (Object.values(units).includes(name.toLowerCase()) ? name.toLowerCase() : '')); if (!key) throw new Error(`Unknown date unit "${name}". Use years, quarters, months, weeks, days, hours or minutes.`); return key; };
/** Adds calendar units to an ISO text: a month later stays in that month, a day later keeps the time of day. */
export function addDate(text, amount, unit, zone) {
  const date = readDate(text, zone), name = dateUnit(unit), count = Number(amount); if (!date) return null;
  if (!Number.isFinite(count)) throw new Error('The amount must be a number.');
  if (clockUnits[name]) return dateText(date.time + count * clockUnits[name]);
  const n = Math.trunc(count), local = new Date(date.time);
  if (name === 'days' || name === 'weeks') local.setDate(local.getDate() + n * (name === 'weeks' ? 7 : 1));
  else { const index = local.getFullYear() * 12 + local.getMonth() + n * ({ years: 12, quarters: 3, months: 1 })[name], year = Math.floor(index / 12), month = index - year * 12; local.setFullYear(year, month, Math.min(local.getDate(), daysInMonth(year, month + 1))); }
  return dateText(local.getTime(), date.day);
}
/** Whole units from b to a, cut towards zero. */
export function dateBetween(a, b, unit, zoneA, zoneB) {
  const from = readDate(b, zoneB), to = readDate(a, zoneA), name = dateUnit(unit); if (!from || !to) return null;
  if (clockUnits[name]) return Math.trunc((to.time - from.time) / clockUnits[name]) + 0;
  if (to.time < from.time) { const value = dateBetween(b, a, unit, zoneB, zoneA); return value ? -value : 0; }
  const x = new Date(from.time), y = new Date(to.time);
  const wall = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
  if (name === 'days' || name === 'weeks') return Math.trunc((wall(y) - wall(x)) / (dayMs * (name === 'weeks' ? 7 : 1)));
  let count = (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth();
  const year = y.getFullYear(), day = Math.min(x.getDate(), daysInMonth(year, y.getMonth() + 1));
  if (Date.UTC(year, y.getMonth(), day, x.getHours(), x.getMinutes(), x.getSeconds(), x.getMilliseconds()) > wall(y)) count--;
  return Math.trunc(count / ({ years: 12, quarters: 3, months: 1 })[name]);
}
export function isoWeek(key) {
  const thursday = shiftDay(key, 4 - weekday(key)), first = `${thursday.slice(0, 4)}-01-01`;
  return { year: +thursday.slice(0, 4), week: Math.floor((dayNumber(thursday) - dayNumber(first)) / 7) + 1 };
}
const ordinal = n => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
/** Pattern letters as in moment.js: YYYY MMMM D, dddd HH:mm, h:mm A, [text]. */
export function formatPattern(time, format) {
  const date = new Date(time), y = date.getFullYear(), m = date.getMonth(), d = date.getDate(), h = date.getHours(), key = dayText(date), iso = isoWeek(key), wd = weekday(key), yearDay = dayNumber(key) - dayNumber(`${pad(y, 4)}-01-01`) + 1, week = isoWeek(shiftDay(key, 1));
  const offset = -date.getTimezoneOffset(), zone = separator => `${offset < 0 ? '-' : '+'}${pad(Math.trunc(Math.abs(offset) / 60))}${separator}${pad(Math.abs(offset) % 60)}`;
  const long = { LTS: 'h:mm:ss A', LT: 'h:mm A', LLLL: 'dddd, MMMM D, YYYY h:mm A', LLL: 'MMMM D, YYYY h:mm A', LL: 'MMMM D, YYYY', L: 'MM/DD/YYYY', llll: 'ddd, MMM D, YYYY h:mm A', lll: 'MMM D, YYYY h:mm A', ll: 'MMM D, YYYY', l: 'M/D/YYYY' };
  return String(format).replace(/\[([^\]]*)\]|\\(.)|LTS|LT|L{1,4}|l{1,4}/g, (full, text, escaped) => text !== undefined || escaped !== undefined ? full : long[full] || full)
    .replace(/\[([^\]]*)\]|\\(.)|YYYY|YY|Y|Qo|Q|Mo|MMMM|MMM|MM|M|DDDo|DDDD|DDD|Do|DD|D|do|dddd|ddd|dd|d|e|E|wo|ww|w|Wo|WW|W|GGGG|gggg|HH|H|hh|h|kk|k|mm|m|ss|s|SSS|SS|S|A|a|ZZ|Z|X|x/g, (token, text, escaped) => {
      if (text !== undefined) return text; if (escaped !== undefined) return escaped;
      switch (token) {
        case 'YYYY': return pad(y, 4); case 'YY': return pad(y % 100); case 'Y': return String(y); case 'GGGG': return pad(iso.year, 4); case 'gggg': return pad(week.year, 4);
        case 'Q': return String(Math.floor(m / 3) + 1); case 'Qo': return ordinal(Math.floor(m / 3) + 1);
        case 'M': return String(m + 1); case 'Mo': return ordinal(m + 1); case 'MM': return pad(m + 1); case 'MMM': return months[m].slice(0, 3); case 'MMMM': return months[m];
        case 'D': return String(d); case 'Do': return ordinal(d); case 'DD': return pad(d); case 'DDD': return String(yearDay); case 'DDDo': return ordinal(yearDay); case 'DDDD': return pad(yearDay, 3);
        case 'd': case 'e': return String(wd % 7); case 'do': return ordinal(wd % 7); case 'dd': return weekdays[wd - 1].slice(0, 2); case 'ddd': return weekdays[wd - 1].slice(0, 3); case 'dddd': return weekdays[wd - 1]; case 'E': return String(wd);
        case 'w': return String(week.week); case 'wo': return ordinal(week.week); case 'ww': return pad(week.week); case 'W': return String(iso.week); case 'Wo': return ordinal(iso.week); case 'WW': return pad(iso.week);
        case 'H': return String(h); case 'HH': return pad(h); case 'h': return String(h % 12 || 12); case 'hh': return pad(h % 12 || 12); case 'k': return String(h || 24); case 'kk': return pad(h || 24);
        case 'm': return String(date.getMinutes()); case 'mm': return pad(date.getMinutes()); case 's': return String(date.getSeconds()); case 'ss': return pad(date.getSeconds());
        case 'S': return String(Math.floor(date.getMilliseconds() / 100)); case 'SS': return pad(Math.floor(date.getMilliseconds() / 10)); case 'SSS': return pad(date.getMilliseconds(), 3);
        case 'A': return h < 12 ? 'AM' : 'PM'; case 'a': return h < 12 ? 'am' : 'pm'; case 'Z': return zone(':'); case 'ZZ': return zone('');
        case 'X': return String(Math.floor(date.getTime() / 1000)); case 'x': return String(date.getTime());
        default: return token;
      }
    });
}
const monthNames = new Map();
const monthName = (month, style, locale) => { if (!locale || /^en/i.test(locale)) return style === 'long' ? months[month] : months[month].slice(0, 3); const key = `${locale}|${style}`; if (!monthNames.has(key)) monthNames.set(key, months.map((_, i) => new Intl.DateTimeFormat(locale, { month: style }).format(new Date(2026, i, 15)))); return monthNames.get(key)[month]; };
const clock = (date, format) => format === 'hidden' ? '' : format === '12' ? `${date.getHours() % 12 || 12}:${pad(date.getMinutes())} ${date.getHours() < 12 ? 'AM' : 'PM'}` : `${pad(date.getHours())}:${pad(date.getMinutes())}`;
function oneDate(date, { dateFormat, timeFormat, locale, now }) {
  const value = new Date(date.time), key = dayText(value), today = dayText(new Date(now ?? Date.now())), y = value.getFullYear(), m = value.getMonth(), d = value.getDate();
  let text;
  switch (dateFormat) {
    case 'full': text = `${monthName(m, 'long', locale)} ${d}, ${y}`; break;
    case 'short': text = `${monthName(m, 'short', locale)} ${d}${y === +today.slice(0, 4) ? '' : `, ${y}`}`; break;
    case 'mdy': text = `${pad(m + 1)}/${pad(d)}/${y}`; break;
    case 'dmy': text = `${pad(d)}/${pad(m + 1)}/${y}`; break;
    case 'ymd': text = `${y}/${pad(m + 1)}/${pad(d)}`; break;
    case 'relative': { const days = dayNumber(key) - dayNumber(today); text = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : days > 1 && days < 7 ? weekdays[weekday(key) - 1] : days < -1 && days > -7 ? `Last ${weekdays[weekday(key) - 1]}` : `${monthName(m, 'short', locale)} ${d}, ${y}`; break; }
    default: text = `${monthName(m, 'short', locale)} ${d}, ${y}`;
  }
  const time = date.day ? '' : clock(value, timeFormat); return { text, time, key };
}
/** A date or a range as text. options: dateFormat, timeFormat, locale, now (fixed "now" for tests). */
export function formatDate(value, options = {}) {
  const range = typeof value === 'string' ? { start: value } : value, start = readDate(range?.start, range?.timeZone); if (!start) return displayValue(value);
  const a = oneDate(start, options), end = readDate(range.end, range.timeZone), first = a.time ? `${a.text} ${a.time}` : a.text; if (!end) return first;
  const b = oneDate(end, options), second = a.key === b.key && b.time ? b.time : b.time ? `${b.text} ${b.time}` : b.text; return a.key === b.key && !b.time ? first : `${first} → ${second}`;
}

// ---------- numbers ----------
const numberNames = { number: 'plain', '': 'plain', commas: 'comma', number_with_commas: 'comma', dollar: 'USD', us_dollar: 'USD', australian_dollar: 'AUD', canadian_dollar: 'CAD', singapore_dollar: 'SGD', hong_kong_dollar: 'HKD', new_zealand_dollar: 'NZD', new_taiwan_dollar: 'TWD', euro: 'EUR', pound: 'GBP', yen: 'JPY', yuan: 'CNY', won: 'KRW', ruble: 'RUB', rupee: 'INR', pakistani_rupee: 'PKR', real: 'BRL', lira: 'TRY', rupiah: 'IDR', franc: 'CHF', krona: 'SEK', norwegian_krone: 'NOK', danish_krone: 'DKK', zloty: 'PLN', forint: 'HUF', koruna: 'CZK', leu: 'RON', baht: 'THB', ringgit: 'MYR', vietnamese_dong: 'VND', philippine_peso: 'PHP', mexican_peso: 'MXN', chilean_peso: 'CLP', colombian_peso: 'COP', argentine_peso: 'ARS', uruguayan_peso: 'UYU', peruvian_sol: 'PEN', rand: 'ZAR', naira: 'NGN', shekel: 'ILS', dirham: 'AED', riyal: 'SAR', bitcoin: 'BTC' };
/** Number formats for menus; any other ISO 4217 code works as well. */
export const numberFormats = ['plain', 'comma', 'percent', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'SGD', 'HKD', 'NZD', 'TWD', 'CNY', 'KRW', 'RUB', 'INR', 'PKR', 'BRL', 'TRY', 'IDR', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'HUF', 'CZK', 'RON', 'BGN', 'RSD', 'THB', 'MYR', 'VND', 'PHP', 'MXN', 'CLP', 'COP', 'ARS', 'UYU', 'PEN', 'ZAR', 'NGN', 'ILS', 'AED', 'SAR', 'BTC'];
export const numberFormat = name => { const text = String(name ?? '').trim(), key = text.toLowerCase().replace(/[\s-]+/g, '_'); return numberNames[key] || (['plain', 'comma', 'percent'].includes(key) ? key : /^[a-z]{3}$/i.test(text) ? text.toUpperCase() : null); };
const numbers = new Map();
export function formatNumber(value, name = 'plain', decimals, locale = 'en-US') {
  const number = Number(value), format = numberFormat(name) || 'plain'; if (value == null || value === '' || !Number.isFinite(number)) return displayValue(value);
  const digits = Number.isInteger(decimals) && decimals >= 0 ? Math.min(12, decimals) : undefined, key = `${format}|${digits}|${locale}`;
  if (!numbers.has(key)) {
    const fixed = digits === undefined ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits };
    numbers.set(key, format === 'plain' ? new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 10, ...fixed }) : format === 'comma' ? new Intl.NumberFormat(locale, { maximumFractionDigits: 10, ...fixed }) : format === 'percent' ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 8, ...fixed })
      : new Intl.NumberFormat(locale, { style: 'currency', currency: format, currencyDisplay: 'narrowSymbol', ...(format === 'BTC' ? { maximumFractionDigits: 8 } : {}), ...fixed }));
  }
  return numbers.get(key).format(number);
}
/** Share of a bar or ring, 0 to 1. */
export const numberShare = (property, value) => { const by = Number(property.display?.divideBy) || (property.numberFormat === 'percent' ? 1 : 100); return Math.max(0, Math.min(1, Number(value) / by || 0)); };
export const roundNumber = (value, places = 0) => { const n = Number(value), p = Math.max(-15, Math.min(15, Math.trunc(Number(places) || 0))); if (!Number.isFinite(n) || !n) return n; const shift = (x, by) => { const [base, power = 0] = String(x).split('e'); return Number(`${base}e${Number(power) + by}`); }; return Math.sign(n) * shift(Math.round(shift(Math.abs(n), p)), -p) || 0; };

// ---------- showing a value ----------
export const uniqueIdText = (property, value) => value == null || value === '' ? '' : property?.prefix ? `${property.prefix}-${value}` : String(value);
/** 'verified', 'expired' or 'none'. */
export const verificationState = (value, now = Date.now()) => value?.state !== 'verified' ? 'none' : value.until && (readDate(value.until)?.time ?? Infinity) + (value.until.length === 10 ? dayMs : 0) <= now ? 'expired' : 'verified';
/** The text of a value as its property shows it. options: locale, now, label(id) for the title of a linked page. */
export function formatValue(property, value, options = {}) {
  if (typeof options === 'string') options = { locale: options };
  if (isEmpty(value) && property?.type !== 'checkbox') return '';
  switch (property?.type) {
    case 'number': return formatNumber(value, property.numberFormat, property.decimals, options.locale);
    case 'date': case 'created_time': case 'last_edited_time': return formatDate(value, { dateFormat: property.dateFormat, timeFormat: property.timeFormat, ...options });
    case 'checkbox': return value === true ? 'Yes' : 'No';
    case 'unique_id': return uniqueIdText(property, value);
    case 'relation': return (Array.isArray(value) ? value : [value]).map(id => options.label?.(id) || displayValue(id)).join(', ');
    case 'verification': return { verified: 'Verified', expired: 'Expired', none: '' }[verificationState(value, options.now)];
    case 'place': return [value.name, value.address].filter((text, i, all) => text && all.indexOf(text) === i).join(', ') || displayValue(value);
    case 'formula': case 'rollup': return formatResult(property, value, options);
    default: return displayValue(value);
  }
}
/** Results of formulas and rollups have no fixed type: go by the value. */
function formatResult(property, value, options) {
  if (property.type === 'rollup' && /^percent/.test(property.aggregation || '') && typeof value === 'number') return formatNumber(value, 'percent', property.decimals ?? 0, options.locale);
  if (typeof value === 'number') return formatNumber(value, property.numberFormat, property.decimals, options.locale);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(item => formatResult(property, item, options)).filter(Boolean).join(', ');
  if (value && typeof value === 'object' && 'start' in value) return formatDate(value, { dateFormat: property.dateFormat, timeFormat: property.timeFormat, ...options });
  return displayValue(value);
}
/** Text of a column, group or chart calculation. */
export function formatCalculation(aggregation, value, property, options = {}) {
  if (value == null || value === '') return '';
  if (/^percent/.test(aggregation)) return formatNumber(value, 'percent', 0, options.locale);
  if (aggregation === 'date_range') return `${value} ${value === 1 ? 'day' : 'days'}`;
  if (/^(count|empty|not_empty|checked|unchecked)/.test(aggregation)) return formatNumber(value, 'comma', undefined, options.locale);
  if (typeof value === 'number') return formatNumber(aggregation === 'average' && property?.decimals === undefined ? roundNumber(value, 4) : value, property?.numberFormat, property?.decimals, options.locale);
  return formatValue(property && !['title', 'text'].includes(property.type) ? property : undefined, value, options);
}

// ---------- reading values from text and from other types ----------
export function readNumber(text) {
  if (typeof text === 'number') return Number.isFinite(text) ? text : null;
  if (typeof text === 'boolean') return Number(text);
  let value = String(text ?? '').trim().replace(/^[\p{Sc}\p{L}\s]+(?=[-+\d.,(])|[\p{Sc}\s\p{L}]+$/gu, '').replace(/[\s'’\u00a0\u202f]/g, ''); if (!value) return null;
  const percent = value.endsWith('%'); if (percent) value = value.slice(0, -1);
  if (/^\(.*\)$/.test(value)) value = `-${value.slice(1, -1)}`;
  value = value.replace(/^([-+]?)[\p{Sc}]/u, '$1');
  const comma = value.lastIndexOf(','), point = value.lastIndexOf('.');
  if (comma >= 0 && point >= 0) value = comma > point ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '');
  else if (comma >= 0) value = /^[-+]?[1-9]\d{0,2}(,\d{3})+$/.test(value) ? value.replace(/,/g, '') : value.replace(',', '.');
  else if (/^[-+]?\d{1,3}(\.\d{3}){2,}$/.test(value)) value = value.replace(/\./g, '');
  const number = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(value) ? Number(value) : NaN;
  return Number.isFinite(number) ? percent ? roundNumber(number / 100, 12) : number : null;
}
const clockPattern = String.raw`(?:[,\s]+(?:at\s+)?(\d{1,2}):(\d\d)(?::\d\d)?\s*(am|pm)?)?`;
const named = [new RegExp(String.raw`^(?:\p{L}+,?\s+)?(\p{L}{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})${clockPattern}$`, 'iu'), new RegExp(String.raw`^(?:\p{L}+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\.?\s+(\p{L}{3,})\.?,?\s+(\d{4})${clockPattern}$`, 'iu')];
const numeric = new RegExp(String.raw`^(\d{1,4})([./-])(\d{1,2})\2(\d{1,4})\.?${clockPattern}$`, 'i');
function readOneDate(text, format) {
  const value = text.trim(); if (readDate(value)) return value.length > 10 ? value.replace(' ', 'T') : value;
  let y, m, d, rest, match = named[0].exec(value);
  if (match) { m = match[1]; d = +match[2]; y = +match[3]; rest = match.slice(4); } else if ((match = named[1].exec(value))) { d = +match[1]; m = match[2]; y = +match[3]; rest = match.slice(4); }
  if (match) { const name = m.toLowerCase(); m = months.findIndex(month => month.toLowerCase().startsWith(name.slice(0, 3)) && (name.length === 3 || month.toLowerCase().startsWith(name) || name === 'sept')) + 1; if (!m) return null; }
  else if ((match = numeric.exec(value))) {
    const a = +match[1], b = +match[3], c = +match[4]; rest = match.slice(5);
    if (match[1].length === 4) [y, m, d] = [a, b, c];
    else { y = match[4].length === 2 ? 2000 + c : c; const dayFirst = match[2] === '.' || a > 12 || (format === 'dmy' && b <= 12); [d, m] = dayFirst ? [a, b] : [b, a]; }
  } else return null;
  let result = `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
  if (rest[0] !== undefined) { let hour = +rest[0]; const half = rest[2]?.toLowerCase(); if (half) hour = hour % 12 + (half === 'pm' ? 12 : 0); result += `T${pad(hour)}:${rest[1]}`; }
  return readDate(result) ? result : null;
}
/** A date or range from text: ISO, "December 25, 2026 10:30 AM", "25.12.2026", "a → b". */
export function readDateText(text, format) {
  const parts = String(text ?? '').split(/\s*(?:→|->|–|—|\s-\s)\s*/).filter(Boolean); if (!parts.length || parts.length > 2) return null;
  const start = readOneDate(parts[0].replace(/^@/, ''), format); if (!start) return null;
  if (parts.length === 1) return { start };
  const time = /^(\d{1,2}):(\d\d)\s*(am|pm)?$/i.exec(parts[1].trim());
  const end = readOneDate(time ? `${start.slice(0, 10)} ${parts[1].trim()}` : parts[1], format) || (time && readOneDate(`${start.slice(0, 10)}T${pad(+time[1])}:${time[2]}`, format)); return end ? { start, end } : null;
}
export const readCheckbox = value => typeof value === 'boolean' ? value : typeof value === 'number' ? value !== 0 : /^(yes|true|1|x|✓|✔|☑|checked|done|on|ja|da|oui|sí|si)$/i.test(displayValue(value).trim());
const splitList = text => text.split(/\s*[,;\n]\s*/).map(item => item.trim()).filter(Boolean);
export const safeUrl = value => { const text = String(value ?? '').trim(); if (!text) return ''; const url = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`; try { return ['http:', 'https:', 'mailto:', 'tel:', 'localflow-note:', 'localflow-asset:'].includes(new URL(url).protocol) ? url : ''; } catch { return ''; } };
const textTypes = ['title', 'text', 'url', 'email', 'phone'];
/** Brings any value into the shape a property stores. `from` is the property it comes from. Returns null when nothing fits.
 *  Relations expect page ids: options.page(text) finds a page by its title. */
export function coerceValue(property, value, from, options = {}) {
  if (isEmpty(value)) return property.type === 'checkbox' ? false : ['multi_select', 'person', 'files', 'relation'].includes(property.type) ? [] : null;
  const text = () => from && !textTypes.includes(from.type) ? formatValue(from, value, options) : displayValue(value), one = Array.isArray(value) ? value[0] : value;
  switch (property.type) {
    case 'title': return text().replace(/\s*\n\s*/g, ' ').slice(0, 300) || null;
    case 'text': return isRich(value) ? value : text() || null;
    case 'url': { if (Array.isArray(value) && one?.url) return one.url; return text().trim() || null; }
    case 'email': return (one && typeof one === 'object' && one.email) || text().replace(/^mailto:/i, '').trim() || null;
    case 'phone': return text().replace(/^tel:/i, '').trim() || null;
    case 'number': return typeof one === 'number' ? one : typeof one === 'boolean' ? Number(one) : one && typeof one === 'object' && 'start' in one ? null : readNumber(displayValue(one));
    case 'checkbox': return readCheckbox(one);
    case 'select': case 'status': return displayValue(one).trim().slice(0, 200) || null;
    case 'multi_select': return [...new Set(Array.isArray(value) ? value.map(item => displayValue(item).trim()).filter(Boolean) : from && from.type !== 'text' && from.type !== 'title' ? [text()] : splitList(text()))];
    case 'date': return one && typeof one === 'object' && 'start' in one ? one : typeof one === 'number' ? null : readDateText(displayValue(one), property.dateFormat);
    case 'person': { const list = (Array.isArray(value) ? value : typeof value === 'object' ? [value] : splitList(text())).map(item => item && typeof item === 'object' ? { ...(item.id ? { id: item.id } : {}), name: item.name || item.email || displayValue(item), ...(item.email ? { email: item.email } : {}) } : { name: displayValue(item) }).filter(item => item.name); return property.limit === 'one' ? list.slice(0, 1) : list; }
    case 'files': return (Array.isArray(value) ? value : [value]).flatMap(item => item && typeof item === 'object' && item.url ? [item] : splitList(displayValue(item)).filter(safeUrl).map(url => ({ name: decodeName(url), url: safeUrl(url) })));
    case 'relation': { const list = [...new Set((Array.isArray(value) ? value : typeof value === 'object' ? [value] : from?.type === 'relation' ? [value] : [text()]).flatMap(item => item && typeof item === 'object' ? [item.page || item.id].filter(Boolean) : from?.type === 'relation' || !options.page ? [String(item)] : [options.page(String(item)) ?? splitList(String(item)).map(options.page)].flat().filter(Boolean)))]; return property.limit === 'one' ? list.slice(0, 1) : list; }
    case 'place': return one && typeof one === 'object' && ('address' in one || 'lat' in one || 'name' in one) ? one : { name: text().slice(0, 500) };
    case 'verification': return one && typeof one === 'object' && 'state' in one ? one : null;
    default: return value;
  }
}
const decodeName = url => { try { const part = new URL(safeUrl(url)).pathname.split('/').pop(); return decodeURIComponent(part || '') || url; } catch { return url; } };
/** Types a user may turn a property into. */
export const convertible = ['text', 'number', 'select', 'multi_select', 'status', 'date', 'checkbox', 'url', 'email', 'phone', 'person', 'files', 'relation', 'formula', 'rollup', 'button', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by', 'unique_id', 'place', 'verification'];
export const computedTypes = ['formula', 'rollup', 'button', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by', 'unique_id'];
export const statusGroups = [{ key: 'todo', label: 'To-do' }, { key: 'in_progress', label: 'In progress' }, { key: 'complete', label: 'Complete' }];
/** Group of a status option; options without one go by their place: first to-do, last complete. */
export function statusGroup(property, name) {
  const options = property?.options || [], index = options.findIndex(option => option.name === name); if (index < 0) return '';
  return options[index].group || (index === 0 ? 'todo' : index === options.length - 1 && options.length > 1 ? 'complete' : 'in_progress');
}
/** Options in the order menus and groups show them. */
export const sortedOptions = property => { const options = property?.options || []; return !property?.optionSort || property.optionSort === 'manual' ? options : [...options].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) * (property.optionSort === 'desc' ? -1 : 1)); };
