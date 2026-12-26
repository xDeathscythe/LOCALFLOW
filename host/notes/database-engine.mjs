// Filters, sorts, groups, calculations, charts, formulas and rollups over rows. Shared by the store and the interface: no node imports.
import { FormulaPage, checkFormula, evaluateFormula, formulaProgram } from './formula-language.mjs';
import { dayKey, dayMs, dayNumber, dayText, displayValue, formatDate, formatNumber, isEmpty, plainText, isRich, readDate, readNumber, roundNumber, shiftDay, sortedOptions, statusGroup, statusGroups, uniqueIdText, verificationState, weekday, addDate, isoWeek } from './database-values.mjs';
export { displayValue, isEmpty } from './database-values.mjs';

// ---------- filters ----------
const lower = value => displayValue(value).toLocaleLowerCase();
const listOf = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
/** A formula or rollup that is not set up yet: its empty cells stay empty instead of showing an error; a value kept from an import still shows what is missing. */
const unfinished = message => Object.assign(new Error(message), { unfinished: true });
const isDate = value => value !== null && typeof value === 'object' && !Array.isArray(value) && 'start' in value;
const today = context => dayText(new Date(context.now ?? Date.now()));
const relativeDays = { today: key => key, tomorrow: key => shiftDay(key, 1), yesterday: key => shiftDay(key, -1), week_ago: key => shiftDay(key, -7), week_from_now: key => shiftDay(key, 7), month_ago: key => addDate(key, -1, 'months'), month_from_now: key => addDate(key, 1, 'months') };
const inactive = Symbol('no value yet');
function expectedValue(value, context) {
  if (value === undefined || value === null || value === '') return inactive;
  if (Array.isArray(value)) { const list = value.map(item => expectedValue(item, context)).filter(item => item !== inactive).flat(); return list.length ? list : inactive; }
  if (typeof value !== 'object') return value;
  if (value.relative) return relativeDays[value.relative]?.(today(context)) ?? inactive;
  if (value.me) return { id: 'me', name: context.me?.name || '' };
  if (value.thisPage) return context.pageId || inactive;
  if (value.variable) { const found = context.variables?.[value.variable]; return expectedValue(Array.isArray(found) ? found.map(item => item?.page || item) : found?.page || found, context); }
  return value;
}
/** First and last day of a relative range. */
export function relativeRange(value, now = Date.now()) {
  const key = dayText(new Date(now)), unit = ['week', 'month', 'year'].includes(value?.unit) ? value.unit : 'day', count = Math.max(1, Math.min(36500, Math.trunc(Number(value?.count) || 1)));
  const custom = value?.value === 'custom' || ['past', 'next', 'future'].includes(value?.direction) && value?.value !== 'this';
  if (custom) return value.direction === 'past' || !value.direction ? [addDate(key, -count, unit), key] : [key, addDate(key, count, unit)];
  if (unit === 'week') { const start = shiftDay(key, 1 - weekday(key)); return [start, shiftDay(start, 6)]; }
  if (unit === 'month') return [`${key.slice(0, 7)}-01`, shiftDay(addDate(`${key.slice(0, 7)}-01`, 1, 'months'), -1)];
  if (unit === 'year') return [`${key.slice(0, 4)}-01-01`, `${key.slice(0, 4)}-12-31`];
  return [key, key];
}
const samePerson = (actual, expected) => { const a = typeof actual === 'object' && actual ? actual : { name: String(actual) }, b = typeof expected === 'object' && expected ? expected : { id: String(expected), name: String(expected) }; return Boolean((a.id && (a.id === b.id || a.id === expected)) || (a.name && b.name && a.name.toLocaleLowerCase() === b.name.toLocaleLowerCase()) || (a.email && a.email === expected)); };
const sameEntry = (actual, expected) => actual !== null && typeof actual === 'object' && !isRich(actual) ? actual.page ? actual.page === expected || lower(actual) === lower(expected) : samePerson(actual, expected) : lower(actual) === lower(expected);
function compareDate(actual, operator, expected, part) {
  const value = part === 'end' && isDate(actual) && actual.end ? { start: actual.end, timeZone: actual.timeZone } : actual;
  const wanted = isDate(expected) ? expected.start : expected, date = readDate(wanted, expected?.timeZone); if (!date) return false;
  if (operator === 'between') { const key = dayKey(value), to = dayKey(expected.end || expected.start); return Boolean(key) && key >= dayKey(wanted) && key <= to; }
  let order; if (date.day) { const key = dayKey(value); if (!key) return false; order = key < wanted ? -1 : key > wanted ? 1 : 0; }
  else { const mine = readDate(isDate(value) ? value.start : value, value?.timeZone); if (!mine) return false; order = Math.sign(Math.floor(mine.time / 60000) - Math.floor(date.time / 60000)); }
  return { is: order === 0, before: order < 0, after: order > 0, on_or_before: order <= 0, on_or_after: order >= 0, gt: order > 0, lt: order < 0, gte: order >= 0, lte: order <= 0 }[operator];
}
const numeric = value => typeof value === 'number' ? value : isEmpty(value) || typeof value === 'object' ? NaN : Number(typeof value === 'string' && /^[\p{L}\d_]+-\d+$/u.test(value) ? value.split('-').pop() : value);
function testOne(actual, operator, expected, condition, property, context) {
  const type = property?.type, dated = isDate(actual) || ['date', 'created_time', 'last_edited_time'].includes(type);
  switch (operator) {
    case 'is': return listOf(expected).some(value => {
      if (type === 'verification') return verificationState(actual, context.now) === (value === 'unverified' ? 'none' : value);
      if (typeof actual === 'boolean' || type === 'checkbox') return Boolean(actual) === (value === true || value === 'true' || value === 'Yes' || value === 1);
      if (dated) return compareDate(actual, 'is', value, condition.part);
      if (Array.isArray(actual)) return actual.some(item => sameEntry(item, value));
      if (type === 'number' || type === 'unique_id' || typeof actual === 'number') { const number = numeric(actual), wanted = type === 'unique_id' ? numeric(value) : typeof value === 'number' ? value : readNumber(value); if (wanted !== null && !Number.isNaN(number)) return number === wanted; }
      return sameEntry(actual, value);
    });
    case 'contains': return listOf(expected).some(value => Array.isArray(actual) ? actual.some(item => sameEntry(item, value)) || (property && ['files', 'formula', 'rollup'].includes(property.type) && lower(actual).includes(lower(value)))
      : type === 'place' ? `${actual?.name || ''} ${actual?.address || ''}`.toLocaleLowerCase().includes(lower(value)) : lower(type === 'unique_id' ? uniqueIdText(property, actual) : actual).includes(lower(value)));
    case 'starts_with': return lower(actual).startsWith(lower(expected)); case 'ends_with': return lower(actual).endsWith(lower(expected));
    case 'gt': case 'gte': case 'lt': case 'lte': {
      if (dated) return compareDate(actual, operator, expected, condition.part);
      const a = numeric(actual), b = typeof expected === 'number' ? expected : type === 'unique_id' ? numeric(expected) : readNumber(expected) ?? NaN; return operator === 'gt' ? a > b : operator === 'gte' ? a >= b : operator === 'lt' ? a < b : a <= b;
    }
    case 'before': case 'after': case 'on_or_before': case 'on_or_after': return compareDate(actual, operator, expected, condition.part);
    case 'between': if (dated || isDate(expected)) return compareDate(actual, 'between', expected, condition.part); { const value = numeric(actual), [from, to] = Array.isArray(expected) ? expected : [expected.from, expected.to]; return value >= (from ?? -Infinity) && value <= (to ?? Infinity); }
    case 'relative_date': { const [from, to] = relativeRange(expected, context.now), key = dayKey(condition.part === 'end' && actual?.end ? { ...actual, start: actual.end } : actual); return Boolean(key) && key >= from && key <= to; }
    default: throw new Error(`Unsupported condition: ${operator}`);
  }
}
/** Turns a filter into a quick test of row values. context: properties, now, me {name}, pageId, variables. */
export function compileFilter(filter, context = {}) {
  if (!filter) return () => true;
  if (filter.filters) { const tests = filter.filters.map(item => compileFilter(item, context)); return !tests.length ? () => true : filter.operator === 'or' ? values => tests.some(test => test(values)) : values => tests.every(test => test(values)); }
  const property = context.properties?.find(item => item.id === filter.property), { operator } = filter, id = filter.property;
  if (operator === 'empty') return values => property?.type === 'checkbox' ? !values[id] : isEmpty(values[id]); if (operator === 'not_empty') return values => property?.type === 'checkbox' ? Boolean(values[id]) : !isEmpty(values[id]);
  const expected = expectedValue(filter.value, context); if (expected === inactive || (Array.isArray(expected) && !expected.length && operator !== 'between')) return () => true;
  const negative = { is_not: 'is', not_contains: 'contains' }[operator], positive = negative || operator, group = filter.group && property;
  const single = value => testOne(group ? statusGroup(property, value) : value, positive, expected, filter, property, context);
  // Lists of a rollup or formula: any (default), every or none of the entries.
  const listed = property && ['rollup', 'formula'].includes(property.type), test = value => {
    if (listed && Array.isArray(value) && (filter.quantifier || !['is', 'contains'].includes(positive))) return filter.quantifier === 'every' ? value.length > 0 && value.every(item => single(item) !== Boolean(negative)) : filter.quantifier === 'none' ? !value.some(item => single(item) !== Boolean(negative)) : value.some(item => single(item) !== Boolean(negative));
    return single(value) !== Boolean(negative);
  };
  return values => test(values[id]);
}
export const matches = (values, filter, context) => compileFilter(filter, context)(values);
export const filterFields = filter => filter?.filters ? filter.filters.flatMap(filterFields) : filter?.property ? [filter.property] : [];
/** Whether a condition of this kind may be used on the property; the interface builds its menus from it. */
export function operatorsFor(property, resultType) {
  const text = ['is', 'is_not', 'contains', 'not_contains', 'starts_with', 'ends_with', 'empty', 'not_empty'], number = ['is', 'is_not', 'gt', 'lt', 'gte', 'lte', 'between', 'empty', 'not_empty'], date = ['is', 'before', 'after', 'on_or_before', 'on_or_after', 'between', 'relative_date', 'empty', 'not_empty'], list = ['contains', 'not_contains', 'empty', 'not_empty'];
  switch (property.type) {
    case 'number': case 'unique_id': return number; case 'select': case 'status': return ['is', 'is_not', 'empty', 'not_empty']; case 'multi_select': case 'person': case 'created_by': case 'last_edited_by': case 'relation': return list;
    case 'date': case 'created_time': case 'last_edited_time': return date; case 'checkbox': return ['is', 'is_not']; case 'files': return ['empty', 'not_empty']; case 'verification': return ['is', 'is_not']; case 'place': return list; case 'button': return [];
    case 'formula': case 'rollup': return { number, date, checkbox: ['is', 'is_not'], person: list, page: list, list: ['contains', 'not_contains', 'is', 'is_not', 'gt', 'lt', 'before', 'after', 'empty', 'not_empty'] }[resultType] || text;
    default: return text;
  }
}

