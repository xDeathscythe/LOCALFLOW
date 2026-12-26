// A small reader of calendar files (iCalendar, RFC 5545) for calendar subscriptions: events, all-day events, time
// zones (IANA names, the Windows names Outlook writes, and the offsets of the file's own VTIMEZONE as a last resort),
// repeating events (RRULE with DAILY, WEEKLY, MONTHLY and YEARLY, INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, BYMONTH,
// BYSETPOS), EXDATE, RDATE and changed single occurrences (RECURRENCE-ID).

const DAY = 86_400_000, MAX_OCCURRENCES = 2000;
// Windows time zone names (Outlook, Exchange) and the IANA zone that keeps the same rules.
const WINDOWS = {
  'Dateline Standard Time': 'Etc/GMT+12', 'UTC-11': 'Etc/GMT+11', 'Hawaiian Standard Time': 'Pacific/Honolulu', 'Alaskan Standard Time': 'America/Anchorage', 'Pacific Standard Time': 'America/Los_Angeles',
  'US Mountain Standard Time': 'America/Phoenix', 'Mountain Standard Time': 'America/Denver', 'Central Standard Time': 'America/Chicago', 'Central America Standard Time': 'America/Guatemala', 'Canada Central Standard Time': 'America/Regina',
  'Central Standard Time (Mexico)': 'America/Mexico_City', 'Eastern Standard Time': 'America/New_York', 'US Eastern Standard Time': 'America/Indiana/Indianapolis', 'SA Pacific Standard Time': 'America/Bogota', 'Atlantic Standard Time': 'America/Halifax',
  'Venezuela Standard Time': 'America/Caracas', 'Newfoundland Standard Time': 'America/St_Johns', 'E. South America Standard Time': 'America/Sao_Paulo', 'Argentina Standard Time': 'America/Buenos_Aires', 'SA Eastern Standard Time': 'America/Cayenne',
  'Greenland Standard Time': 'America/Godthab', 'UTC-02': 'Etc/GMT+2', 'Azores Standard Time': 'Atlantic/Azores', 'Cape Verde Standard Time': 'Atlantic/Cape_Verde', UTC: 'Etc/UTC', 'Coordinated Universal Time': 'Etc/UTC',
  'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik', 'Morocco Standard Time': 'Africa/Casablanca', 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest',
  'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw', 'W. Central Africa Standard Time': 'Africa/Lagos', 'GTB Standard Time': 'Europe/Bucharest', 'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Kiev', 'Israel Standard Time': 'Asia/Jerusalem', 'Egypt Standard Time': 'Africa/Cairo', 'South Africa Standard Time': 'Africa/Johannesburg', 'Turkey Standard Time': 'Europe/Istanbul', 'Jordan Standard Time': 'Asia/Amman',
  'Arabic Standard Time': 'Asia/Baghdad', 'Arab Standard Time': 'Asia/Riyadh', 'Russian Standard Time': 'Europe/Moscow', 'E. Africa Standard Time': 'Africa/Nairobi', 'Iran Standard Time': 'Asia/Tehran', 'Arabian Standard Time': 'Asia/Dubai',
  'Azerbaijan Standard Time': 'Asia/Baku', 'Afghanistan Standard Time': 'Asia/Kabul', 'Pakistan Standard Time': 'Asia/Karachi', 'West Asia Standard Time': 'Asia/Tashkent', 'India Standard Time': 'Asia/Kolkata', 'Sri Lanka Standard Time': 'Asia/Colombo',
  'Nepal Standard Time': 'Asia/Kathmandu', 'Central Asia Standard Time': 'Asia/Almaty', 'Bangladesh Standard Time': 'Asia/Dhaka', 'Myanmar Standard Time': 'Asia/Rangoon', 'SE Asia Standard Time': 'Asia/Bangkok', 'China Standard Time': 'Asia/Shanghai',
  'Singapore Standard Time': 'Asia/Singapore', 'Taipei Standard Time': 'Asia/Taipei', 'W. Australia Standard Time': 'Australia/Perth', 'Korea Standard Time': 'Asia/Seoul', 'Tokyo Standard Time': 'Asia/Tokyo', 'Cen. Australia Standard Time': 'Australia/Adelaide',
  'AUS Central Standard Time': 'Australia/Darwin', 'E. Australia Standard Time': 'Australia/Brisbane', 'AUS Eastern Standard Time': 'Australia/Sydney', 'Tasmania Standard Time': 'Australia/Hobart', 'West Pacific Standard Time': 'Pacific/Port_Moresby',
  'Vladivostok Standard Time': 'Asia/Vladivostok', 'Central Pacific Standard Time': 'Pacific/Guadalcanal', 'New Zealand Standard Time': 'Pacific/Auckland', 'Fiji Standard Time': 'Pacific/Fiji', 'Tonga Standard Time': 'Pacific/Tongatapu',
};
const zoneCache = new Map();
/** An IANA zone Intl knows, or null. */
function knownZone(name) {
  if (!name) return null; if (zoneCache.has(name)) return zoneCache.get(name);
  const clean = String(name).replace(/^"|"$/g, '').replace(/^\/[^/]+\/[^/]+\//, ''), candidates = [WINDOWS[clean], clean, clean.replace(/^.*?(\b[A-Z][a-z]+\/[A-Za-z_/]+)$/, '$1')].filter(Boolean);
  let found = null; for (const zone of candidates) { try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); found = zone; break; } catch { /* next */ } }
  zoneCache.set(name, found); return found;
}
const formatters = new Map();
/** Minutes the zone is ahead of UTC at a moment. */
function offsetAt(zone, time) {
  if (!formatters.has(zone)) formatters.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const parts = Object.fromEntries(formatters.get(zone).formatToParts(new Date(time)).map(part => [part.type, Number(part.value)]));
  return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second) - Math.floor(time / 1000) * 1000) / 60000);
}
/** The moment of a wall-clock time in a zone (the earlier one in the hour that repeats, the later one in the gap). */
function wallToUtc(wall, zone) {
  const guess = Date.UTC(wall.y, wall.m - 1, wall.d, wall.h, wall.mi, wall.s);
  if (zone.fixed !== undefined) return guess - zone.fixed * 60000;
  if (!zone.name) { const local = new Date(wall.y, wall.m - 1, wall.d, wall.h, wall.mi, wall.s); return local.getTime(); }
  const before = offsetAt(zone.name, guess - 43_200_000), after = offsetAt(zone.name, guess + 43_200_000), valid = [before, after].map(offset => guess - offset * 60000).filter((time, index) => offsetAt(zone.name, time) === [before, after][index]);
  return valid.length ? Math.min(...valid) : guess - before * 60000;
}

