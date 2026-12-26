// Tables without types (CSV, TSV, Markdown exports, sheets): the type of a column is taken from its values, and only
// when every value survives the conversion. A column that does not fit anything stays text.
export function parseCsv(text, delimiter = ',') {
  const rows = []; let row = [], field = '', quoted = false; const start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (quoted) { if (char !== '"') field += char; else if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
    else if (char === '"' && !field) quoted = true;
    else if (char === delimiter) { row.push(field); field = ''; }
    else if (char === '\r' || char === '\n') { if (char === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += char;
  }
  if (quoted) throw new Error('Unclosed CSV field.');
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}
export function csvDelimiter(text) {
  // The first line with a separator decides; exports of some tools start with a title line.
  const lines = text.replace(/"(?:[^"]|"")*"/g, '').split(/\r?\n/, 50), line = lines.find(entry => /[\t;,|]/.test(entry)) ?? lines[0];
  return ['\t', ';', ',', '|'].map(char => [line.split(char).length, char]).sort((a, b) => b[0] - a[0])[0][1];
}

let monthNames;
function months() {
  if (monthNames) return monthNames; monthNames = new Map();
  for (const locale of ['en', 'de', 'fr', 'es', 'pt', 'it', 'nl', 'da', 'sv', 'nb', 'fi', 'pl', 'cs', 'sk', 'sl', 'hr', 'sr', 'sr-Latn', 'ru', 'uk', 'bg', 'tr', 'hu', 'ro', 'id', 'vi', 'el'])
    for (const style of ['long', 'short']) for (const day of [false, true]) {
      const format = new Intl.DateTimeFormat(locale, { month: style, ...(day ? { day: 'numeric' } : {}), timeZone: 'UTC' });
      for (let month = 0; month < 12; month++) { const name = format.formatToParts(Date.UTC(2024, month, 2)).find(part => part.type === 'month')?.value.toLowerCase().replace(/\.$/, ''); if (name && !/^\d+$/.test(name) && !monthNames.has(name)) monthNames.set(name, month + 1); }
    }
  return monthNames;
}
const pad = value => String(value).padStart(2, '0');
const valid = (year, month, day) => { const date = new Date(Date.UTC(year, month - 1, day)); return year > 0 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}` : null; };
const timeZone = /\s*\((?:UTC|GMT|[A-Z]{2,5})[^)]*\)\s*$/;
function parseMoment(source, order = 'mdy') {
  let text = source.trim().replace(/^@/, '').replace(timeZone, '').replace(/[\u202f\u00a0]/g, ' '), time = '';
  const clock = text.match(/[,T ]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(am|pm|a\.m\.|p\.m\.)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (clock) {
    let hour = Number(clock[1]); const half = clock[4]?.toLowerCase()[0]; if (half) { if (hour > 12 || !hour) return null; hour = hour % 12 + (half === 'p' ? 12 : 0); }
    if (hour > 23 || Number(clock[2]) > 59) return null;
    if (clock[5]) { const instant = new Date(text); return Number.isNaN(instant.getTime()) ? null : { date: instant.toISOString(), time: true }; }
    time = `T${pad(hour)}:${clock[2]}`; text = text.slice(0, clock.index).replace(/[,\s]+$/, '');
  }
  let match, date = null;
  if (match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)) date = valid(+match[1], +match[2], +match[3]);
  else if (match = text.match(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?$/)) date = valid(+match[1], +match[2], +match[3]);
  // Jira: 23/Feb/24 or 23-Feb-2024.
  else if ((match = text.match(/^(\d{1,2})[/-](\p{L}{3,9})\.?[/-](\d{2}|\d{4})$/u)) && months().get(match[2].toLowerCase())) date = valid(match[3].length === 2 ? 2000 + +match[3] : +match[3], months().get(match[2].toLowerCase()), +match[1]);
  else if (match = text.match(/^(\d{4})\s*[年년]\s*(\d{1,2})\s*[月월]\s*(\d{1,2})\s*[日일]/)) date = valid(+match[1], +match[2], +match[3]);
  else if (match = text.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/)) { const dayFirst = match[2] === '.' || order === 'dmy'; date = dayFirst ? valid(+match[4], +match[3], +match[1]) : valid(+match[4], +match[1], +match[3]); }
  else if (match = text.match(/^(?:\p{L}+,?\s+)?(\p{L}[\p{L}.]*)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/u)) { const month = months().get(match[1].toLowerCase().replace(/\.$/, '')); date = month ? valid(+match[3], month, +match[2]) : null; }
  else if (match = text.match(/^(?:\p{L}+,?\s+)?(\d{1,2})\.?\s+(?:de\s+)?(\p{L}[\p{L}.]*)\s+(?:de\s+)?(\d{4})\.?(?:\s*(?:г|р)\.?)?$/u)) { const month = months().get(match[2].toLowerCase().replace(/\.$/, '')); date = month ? valid(+match[3], month, +match[1]) : null; }
  return date ? { date: date + time, time: Boolean(time) } : null;
}
/** "December 25, 2026 10:30 AM → December 27, 2026" and the other date styles of Notion, sheets and other apps. */
export function parseDate(source, order) {
  if (typeof source !== 'string' || !source.trim() || source.length > 160) return null;
  const parts = source.split(/\s*(?:→|➝|->)\s*/); if (parts.length > 2) return null;
  const start = parseMoment(parts[0], order); if (!start) return null;
  if (parts.length === 1) return { start: start.date, end: null };
  // The second half may repeat only the time: "December 25, 2026 9:00 AM → 11:00 AM".
  const end = parseMoment(parts[1], order) || parseMoment(`${start.date.slice(0, 10)} ${parts[1]}`, order);
  return end ? { start: start.date, end: end.date } : null;
}
export function dateOrder(values) {
  let first = 0, second = 0;
  for (const value of values) for (const match of String(value).matchAll(/\b(\d{1,2})[-/](\d{1,2})[-/]\d{4}\b/g)) { first = Math.max(first, +match[1]); second = Math.max(second, +match[2]); }
  return { order: first > 12 ? 'dmy' : 'mdy', unclear: first > 0 && first <= 12 && second <= 12 };
}

const currencies = { '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '₽': 'RUB', '₩': 'KRW', '₪': 'ILS', '₺': 'TRY', 'R$': 'BRL', 'CA$': 'CAD', 'A$': 'AUD', 'HK$': 'HKD', 'NT$': 'TWD', 'CHF': 'CHF', 'kr': 'SEK', 'zł': 'PLN', 'Kč': 'CZK', 'RSD': 'RSD', 'din.': 'RSD', 'Ft': 'HUF', '฿': 'THB', '₫': 'VND', '₱': 'PHP', 'CN¥': 'CNY', 'MX$': 'MXN', 'EUR': 'EUR', 'USD': 'USD', 'GBP': 'GBP' };
const symbols = Object.keys(currencies).sort((a, b) => b.length - a.length);
/** { value, format } or null. "1,234.50", "$12", "12%" and "-3"; "007" or "+381…" are text, their form carries meaning. */
export function parseNumber(source) {
  let text = String(source).trim().replace(/[\u202f\u00a0]/g, ' '), format = 'number', sign = 1; if (!text) return null;
  if (/^\(.*\)$/.test(text)) return null;
  if (/^[-−]/.test(text)) { sign = -1; text = text.slice(1).trim(); }
  const symbol = symbols.find(item => text.startsWith(item) || text.endsWith(item));
  if (symbol) { text = (text.startsWith(symbol) ? text.slice(symbol.length) : text.slice(0, -symbol.length)).trim(); format = currencies[symbol]; if (/^[-−]/.test(text)) { sign = -1; text = text.slice(1); } }
  else if (text.endsWith('%')) { text = text.slice(0, -1).trim(); format = 'percent'; }
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) { text = text.replace(/,/g, ''); if (format === 'number') format = 'comma'; }
  else if (symbol && /^\d{1,3}(\.\d{3})*(,\d{1,2})$/.test(text)) text = text.replace(/\./g, '').replace(',', '.');
  if (!/^(0|[1-9]\d{0,14})(\.\d+)?$/.test(text) && !/^\d(\.\d+)?e[+-]?\d{1,2}$/i.test(text)) return null;
  const value = sign * Number(text); if (!Number.isFinite(value)) return null;
  return { value: format === 'percent' ? Number((value / 100).toPrecision(15)) : value, format };
}
const splitList = value => String(value).split(/,\s+|,(?=\S)/).map(item => item.trim()).filter(Boolean);
const yes = new Set(['yes', 'true', '☑', '☑️', '✅', '✔', 'x', 'checked']), no = new Set(['no', 'false', '☐', '⬜', '❌', 'unchecked', '']);
const groupOf = name => /^(done|complete[d]?|closed|shipped|finished|resolved|cancel?led|archived|won|lost|published|erledigt|fertig|готово|urađeno|završeno)$/i.test(name) ? 'complete' : /^(in progress|doing|started|in review|review|active|testing|blocked|waiting|ongoing|in arbeit|в работе|u toku)$/i.test(name) ? 'in_progress' : 'todo';
const palette = ['gray', 'blue', 'green', 'yellow', 'orange', 'red', 'purple', 'pink', 'brown'];
export const optionsOf = names => [...new Set(names)].map((name, index) => ({ name, color: palette[index % palette.length] }));

/** Column name and its text values to { type, values, …property fields }. `title` columns are never changed. */
export function guessColumn(name, source) {
  const texts = source.map(value => String(value ?? '').trim()), filled = texts.filter(Boolean), label = name.trim().toLowerCase();
  const keep = { type: 'text', values: source.map(value => value === '' ? null : value ?? null) };
  if (!filled.length) return keep;
  const every = test => filled.every(test), numbers = filled.map(parseNumber);
  if (filled.length === texts.length && every(value => yes.has(value.toLowerCase()) || no.has(value.toLowerCase())) && new Set(filled.map(value => value.toLowerCase())).size <= 2 && /^(yes|no|true|false|☑️?|☐|✅|⬜)$/i.test(filled[0]) && every(value => value.length > 1 || !/^[a-z]$/i.test(value))) return { type: 'checkbox', values: texts.map(value => yes.has(value.toLowerCase())) };
  if (numbers.every(Boolean)) {
    const formats = new Set(numbers.map(number => number.format)); formats.delete('number'); if (formats.has('comma') && formats.size > 1) formats.delete('comma');
    if (formats.size <= 1 && (!formats.has('percent') || numbers.every(number => number.format === 'percent'))) return { type: 'number', numberFormat: [...formats][0] || 'number', values: texts.map(value => value ? parseNumber(value).value : null) };
  }
  const order = dateOrder(filled), dates = filled.map(value => parseDate(value, order.order));
  if (dates.every(Boolean)) return { type: 'date', unclear: order.unclear, values: texts.map(value => value ? parseDate(value, order.order) : null) };
  if (every(value => /^https?:\/\/\S+$/i.test(value))) return { type: 'url', values: texts.map(value => value || null) };
  if (every(value => /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(value))) return { type: 'email', values: texts.map(value => value || null) };
  if (/phone|mobile|telefon|tel\b|телефон|電話/.test(label) && every(value => /^[+()\d\s./-]{5,30}$/.test(value))) return { type: 'phone', values: texts.map(value => value || null) };
  if (/^(person|people|assignee|assigned to|owner|created by|last edited by|members?|author|zuständig)$/.test(label) && every(value => value.length < 200)) return { type: /^created by$/.test(label) ? 'created_by' : /^last edited by$/.test(label) ? 'last_edited_by' : 'person', values: texts.map(value => splitList(value).map(item => ({ name: item }))) };
  const distinct = new Set(filled), short = every(value => value.length <= 100 && !/[\n\r]/.test(value)), listed = filled.map(splitList), tokens = listed.flat(), words = new Set(tokens);
  if (!short) return keep;
  if (/^(status|state|stage|phase|статус)$/.test(label) && distinct.size <= 15 && every(value => !value.includes(','))) return { type: 'status', options: optionsOf(filled).map(option => ({ ...option, group: groupOf(option.name), color: { todo: 'gray', in_progress: 'blue', complete: 'green' }[groupOf(option.name)] })), values: texts.map(value => value || null) };
  const tags = /^(tags?|labels?|categor(y|ies)|type|topics?|keywords?|genres?|priority|теги?|ознаке)$/.test(label);
  if (filled.some(value => value.includes(',')) && listed.every((list, index) => list.join(', ') === filled[index].replace(/,\s*/g, ', ')) && words.size <= 60 && every(value => splitList(value).every(item => item.length <= 40)) && (tags || tokens.length >= words.size * 2)) return { type: 'multi_select', options: optionsOf(tokens), values: texts.map(splitList) };
  if (every(value => value.length <= 60 && !value.includes(',')) && distinct.size <= 30 && (tags && filled.length > 1 || filled.length >= 4 && distinct.size <= filled.length / 2)) return { type: /^(tags|labels|categories|topics|keywords|genres)$/.test(label) ? 'multi_select' : 'select', options: optionsOf(filled), values: texts.map(value => /^(tags|labels|categories|topics|keywords|genres)$/.test(label) ? (value ? [value] : []) : value || null) };
  return keep;
}
// Jira repeats a column for every label, comment or sprint; Asana and others put an ID first and the name later.
const titleNames = /^(name|title|summary|task|task name|item|item name|subject|card name|titel|название|naziv)$/i, idNames = /^(#|id|key|task id|issue id|issue key|item id|card id)$/i;
function shapeTable(headers, entries) {
  const names = headers.map(header => String(header ?? '').trim()), groups = new Map();
  names.forEach((name, index) => { const key = name.toLowerCase(); if (!name) groups.set(`\0${index}`, [index]); else groups.set(key, [...(groups.get(key) || []), index]); });
  if ([...groups.values()].some(list => list.length > 1)) {
    const columns = [...groups.values()];
    headers = columns.map(list => names[list[0]]); entries = entries.map(entry => columns.map(list => { const parts = list.map(index => String(entry[index] ?? '').trim()).filter(Boolean); return list.length === 1 ? entry[list[0]] ?? '' : parts.join(/comment|note|description/i.test(names[list[0]]) ? '\n\n' : ', '); }));
  }
  const title = headers.findIndex(name => titleNames.test(String(name).trim()));
  if (title > 0 && (idNames.test(String(headers[0]).trim()) || entries.every(entry => /^[\w-]*\d[\w-]*$/.test(String(entry[0] ?? '').trim())))) { const order = [title, ...headers.map((_, index) => index).filter(index => index !== title)]; headers = order.map(index => headers[index]); entries = entries.map(entry => order.map(index => entry[index] ?? '')); }
  return { headers, entries };
}
/** A whole table to a LocalFlow database without rows' pages: { properties, rows:[{values}] , unclear } */
export function guessTable(headers, entries) {
  ({ headers, entries } = shapeTable(headers, entries));
  const used = new Set(), unclear = [];
  const names = headers.map((header, index) => { const base = String(header ?? '').trim() || (index ? `Column ${index + 1}` : 'Name'); let name = base, count = 2; while (used.has(name.toLowerCase())) name = `${base} ${count++}`; used.add(name.toLowerCase()); return name; });
  if (!names.length) names.push('Name');
  const width = Math.max(names.length, ...entries.slice(0, 5000).map(entry => entry.length)); while (names.length < width) names.push(`Column ${names.length + 1}`);
  const properties = [], rows = entries.map(() => ({ values: {} }));
  names.forEach((name, index) => {
    const id = `p${index}`, source = entries.map(entry => entry[index] ?? '');
    if (!index) { properties.push({ id, name, type: 'title' }); source.forEach((value, row) => { rows[row].values[id] = value; }); return; }
    const { values, unclear: doubt, ...fields } = guessColumn(name, source); if (doubt) unclear.push(name);
    properties.push({ id, name, ...fields }); values.forEach((value, row) => { rows[row].values[id] = value; });
  });
  return { properties, rows, unclear };
}