// ---------- calculations ----------
const flatValues = values => values.flatMap(value => Array.isArray(value) ? value : isEmpty(value) ? [] : [value]);
const entryKey = value => value !== null && typeof value === 'object' ? isDate(value) ? `d${value.start}|${value.end || ''}` : value.page || value.id || displayValue(value) : `${typeof value}${value}`;
export const uniqueValues = values => { const seen = new Set(); return values.filter(value => { const key = entryKey(value); return !seen.has(key) && seen.add(key); }); };
const dateEntries = values => flatValues(values).flatMap(value => { const start = readDate(value), end = isDate(value) && value.end ? readDate(value.end, value.timeZone) : null; return start ? [{ time: start.time, text: isDate(value) ? value.start : value, key: dayKey(value) }, ...(end ? [{ time: end.time, text: value.end, key: dayKey(value, 'end') }] : [])] : []; });
/** One aggregation over the values of all rows. Percentages are fractions; property names the property the values come from. */
export function calculate(aggregation, values, property, options = {}) {
  const total = values.length, checkbox = property?.type === 'checkbox', filled = () => values.filter(value => !isEmpty(value) && !(checkbox && !value)).length, share = count => total ? count / total : 0;
  const numbers = () => flatValues(values).filter(value => typeof value !== 'boolean').map(value => typeof value === 'number' ? value : typeof value === 'object' ? NaN : Number(value)).filter(Number.isFinite);
  switch (aggregation) {
    case undefined: case 'none': return null;
    case 'count': return total; case 'count_values': return flatValues(values).length; case 'count_unique': return uniqueValues(flatValues(values)).length;
    case 'show': return values.flat().filter(value => value != null); case 'show_unique': return uniqueValues(values.flat().filter(value => !isEmpty(value)));
    case 'empty': return total - filled(); case 'not_empty': return filled(); case 'percent_empty': return share(total - filled()); case 'percent_not_empty': return share(filled());
    case 'checked': return values.filter(value => value === true).length; case 'unchecked': return total - values.filter(value => value === true).length;
    case 'percent_checked': return share(values.filter(value => value === true).length); case 'percent_unchecked': return total ? 1 - share(values.filter(value => value === true).length) : 0;
    case 'count_per_group': case 'percent_per_group': { const wanted = new Set(options.groupValues || []), count = values.filter(value => listOf(value).some(item => wanted.has(item) || wanted.has(statusGroup(property, item)))).length; return aggregation === 'count_per_group' ? count : share(count); }
    case 'sum': return roundNumber(numbers().reduce((a, b) => a + b, 0), 10); case 'average': { const list = numbers(); return list.length ? roundNumber(list.reduce((a, b) => a + b, 0) / list.length, 10) : null; }
    case 'median': { const list = numbers().sort((a, b) => a - b), middle = list.length >> 1; return list.length ? list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2 : null; }
    case 'min': case 'max': case 'range': { const list = numbers(); if (!list.length) return null; let low = Infinity, high = -Infinity; for (const value of list) { if (value < low) low = value; if (value > high) high = value; } return aggregation === 'min' ? low : aggregation === 'max' ? high : roundNumber(high - low, 10); }
    case 'earliest': case 'latest': { const list = dateEntries(values); if (!list.length) return null; const best = list.reduce((a, b) => (aggregation === 'earliest' ? b.time < a.time : b.time > a.time) ? b : a); return { start: best.text }; }
    case 'date_range': { const list = dateEntries(values).map(entry => entry.key).filter(Boolean).sort(); return list.length ? dayNumber(list.at(-1)) - dayNumber(list[0]) : null; }
    default: throw new Error('Choose how this rollup calculates.');
  }
}