function unfold(text) { return String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter(line => line.trim()); }
/** NAME;A=1;B="x;y":value → { name, params, value } */
function contentLine(line) {
  let index = 0, quoted = false; const params = {};
  while (index < line.length && (quoted || (line[index] !== ':' && line[index] !== ';'))) { if (line[index] === '"') quoted = !quoted; index++; }
  const name = line.slice(0, index).toUpperCase();
  while (line[index] === ';') {
    let end = index + 1; quoted = false; while (end < line.length && (quoted || (line[end] !== ':' && line[end] !== ';'))) { if (line[end] === '"') quoted = !quoted; end++; }
    const pair = line.slice(index + 1, end), equal = pair.indexOf('='); if (equal > 0) params[pair.slice(0, equal).toUpperCase()] = pair.slice(equal + 1).replace(/^"|"$/g, ''); index = end;
  }
  return { name, params, value: line.slice(index + 1) };
}
const unescape = value => value.replace(/\\([\\;,nN])/g, (_, char) => char === 'n' || char === 'N' ? '\n' : char);

/** The tree of components: { type, props: [{name,params,value}], children }. */
function parseIcs(text) {
  const root = { type: 'ROOT', props: [], children: [] }, stack = [root];
  for (const line of unfold(text)) {
    const item = contentLine(line);
    if (item.name === 'BEGIN') { const next = { type: item.value.toUpperCase().trim(), props: [], children: [] }; stack.at(-1).children.push(next); stack.push(next); if (stack.length > 20) throw new Error('This calendar file is nested too deeply.'); }
    else if (item.name === 'END') { if (stack.length > 1) stack.pop(); }
    else stack.at(-1).props.push(item);
  }
  return root;
}
const prop = (component, name) => component.props.find(item => item.name === name);
const props = (component, name) => component.props.filter(item => item.name === name);