// ---------- formulas and rollups ----------
const resultTypes = { title: 'text', text: 'text', number: 'number', select: 'text', status: 'text', date: 'date', checkbox: 'checkbox', url: 'text', email: 'text', phone: 'text', place: 'text', verification: 'text', created_time: 'date', last_edited_time: 'date', unique_id: 'text', button: 'empty' };
/** Type of a property inside formulas: {kind, of?, db?}. find(id) gives another database. */
export function propertyType(property, database, find, depth = 0) {
  if (!property) return undefined; const list = of => ({ kind: 'list', of });
  switch (property.type) {
    case 'multi_select': return list({ kind: 'text' }); case 'files': return list({ kind: 'any' }); case 'person': case 'created_by': case 'last_edited_by': return list({ kind: 'person' }); case 'relation': return list({ kind: 'page', db: property.target });
    case 'unique_id': return { kind: property.prefix ? 'text' : 'number' };
    case 'formula': { if (depth > 20 || !property.expression) return { kind: 'any' }; const check = checkFormula(property.expression, formulaTypes(database, find, depth + 1)); return check.error ? { kind: 'any' } : check.detail; }
    case 'rollup': {
      const relation = database.properties.find(item => item.id === property.relation), target = find?.(relation?.target), source = depth > 20 ? undefined : propertyType(target?.properties.find(item => item.id === property.targetProperty), target, find, depth + 1);
      return ['show', 'show_unique'].includes(property.aggregation) ? list(source?.kind === 'list' ? source.of : source || { kind: 'any' }) : ['earliest', 'latest'].includes(property.aggregation) ? { kind: 'date' } : { kind: 'number' };
    }
    default: return { kind: resultTypes[property.type] || 'any' };
  }
}
export const formulaTypes = (database, find, depth = 0) => ({ type: (name, db) => { const target = db && db !== database.id ? find?.(db) : database; return propertyType(target?.properties.find(property => property.name === name), target, find, depth); } });
/** Older entry point: values by property name. */
export function formula(expression, values, scope) {
  if (!expression) throw new Error('This formula is still empty.');
  return evaluateFormula(expression, { prop: name => values[name] ?? null, has: () => true, ...scope });
}
/** Reads computed values of rows on demand. source: database(id), rows(id, ids) -> [{row, position}], page(pageId), me {name}, now. */
export function createResolver(source) {
  const databases = new Map(), loaded = new Map(), cache = new Map(), visiting = new Set(), now = source.now ?? Date.now();
  const database = id => { if (!databases.has(id)) { const value = id && source.database(id); databases.set(id, value ? { ...value, byId: new Map(value.properties.map(property => [property.id, property])), byName: new Map(value.properties.map(property => [property.name, property])), title: value.properties.find(property => property.type === 'title') } : null); } return databases.get(id); };
  const store = id => { if (!loaded.has(id)) loaded.set(id, new Map()); return loaded.get(id); };
  const fetch = (id, ids) => {
    const known = store(id), missing = [...new Set(ids)].filter(value => !known.has(value));
    if (missing.length) { for (const entry of source.rows(id, missing)) { known.set(entry.row.id, entry); if (entry.row.pageId) known.set(entry.row.pageId, entry); } for (const value of missing) if (!known.has(value)) known.set(value, null); }
    return ids.length === 1 ? [known.get(ids[0])].filter(Boolean) : [...new Set(ids.map(value => known.get(value)).filter(Boolean))].sort((a, b) => a.position - b.position);
  };
  const add = (id, rows) => { const known = store(id); rows.forEach((row, position) => { const entry = { row, position: row.position ?? position }; known.set(row.id, entry); if (row.pageId) known.set(row.pageId, entry); }); };
  const person = by => by === 'me' || !by ? { id: 'me', name: source.me?.name || 'Me' } : { name: by };
  const title = (db, row) => row.values[database(db)?.title?.id];
  const pageOf = (db, row) => new FormulaPage(row.pageId || row.id, () => title(db, row), name => { const property = database(db).byName.get(name); if (!property) throw new Error(`Unknown property: ${name}`); return forFormula(db, row, property); }, db);
  function forFormula(db, row, property) {
    const result = value(db, row, property);
    switch (property.type) {
      case 'relation': return listOf(result).length && database(property.target) ? fetch(property.target, listOf(result)).map(entry => pageOf(property.target, entry.row)) : [];
      case 'multi_select': case 'person': case 'files': case 'created_by': case 'last_edited_by': return listOf(result).map(item => property.type === 'person' && typeof item === 'string' ? { name: item } : item?.id === 'me' ? person('me') : item);
      case 'checkbox': return Boolean(result); case 'number': return typeof result === 'string' && result.trim() ? readNumber(result) : result ?? null; case 'date': return typeof result === 'string' ? result ? { start: result } : null : isEmpty(result) ? null : result;
      case 'unique_id': return result == null ? null : property.prefix ? uniqueIdText(property, result) : result; case 'place': return displayValue(result); case 'verification': return verificationState(result, now); case 'button': return null;
      case 'rollup': case 'formula': return asPages(result); case 'title': case 'text': case 'url': case 'email': case 'phone': case 'select': case 'status': return isRich(result) ? result : displayValue(result);
      default: return result ?? null;
    }
  }
  // Pages in results stay usable for map(current.prop("…")) of a further formula.
  const asPages = value => Array.isArray(value) ? value.map(asPages) : value?.page && value.db ? (entry => entry ? pageOf(value.db, entry.row) : null)(fetch(value.db, [value.page])[0]) : value;
  function value(db, row, property) {
    if (!property) throw new Error('Related property is unavailable.');
    switch (property.type) {
      case 'created_time': { const text = row.values[property.id] ?? row.createdAt ?? source.page?.(row.pageId)?.updatedAt; return typeof text === 'string' ? { start: text } : text ?? null; }
      case 'last_edited_time': { const edited = row.values[property.id] ?? row.editedAt, page = source.page?.(row.pageId)?.updatedAt; if (edited && typeof edited === 'object') return edited; const text = edited && page ? edited > page ? edited : page : edited || page || row.createdAt; return text ? { start: text } : null; }
      case 'created_by': return row.values[property.id] ?? [person(row.createdBy)]; case 'last_edited_by': return row.values[property.id] ?? [person(row.editedBy || row.createdBy)];
      case 'formula': case 'rollup': break; default: return row.values[property.id];
    }
    const key = `${db}\n${row.id}\n${property.id}`, known = cache.get(key);
    if (known) { if (known.error) throw known.error; return known.value; }
    if (visiting.has(key)) throw new Error('Circular formula or rollup'); visiting.add(key);
    try { const result = property.type === 'formula' ? runFormula(db, row, property) : runRollup(db, row, property); cache.set(key, { value: result }); return result; }
    catch (error) { cache.set(key, { error }); throw error; } finally { visiting.delete(key); }
  }
  const formulaScope = (db, row) => { const target = database(db); return { now, me: person('me'), page: pageOf(db, row), has: name => target.byName.has(name), prop: name => forFormula(db, row, target.byName.get(name)) }; };
  const withDatabase = (result, depth = 0) => Array.isArray(result) ? result.map(item => withDatabase(item, depth + 1)) : result instanceof FormulaPage ? { page: result.id, name: result.name, db: result.db } : result;
  function runFormula(db, row, property) {
    if (!property.expression) throw unfinished('This formula is still empty.');
    const raw = evaluateFormula(property.expression, formulaScope(db, row), { raw: true });
    if (typeof raw === 'number' && !Number.isFinite(raw)) throw new Error('Formula result is not finite.'); return withDatabase(raw ?? null);
  }
  function runRollup(db, row, property) {
    const relation = database(db).byId.get(property.relation), target = database(relation?.target); if (!relation || !target) throw unfinished('Choose a relation for this rollup.');
    const records = fetch(target.id, listOf(row.values[relation.id])), source = target.byId.get(property.targetProperty), aggregation = property.aggregation;
    if (aggregation === 'count') return records.length; if (!source) throw unfinished('Choose the property to roll up.');
    const values = records.map(entry => { const result = value(target.id, entry.row, source); return source.type === 'relation' && ['show', 'show_unique'].includes(aggregation) ? withDatabase(forFormula(target.id, entry.row, source)) : ['created_by', 'last_edited_by', 'person'].includes(source.type) ? listOf(result) : source.type === 'unique_id' && ['show', 'show_unique'].includes(aggregation) ? uniqueIdText(source, result) : source.type === 'verification' ? verificationState(result, now) : result; });
    return calculate(aggregation, values, source, property);
  }
  /** Loads the linked rows a set of properties needs in few queries. */
  function prepare(db, rows, properties, seen = new Set()) {
    const target = database(db); if (!target || !rows.length) return;
    for (const property of properties) {
      const key = `${db}\n${property?.id}`; if (!property || seen.has(key)) continue; seen.add(key);
      if (property.type === 'formula' && property.expression) {
        let names; try { names = formulaProgram(property.expression).names; } catch { continue; }
        const used = [...names].map(name => target.byName.get(name)).filter(Boolean); prepare(db, rows, used, seen);
        for (const relation of used) if (relation.type === 'relation' && database(relation.target)) { const linked = fetch(relation.target, rows.flatMap(row => listOf(row.values[relation.id]))).map(entry => entry.row), other = database(relation.target); prepare(relation.target, linked, [...names].map(name => other.byName.get(name)).filter(item => item && item.id !== other.title?.id), new Set(seen)); }
      } else if (property.type === 'rollup') { const relation = target.byId.get(property.relation), other = database(relation?.target); if (other) prepare(other.id, fetch(other.id, rows.flatMap(row => listOf(row.values[relation.id]))).map(entry => entry.row), [other.byId.get(property.targetProperty)], seen); }
      else if (property.type === 'relation' && database(property.target)) fetch(property.target, rows.flatMap(row => listOf(row.values[property.id])));
    }
  }
  return {
    now, database, add, fetch, prepare, value, formulaScope, forFormula, title,
    get(db, row, id) { const property = database(db).byId.get(id); if (!property) return undefined; try { return value(db, row, property); } catch { return property.type === 'formula' || property.type === 'rollup' ? row.values[id] : undefined; } },
    label(db, id) { const entry = fetch(db, [id])[0]; return entry ? displayValue(title(db, entry.row)) || 'Untitled' : ''; },
    row(db, row, properties = database(db).properties) { const values = { ...row.values }, errors = {}; for (const property of properties) try { const result = value(db, row, property); if (result !== undefined) values[property.id] = clean(result); } catch (error) { if (!error.unfinished || !isEmpty(row.values[property.id])) errors[property.id] = error.message; } return { ...row, values, errors }; },
  };
}
const clean = value => Array.isArray(value) ? value.map(clean) : value?.page && 'db' in value ? { page: value.page, name: value.name } : value;
/** A resolver over databases that are completely in memory. */
export function memoryResolver(database, databases = [], options = {}) {
  const all = new Map([...databases, database].map(value => [value.id, value])), indexes = new Map();
  const index = id => { if (!indexes.has(id)) { const map = new Map(); all.get(id)?.rows.forEach((row, position) => { const entry = { row, position }; for (const key of new Set([row.id, row.pageId])) if (key !== undefined) { if (!map.has(key)) map.set(key, []); map.get(key).push(entry); } }); indexes.set(id, map); } return indexes.get(id); };
  return createResolver({ ...options, database: id => all.get(id), rows: (id, ids) => ids.flatMap(value => index(id).get(value) || []) });
}
export function computedRows(database, databases = [], options = {}) {
  const resolver = memoryResolver(database, databases, options); resolver.prepare(database.id, database.rows, database.properties); return database.rows.map(row => resolver.row(database.id, row));
}

// ---------- sorting ----------
const collator = new Intl.Collator(undefined, { numeric: true });
/** Value a property is sorted by: number, text or null for empty. */
export function sortKey(property, context = {}) {
  const position = new Map(sortedOptions(property).map((option, index) => [option.name, index])), rank = name => position.get(name) ?? position.size;
  return value => {
    if (property?.type === 'checkbox') return value === true ? 1 : 0; if (isEmpty(value)) return null;
    switch (property?.type) {
      case 'select': case 'status': return rank(displayValue(value)); case 'multi_select': return listOf(value).map(item => String(rank(item)).padStart(4, '0')).sort().join();
      case 'relation': return listOf(value).map(id => context.label?.(property.target, id) || '').filter(Boolean).join(', ') || null;
      case 'verification': return { verified: 0, expired: 1, none: 2 }[verificationState(value, context.now)];
    }
    if (typeof value === 'number') return value; if (typeof value === 'boolean') return Number(value); if (isDate(value) || ['date', 'created_time', 'last_edited_time'].includes(property?.type)) return readDate(value)?.time ?? displayValue(value);
    if (Array.isArray(value) && value.length === 1 && (typeof value[0] === 'number' || isDate(value[0]))) return typeof value[0] === 'number' ? value[0] : readDate(value[0])?.time ?? null;
    return displayValue(value);
  };
}
/** Stable sort in place; empty values come last in both directions. options.get(row, property id) reads computed values. */
export function sortRows(rows, sorts = [], options = {}) {
  if (!sorts?.length) return rows;
  const get = options.get || ((row, id) => row.values[id]);
  const columns = sorts.map(sort => { const property = options.properties?.find(item => item.id === sort.property), key = sortKey(property, options), keys = new Map(); let texts = false, numbers = false; for (const row of rows) { const value = key(get(row, sort.property)); keys.set(row, value); if (typeof value === 'string') texts = true; else if (value !== null) numbers = true; } if (texts && numbers) for (const [row, value] of keys) if (value !== null) keys.set(row, displayValue(get(row, sort.property))); return { keys, texts, sign: sort.direction === 'desc' ? -1 : 1 }; });
  return rows.sort((a, b) => { for (const { keys, texts, sign } of columns) { const x = keys.get(a), y = keys.get(b); if (x === null || y === null) { if (x === y) continue; return x === null ? 1 : -1; } const order = texts ? collator.compare(x, y) : x - y; if (order) return order * sign; } return 0; });
}
export function queryRows(database, view, databases = [], options = {}) {
  const context = { ...options, properties: database.properties }, test = compileFilter(view?.filter, context), rows = computedRows(database, databases, options).filter(row => test(row.values));
  const names = new Map(); return sortRows(rows, view?.sorts, { ...context, label: (target, id) => { if (!names.has(target)) { const other = databases.find(item => item.id === target) || (target === database.id ? database : null), title = other?.properties.find(item => item.type === 'title')?.id, map = new Map(); for (const row of other?.rows || []) for (const key of [row.id, row.pageId]) if (key) map.set(key, displayValue(row.values[title])); names.set(target, map); } return names.get(target).get(id) || ''; } });
}