/** The fixed offset of a VTIMEZONE (its STANDARD part), for zones Intl does not know. */
function fileZones(calendar) {
  const zones = new Map();
  for (const zone of calendar.children.filter(item => item.type === 'VTIMEZONE')) {
    const id = prop(zone, 'TZID')?.value, part = zone.children.find(item => item.type === 'STANDARD') || zone.children[0], offset = part && prop(part, 'TZOFFSETTO')?.value;
    const match = /^([+-])(\d\d)(\d\d)/.exec(offset || ''); if (id && match) zones.set(id, (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])));
  }
  return zones;
}
/** A date or date-time value: { wall, date (all day), zone, time (UTC ms) }. */
function readTime(item, zones, fallbackZone) {
  if (!item) return null; const value = item.value.trim(), match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(value); if (!match) return null;
  const wall = { y: +match[1], m: +match[2], d: +match[3], h: +(match[4] || 0), mi: +(match[5] || 0), s: +(match[6] || 0) }, date = !match[4] || item.params.VALUE === 'DATE';
  const tzid = item.params.TZID, zone = match[7] ? { fixed: 0 } : tzid ? (knownZone(tzid) ? { name: knownZone(tzid) } : zones.has(tzid) ? { fixed: zones.get(tzid) } : fallbackZone) : fallbackZone;
  return { wall, date, zone, time: date ? Date.UTC(wall.y, wall.m - 1, wall.d) : wallToUtc(wall, zone) };
}
function readDuration(text) {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(text || '').trim()); if (!match) return null;
  return (match[1] === '-' ? -1 : 1) * ((+(match[2] || 0) * 7 + +(match[3] || 0)) * DAY + (+(match[4] || 0) * 3600 + +(match[5] || 0) * 60 + +(match[6] || 0)) * 1000);
}
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function readRule(text) {
  const rule = Object.fromEntries(String(text).split(';').map(part => part.split('=')).filter(([key, value]) => key && value !== undefined).map(([key, value]) => [key.toUpperCase(), value]));
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(rule.FREQ)) return null;
  const list = key => rule[key] ? rule[key].split(',').map(Number).filter(Number.isFinite) : [];
  return { freq: rule.FREQ, interval: Math.max(1, Number(rule.INTERVAL) || 1), count: rule.COUNT ? Math.max(1, Number(rule.COUNT)) : null, until: rule.UNTIL || null,
    byDay: rule.BYDAY ? rule.BYDAY.split(',').map(entry => /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(entry.trim().toUpperCase())).filter(Boolean).map(match => ({ n: match[1] ? Number(match[1]) : 0, day: DAYS.indexOf(match[2]) })) : [],
    byMonthDay: list('BYMONTHDAY'), byMonth: list('BYMONTH'), bySetPos: list('BYSETPOS'), weekStart: DAYS.indexOf(rule.WKST || 'MO') };
}
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const weekday = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
/** The days of one month the rule names, in order. */
function monthDays(y, m, rule, start) {
  const size = daysIn(y, m); let days = [];
  if (rule.byMonthDay.length) days = rule.byMonthDay.map(day => day < 0 ? size + day + 1 : day).filter(day => day >= 1 && day <= size);
  if (rule.byDay.length) {
    const named = []; for (const { n, day } of rule.byDay) { const all = []; for (let d = 1; d <= size; d++) if (weekday(y, m, d) === day) all.push(d); if (!n) named.push(...all); else { const pick = n > 0 ? all[n - 1] : all[all.length + n]; if (pick) named.push(pick); } }
    days = rule.byMonthDay.length ? days.filter(day => named.includes(day)) : named;
  }
  if (!rule.byMonthDay.length && !rule.byDay.length) days = start.d <= size ? [start.d] : [];
  days = [...new Set(days)].sort((a, b) => a - b);
  if (rule.bySetPos.length) days = rule.bySetPos.map(pos => pos > 0 ? days[pos - 1] : days[days.length + pos]).filter(Boolean).sort((a, b) => a - b);
  return days;
}
/** Wall-clock starts of a repeating event up to `limit` (UTC ms), in order. */
function* repeat(rule, start, zone, until, limit) {
  const wallOf = (y, m, d) => ({ ...start.wall, y, m, d }), first = start.wall; let produced = 0, steps = 0;
  const allowedMonth = m => !rule.byMonth.length || rule.byMonth.includes(m);
  const emit = function* (list) { for (const wall of list) { const time = start.date ? Date.UTC(wall.y, wall.m - 1, wall.d) : wallToUtc(wall, zone); if (time < start.time) continue; if ((until !== null && time > until) || time > limit || (rule.count && produced >= rule.count)) return true; produced++; yield { wall, time }; } return false; };
  while (steps++ < 50_000) {
    let list = [];
    if (rule.freq === 'DAILY') { const at = new Date(Date.UTC(first.y, first.m - 1, first.d + (steps - 1) * rule.interval)), wall = wallOf(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate()); if (allowedMonth(wall.m) && (!rule.byMonthDay.length || rule.byMonthDay.includes(wall.d)) && (!rule.byDay.length || rule.byDay.some(entry => entry.day === weekday(wall.y, wall.m, wall.d)))) list = [wall]; }
    else if (rule.freq === 'WEEKLY') {
      const back = (weekday(first.y, first.m, first.d) - rule.weekStart + 7) % 7, base = Date.UTC(first.y, first.m - 1, first.d - back + (steps - 1) * 7 * rule.interval), wanted = rule.byDay.length ? rule.byDay.map(entry => entry.day) : [weekday(first.y, first.m, first.d)];
      for (let offset = 0; offset < 7; offset++) { const at = new Date(base + offset * DAY); if (wanted.includes(at.getUTCDay()) && allowedMonth(at.getUTCMonth() + 1)) list.push(wallOf(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate())); }
    } else if (rule.freq === 'MONTHLY') { const index = first.m - 1 + (steps - 1) * rule.interval, y = first.y + Math.floor(index / 12), m = index % 12 + 1; if (allowedMonth(m)) list = monthDays(y, m, rule, first).map(d => wallOf(y, m, d)); }
    else { const y = first.y + (steps - 1) * rule.interval; for (const m of rule.byMonth.length ? [...rule.byMonth].sort((a, b) => a - b) : [first.m]) list.push(...monthDays(y, m, rule.byMonth.length || rule.byDay.length || rule.byMonthDay.length ? rule : { ...rule, byDay: [], byMonthDay: [] }, first).map(d => wallOf(y, m, d))); }
    if (yield* emit(list)) return;
    const last = list.at(-1); if (!last && steps > 2000 && rule.freq !== 'DAILY') return;
    if (Date.UTC(first.y, first.m - 1, first.d) + (steps - 1) * DAY > limit + 400 * DAY && rule.freq === 'DAILY') return;
    if (rule.freq !== 'DAILY' && steps * rule.interval > 5000) return;
  }
}