// ---------- groups ----------
const monthLabel = key => formatDate({ start: `${key}-01` }, { dateFormat: 'full' }).replace(/ 1, /, ' ');
const relativeGroups = [['last_30', -30, -8, 'Last 30 days'], ['last_7', -7, -2, 'Last 7 days'], ['yesterday', -1, -1, 'Yesterday'], ['today', 0, 0, 'Today'], ['tomorrow', 1, 1, 'Tomorrow'], ['next_7', 2, 7, 'Next 7 days'], ['next_30', 8, 30, 'Next 30 days']];
const dateGroup = (key, by, context) => {
  if (by === 'relative') { const days = dayNumber(key) - dayNumber(today(context)), found = relativeGroups.find(([, from, to]) => days >= from && days <= to); if (found) return { key: found[0], label: found[3], rank: dayNumber(today(context)) + found[1] }; by = 'month'; }
  if (by === 'day') return { key, label: formatDate({ start: key }), rank: dayNumber(key) };
  if (by === 'week') { const start = shiftDay(key, 1 - weekday(key)), end = shiftDay(start, 6), a = formatDate({ start }), b = formatDate({ start: end }); return { key: start, label: start.slice(0, 7) === end.slice(0, 7) ? `${a.replace(/, \d+$/, '')} – ${b.replace(/^\S+ /, '')}` : `${a.slice(-4) === b.slice(-4) ? a.replace(/, \d+$/, '') : a} – ${b}`, rank: dayNumber(start), week: isoWeek(start).week }; }
  if (by === 'year') return { key: key.slice(0, 4), label: key.slice(0, 4), rank: dayNumber(`${key.slice(0, 4)}-01-01`) };
  return { key: key.slice(0, 7), label: monthLabel(key.slice(0, 7)), rank: dayNumber(`${key.slice(0, 7)}-01`) };
};
const rangeOf = range => { const from = Number(range?.from), to = Number(range?.to), step = Number(range?.step); return Number.isFinite(from) && Number.isFinite(to) && step > 0 && to > from && (to - from) / step <= 200 ? { from, to, step } : null; };
const numberGroup = (value, grouping, property) => {
  const range = rangeOf(grouping.range), show = number => formatNumber(number, property?.numberFormat, property?.decimals); if (!range) return { key: String(value), label: show(value), rank: value };
  if (value < range.from) return { key: 'below', label: `Below ${show(range.from)}`, rank: -Infinity }; if (value > range.to) return { key: 'above', label: `Above ${show(range.to)}`, rank: Infinity };
  const last = Math.ceil((range.to - range.from) / range.step - 1e-9) - 1, index = Math.min(last, Math.floor(roundNumber((value - range.from) / range.step, 9))), low = roundNumber(range.from + index * range.step, 9); return { key: String(low), label: `${show(low)} – ${show(Math.min(range.to, roundNumber(low + range.step, 9)))}`, rank: low };
};
/** Groups one value belongs to; several for lists. Empty values give the key ''. */
export function groupsOf(property, grouping, value, context = {}) {
  const none = { key: '', label: `No ${property?.name || 'value'}`, rank: Infinity }, type = property?.type;
  if (type === 'checkbox') return [value === true ? { key: 'true', label: 'Checked', rank: 1 } : { key: 'false', label: 'Unchecked', rank: 0 }];
  if (type === 'verification') { const key = verificationState(value, context.now); return [{ key, label: { verified: 'Verified', expired: 'Expired', none: 'Not verified' }[key], rank: { verified: 0, expired: 1, none: 2 }[key] }]; }
  if (isEmpty(value)) return [none];
  if (Array.isArray(value)) { const groups = value.flatMap(item => groupsOf(type === 'relation' ? { ...property, type: 'relation_entry' } : { ...property, type: type === 'multi_select' ? 'select' : 'entry' }, grouping, item, context)); return uniqueGroups(groups); }
  if (type === 'relation' || type === 'relation_entry') return [{ key: String(value), label: context.label?.(property.target, value) || 'Untitled', rank: null }];
  if (type === 'status' && grouping.by === 'group') { const group = statusGroups.find(item => item.key === statusGroup(property, value)); return [group ? { key: group.key, label: group.label, rank: statusGroups.indexOf(group) } : { key: String(value), label: String(value), rank: 9 }]; }
  if (type === 'select' || type === 'status' || type === 'multi_select') { const index = (property.options || []).findIndex(option => option.name === value); return [{ key: displayValue(value), label: displayValue(value), color: property.options?.[index]?.color, rank: null }]; }
  if (type === 'unique_id') return [{ ...numberGroup(Number(value), grouping, null), ...(rangeOf(grouping.range) ? {} : { label: uniqueIdText(property, value) }) }];
  if (typeof value === 'boolean') return [value ? { key: 'true', label: 'Checked', rank: 1 } : { key: 'false', label: 'Unchecked', rank: 0 }];
  if (typeof value === 'number') return [numberGroup(value, grouping, property)];
  if (isDate(value) || ['date', 'created_time', 'last_edited_time'].includes(type)) { const key = dayKey(value); return [key ? dateGroup(key, grouping.by || 'month', context) : none]; }
  if (typeof value === 'object' && !isRich(value)) { const key = String(value.page || value.id || displayValue(value)); return [{ key, label: displayValue(value), rank: null }]; }
  const text = (isRich(value) ? plainText(value) : String(value)).trim(); if (!text) return [none];
  if (grouping.by === 'letter') { const letter = [...text][0].toLocaleUpperCase(); return [{ key: letter, label: letter, rank: null }]; } return [{ key: text, label: text, rank: null }];
}
const uniqueGroups = groups => { const seen = new Set(); return groups.filter(group => !seen.has(group.key) && seen.add(group.key)); };
/** Groups of a property that exist without rows. */
function seedGroups(property, grouping) {
  if (property?.type === 'checkbox') return groupsOf(property, grouping, false).concat(groupsOf(property, grouping, true));
  if (property?.type === 'status' && grouping.by === 'group') return statusGroups.map((group, rank) => ({ ...group, rank }));
  if (['select', 'status', 'multi_select'].includes(property?.type)) return sortedOptions(property).map(option => ({ key: option.name, label: option.name, color: option.color, rank: null, seed: true }));
  const range = ['number', 'unique_id'].includes(property?.type) && rangeOf(grouping.range); if (range) return Array.from({ length: Math.ceil((range.to - range.from) / range.step - 1e-9) }, (_, i) => numberGroup(roundNumber(range.from + i * range.step, 9), grouping, property)); return [];
}
export const viewGrouping = view => view?.group?.property ? view.group : view?.groupBy ? { property: view.groupBy } : undefined;
/** Rows by group in display order: [{key, label, color, hidden, rows}]. get(row, id) reads computed values. */
export function groupRows(rows, property, grouping, get, context = {}) {
  const groups = new Map(), put = group => { if (!groups.has(group.key)) groups.set(group.key, { ...group, place: groups.size, rows: [] }); return groups.get(group.key); };
  for (const group of seedGroups(property, grouping)) put(group);
  for (const row of rows) for (const group of groupsOf(property, grouping, get(row, property.id), context)) put(group).rows.push(row);
  const order = new Map((grouping.order || []).map((key, index) => [key, index])), hidden = new Set(grouping.hidden || []), direction = grouping.sort === 'desc' ? -1 : 1, manual = !grouping.sort || grouping.sort === 'manual';
  const natural = (a, b) => a.rank != null && b.rank != null ? a.rank - b.rank || 0 : a.rank != null ? -1 : b.rank != null ? 1 : collator.compare(a.label, b.label);
  const list = [...groups.values()].filter(group => group.rows.length || (!grouping.hideEmpty && (group.key !== '' || group.seed)));
  list.sort((a, b) => {
    if (manual && (order.has(a.key) || order.has(b.key))) return (order.get(a.key) ?? 1e9) - (order.get(b.key) ?? 1e9) || a.place - b.place;
    if (a.key === '' || b.key === '') return a.key === b.key ? 0 : a.key === '' ? 1 : -1;
    return manual && (a.seed || b.seed) ? a.place - b.place : natural(a, b) * (manual ? 1 : direction);
  });
  return list.map(({ key, label, color, rows: items }) => ({ key, label, ...(color ? { color } : {}), hidden: hidden.has(key), rows: items }));
}
/** A condition that selects the rows of one group, for drilling down. */
export function groupCondition(property, grouping, key, context = {}) {
  const id = property.id, type = property.type; if (key === '') return { property: id, operator: 'empty' };
  if (type === 'status' && grouping.by === 'group') return { property: id, operator: 'is', value: key, group: true };
  if (['multi_select', 'person', 'created_by', 'last_edited_by', 'relation'].includes(type)) return { property: id, operator: 'contains', value: key };
  if (type === 'checkbox' || type === 'verification' || ((type === 'formula' || type === 'rollup') && ['true', 'false'].includes(key))) return { property: id, operator: 'is', value: type === 'verification' ? key : key === 'true' };
  if (key === 'below') return { property: id, operator: 'lt', value: Number(grouping.range.from) }; if (key === 'above') return { property: id, operator: 'gt', value: Number(grouping.range.to) };
  const range = rangeOf(grouping.range); if (range && Number.isFinite(Number(key))) { const low = Number(key), high = roundNumber(low + range.step, 9); return { operator: 'and', filters: [{ property: id, operator: 'gte', value: low }, { property: id, operator: high >= range.to ? 'lte' : 'lt', value: Math.min(high, range.to) }] }; }
  if (type === 'number' || type === 'unique_id') return { property: id, operator: 'is', value: Number(key) };
  const relative = relativeGroups.find(([name]) => name === key), between = (start, end) => ({ property: id, operator: 'between', value: { start, end } });
  if (relative && grouping.by === 'relative') return between(shiftDay(today(context), relative[1]), shiftDay(today(context), relative[2]));
  const by = grouping.by, dated = ['date', 'created_time', 'last_edited_time', 'formula', 'rollup'].includes(type);
  if (dated && /^\d{4}-\d\d-\d\d$/.test(key)) return between(key, by === 'week' ? shiftDay(key, 6) : key);
  if (dated && /^\d{4}-\d\d$/.test(key)) return between(`${key}-01`, shiftDay(addDate(`${key}-01`, 1, 'months'), -1)); if (dated && by === 'year' && /^\d{4}$/.test(key)) return between(`${key}-01-01`, `${key}-12-31`);
  return { property: id, operator: by === 'letter' ? 'starts_with' : 'is', value: key };
}
/** Value that puts a new or moved row into a group; undefined when the group does not say. */
export function groupValue(property, grouping, key, context = {}) {
  if (!property) return undefined; const { type } = property;
  if (key === '') return type === 'checkbox' ? false : ['multi_select', 'person', 'relation'].includes(type) ? [] : null;
  switch (type) {
    case 'select': return key; case 'status': return grouping.by === 'group' ? (property.options || []).find(option => statusGroup(property, option.name) === key)?.name : key; case 'multi_select': return [key]; case 'checkbox': return key === 'true';
    case 'relation': return [key]; case 'person': return [key === 'me' ? { id: 'me', name: context.me?.name || 'Me' } : { id: key, name: key }];
    case 'number': return ['below', 'above'].includes(key) ? undefined : Number(key);
    case 'date': { const relative = relativeGroups.find(([name]) => name === key); return { start: relative ? shiftDay(today(context), relative[1] < 0 && relative[0] !== 'yesterday' ? relative[2] : relative[1]) : key.length === 7 ? `${key}-01` : key.length === 4 ? `${key}-01-01` : key }; }
    case 'title': case 'text': return grouping.by === 'letter' ? undefined : key; case 'url': case 'email': case 'phone': return key; default: return undefined;
  }
}
/** Values a new row needs so that it stays visible under a filter. */
export function valuesFromFilter(filter, properties, context = {}, values = {}) {
  if (!filter) return values;
  if (filter.filters) { if (filter.operator === 'or' && filter.filters.length > 1) return values; for (const item of filter.filters) valuesFromFilter(item, properties, context, values); return values; }
  const property = properties.find(item => item.id === filter.property), expected = expectedValue(filter.value, context); if (!property || expected === inactive || !['is', 'contains', 'on_or_after', 'on_or_before', 'gte', 'lte', 'relative_date', 'starts_with'].includes(filter.operator)) return values;
  const first = Array.isArray(expected) ? expected[0] : expected, exact = ['is', 'contains'].includes(filter.operator), set = value => { if (value !== undefined && value !== null && !(property.id in values)) values[property.id] = value; };
  switch (property.type) {
    case 'select': if (filter.operator === 'is') set(first); break; case 'status': if (filter.operator === 'is') set(filter.group ? (property.options || []).find(option => statusGroup(property, option.name) === first)?.name : first); break;
    case 'multi_select': case 'relation': if (exact) values[property.id] = [...new Set([...(values[property.id] || []), first])]; break;
    case 'person': if (exact) set([typeof first === 'object' ? { id: first.id, name: first.name || 'Me' } : { id: first, name: first }]); break;
    case 'checkbox': if (filter.operator === 'is') set(first === true || first === 'true'); break; case 'number': if (exact || ['gte', 'lte'].includes(filter.operator)) set(readNumber(first)); break;
    case 'date': set(filter.operator === 'relative_date' ? { start: (([from, to]) => { const key = today(context); return key >= from && key <= to ? key : from; })(relativeRange(first, context.now)) } : { start: isDate(first) ? first.start : first }); break;
    case 'text': case 'title': case 'url': case 'email': case 'phone': if (filter.operator !== 'contains' || property.type === 'text') set(displayValue(first)); break;
  }
  return values;
}

// ---------- charts ----------
/** Data of a chart over rows that already passed the filter. */
export function chartData(rows, database, chart, get, context = {}) {
  const find = id => database.properties.find(property => property.id === id), y = chart.y || { aggregation: 'count' }, measured = find(y.property);
  const measure = items => { const value = !measured && y.aggregation !== 'count' ? items.length : calculate(y.aggregation || 'count', items.map(row => measured ? get(row, measured.id) : null), measured); return typeof value === 'number' ? value : isDate(value) ? readDate(value)?.time ?? null : null; };
  const total = measure(rows), xProperty = find(chart.x?.property) || (chart.type === 'number' ? undefined : database.properties.find(property => ['status', 'select'].includes(property.type)));
  if (chart.type === 'number' || !xProperty) return { points: [], series: [], total, rows: rows.length };
  const x = { ...chart.x, property: xProperty.id }, sProperty = find(chart.groupBy?.property), series = new Map(), manual = chart.xSort || (x.sort === 'asc' ? 'x_asc' : x.sort === 'desc' ? 'x_desc' : 'manual');
  let points = groupRows(rows, xProperty, manual === 'x_asc' ? { ...x, sort: 'asc' } : manual === 'x_desc' ? { ...x, sort: 'desc' } : x, get, context).filter(group => !group.hidden && (group.rows.length || !x.hideEmpty)).map(group => ({ key: group.key, label: group.label, value: measure(group.rows) ?? (/^(count|sum)/.test(y.aggregation) ? 0 : null), ...(group.color ? { color: group.color } : {}), filter: groupCondition(xProperty, x, group.key, context), rows: group.rows }));
  if (sProperty) {
    // One order of the series for all points, from all rows.
    for (const group of groupRows(rows, sProperty, chart.groupBy, get, context)) if (!group.hidden && group.rows.length) series.set(group.key, { key: group.key, label: group.label, ...(group.color ? { color: group.color } : {}) });
    if (series.size > 50) for (const key of [...series.keys()].slice(50)) series.delete(key);
    for (const point of points) { const parts = new Map(groupRows(point.rows, sProperty, chart.groupBy, get, context).map(group => [group.key, group])); point.series = [...series.values()].map(entry => ({ ...entry, value: parts.has(entry.key) ? measure(parts.get(entry.key).rows) ?? 0 : 0 })); }
  }
  if (chart.omitZero) points = points.filter(point => point.value);
  if (manual === 'y_asc' || manual === 'y_desc') points.sort((a, b) => ((a.value ?? -Infinity) - (b.value ?? -Infinity) || 0) * (manual === 'y_desc' ? -1 : 1));
  if (chart.cumulative) { let sum = 0; const sums = new Map(); for (const point of points) { sum = roundNumber(sum + (point.value || 0), 10); point.value = sum; for (const entry of point.series || []) { entry.value = roundNumber((sums.get(entry.key) || 0) + entry.value, 10); sums.set(entry.key, entry.value); } } }
  return { points: points.slice(0, 200).map(({ rows: items, ...point }) => point), series: [...series.values()], total, rows: rows.length };
}
export { dayMs };