const pad = value => String(value).padStart(2, '0');
const dayText = time => { const date = new Date(time); return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`; };

/** Occurrences of the events of a calendar file between `from` and `to` (UTC ms). */
function icsEvents(text, { from = Date.now() - 30 * DAY, to = Date.now() + 365 * DAY, zone: localZone } = {}) {
  const root = parseIcs(text), calendar = root.children.find(item => item.type === 'VCALENDAR'); if (!calendar) throw new Error('This address does not give a calendar file.');
  const zones = fileZones(calendar), defaultZone = knownZone(prop(calendar, 'X-WR-TIMEZONE')?.value), floating = defaultZone ? { name: defaultZone } : localZone ? { name: localZone } : {};
  const events = calendar.children.filter(item => item.type === 'VEVENT'), changed = new Map(), result = [];
  for (const event of events) { const id = prop(event, 'RECURRENCE-ID'); if (id) { const at = readTime(id, zones, floating); if (at) changed.set(`${prop(event, 'UID')?.value}\n${at.time}`, event); } }
  const describe = (event, start, end) => {
    const summary = prop(event, 'SUMMARY'), location = prop(event, 'LOCATION'), url = prop(event, 'URL'), status = String(prop(event, 'STATUS')?.value || '').toUpperCase();
    if (status === 'CANCELLED') return null;
    const allDay = start.date, startText = allDay ? dayText(start.time) : new Date(start.time).toISOString();
    const endText = allDay ? dayText(Math.max(start.time, end.time - DAY)) : new Date(end.time).toISOString();
    return { uid: prop(event, 'UID')?.value || '', title: summary ? unescape(summary.value).trim() || 'Busy' : 'Busy', start: startText, end: endText === startText && allDay ? null : endText, allDay, startMs: start.time, endMs: end.time,
      ...(location ? { location: unescape(location.value) } : {}), ...(url && /^https?:/i.test(url.value) ? { link: url.value.trim() } : {}), ...(String(prop(event, 'TRANSP')?.value).toUpperCase() === 'TRANSPARENT' ? { free: true } : {}) };
  };
  for (const event of events) {
    if (prop(event, 'RECURRENCE-ID')) continue;
    const start = readTime(prop(event, 'DTSTART'), zones, floating); if (!start) continue;
    const endProp = readTime(prop(event, 'DTEND'), zones, start.zone), duration = readDuration(prop(event, 'DURATION')?.value), length = endProp ? endProp.time - start.time : duration ?? (start.date ? DAY : 0);
    const uid = prop(event, 'UID')?.value || '', rule = prop(event, 'RRULE') && readRule(prop(event, 'RRULE').value);
    const excluded = new Set(props(event, 'EXDATE').flatMap(item => item.value.split(',').map(value => readTime({ ...item, value }, zones, start.zone)?.time).filter(value => value !== undefined)));
    let starts = [{ wall: start.wall, time: start.time }];
    if (rule) { const until = rule.until ? readTime({ name: 'UNTIL', params: start.date ? { VALUE: 'DATE' } : {}, value: rule.until }, zones, { fixed: 0 })?.time ?? null : null; starts = []; for (const item of repeat(rule, start, start.zone, until, to)) { starts.push(item); if (starts.length > MAX_OCCURRENCES * 5) break; } }
    for (const item of props(event, 'RDATE')) for (const value of item.value.split(',')) { const at = readTime({ ...item, value }, zones, start.zone); if (at) starts.push({ wall: at.wall, time: at.time }); }
    for (const occurrence of starts) {
      if (excluded.has(occurrence.time)) continue;
      const override = changed.get(`${uid}\n${occurrence.time}`);
      if (override) { const first = readTime(prop(override, 'DTSTART'), zones, start.zone) || occurrence, last = readTime(prop(override, 'DTEND'), zones, start.zone), long = readDuration(prop(override, 'DURATION')?.value); const entry = describe(override, { ...first, date: first.date ?? start.date }, { time: last ? last.time : first.time + (long ?? length) }); if (entry && entry.endMs >= from && entry.startMs <= to) result.push({ ...entry, occurrence: occurrence.time }); continue; }
      const entry = describe(event, { ...occurrence, date: start.date }, { time: occurrence.time + length });
      if (entry && entry.endMs >= from && entry.startMs <= to) result.push({ ...entry, occurrence: occurrence.time });
      if (result.length > MAX_OCCURRENCES * 10) break;
    }
  }
  return { name: prop(calendar, 'X-WR-CALNAME') ? unescape(prop(calendar, 'X-WR-CALNAME').value) : '', events: result.sort((a, b) => a.startMs - b.startMs) };
}

module.exports = { icsEvents, parseIcs, knownZone };
