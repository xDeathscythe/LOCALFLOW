// The formula language: text -> tokens -> tree -> closures. No eval, no node imports; the interface uses it for the editor.
//   evaluateFormula(expression, scope)  scope: {prop(name), has(name), page, me, now, variables, title(id)}
//   checkFormula(expression, scope)     finds mistakes without running: {type, error?, position?}
import { addDate, dateBetween, dateText, dateUnit, dayKey, displayValue, formatDate, formatNumber, formatPattern, isRich, isoWeek, plainText, readDate, readNumber, roundNumber, safeUrl, weekday } from './database-values.mjs';

export class FormulaError extends Error {
  constructor(message, position, end) { super(message); this.name = 'FormulaError'; if (position !== undefined) { this.position = position; this.end = end ?? position + 1; } }
}
const fail = (message, node) => { throw new FormulaError(message, node?.start, node?.end); };
/** A linked page inside a formula; the store gives `read(name)` for its properties. */
export class FormulaPage { constructor(id, title, read, db) { Object.assign(this, { id, title, read, db }); } get name() { return displayValue(this.title()); } }

// ---------- reading ----------
const quotes = { '"': '"', "'": "'", '“': '”', '„': '“' };
function tokenize(text) {
  const tokens = []; let i = 0;
  const push = (type, value, start) => tokens.push({ type, value, start, end: i });
  while (i < text.length) {
    const start = i, char = text[i];
    if (/\s/.test(char)) { i++; continue; }
    if (text.startsWith('/*', i)) { const end = text.indexOf('*/', i + 2); if (end < 0) throw new FormulaError('This comment is not closed. Add */ at its end.', start, start + 2); i = end + 2; continue; }
    if (text.startsWith('//', i)) { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (quotes[char]) {
      let value = ''; const close = quotes[char]; i++;
      while (i < text.length && text[i] !== close && !(close === '”' && text[i] === '"')) {
        if (text[i] === '\\' && i + 1 < text.length) { const next = text[i + 1]; value += { n: '\n', t: '\t', '\\': '\\' }[next] ?? (next === close || quotes[next] ? next : `\\${next}`); i += 2; } else value += text[i++];
      }
      if (i >= text.length) throw new FormulaError('This text is not closed. Add a quotation mark at its end.', start, text.length);
      i++; push('text', value, start); continue;
    }
    const number = /^(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(text.slice(i, i + 40));
    if (number) { i += number[0].length; push('number', Number(number[0]), start); continue; }
    const name = /^[\p{L}\p{M}_$][\p{L}\p{M}\p{N}_$]*/u.exec(text.slice(i, i + 300));
    if (name) { i += name[0].length; push('name', name[0], start); continue; }
    const operator = /^(?:===|!==|==|!=|>=|<=|&&|\|\||\*\*|≠|≥|≤|[-+*/%^<>!?:(),.[\]])/.exec(text.slice(i, i + 3));
    if (!operator) throw new FormulaError(char === '=' ? 'Use == to compare two values.' : char === '&' || char === '|' ? `Use ${char + char} or the word "${char === '&' ? 'and' : 'or'}".` : `"${char}" is not part of the formula language.`, start, start + 1);
    i += operator[0].length; push('operator', { '===': '==', '!==': '!=', '≠': '!=', '≥': '>=', '≤': '<=', '&&': 'and', '||': 'or', '**': '^' }[operator[0]] || operator[0], start);
  }
  tokens.push({ type: 'end', value: '', start: text.length, end: text.length }); return tokens;
}
const binary = { or: 1, and: 2, '==': 4, '!=': 4, '<': 5, '>': 5, '<=': 5, '>=': 5, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7, '^': 9 };
function parse(text) {
  if (typeof text !== 'string' || !text.trim()) throw new FormulaError('Write a formula.', 0, 0);
  if (text.length > 10000) throw new FormulaError('Formula is too long.', 10000, text.length);
  const tokens = tokenize(text); let at = 0, depth = 0;
  const peek = () => tokens[at], is = value => peek().type === 'operator' && peek().value === value;
  const expect = (value, message) => { if (!is(value)) { const token = peek(); throw new FormulaError(message || (token.type === 'end' ? `"${value}" is missing at the end.` : `Expected "${value}" but found "${text.slice(token.start, token.end)}".`), token.start, token.end); } return tokens[at++]; };
  const node = (type, start, end, rest) => ({ type, start, end, ...rest });
  const list = close => { const items = []; if (is(close)) return items; for (;;) { items.push(expression(0)); if (is(',')) { at++; if (is(close)) return items; continue; } return items; } };
  function expression(level) {
    if (++depth > 200) throw new FormulaError('Formula is nested too deeply.', peek().start);
    let left = unary();
    for (;;) {
      const token = peek(), power = token.type === 'operator' || token.value === 'and' || token.value === 'or' ? binary[token.value] : undefined;
      if (power !== undefined && power > level) { at++; const right = expression(token.value === '^' ? power - 1 : power); left = node('binary', left.start, right.end, { operator: token.value, left, right }); }
      else if (is('?') && level < 1) { at++; const yes = expression(0); expect(':', 'A ? needs a : with the other result.'); const no = expression(0); left = node('call', left.start, no.end, { name: 'if', at: token, args: [left, yes, no] }); }
      else break;
    }
    depth--; return left;
  }
  function unary() {
    const token = peek();
    if (token.type === 'operator' ? ['-', '+', '!'].includes(token.value) : token.type === 'name' && token.value === 'not' && !(tokens[at + 1].value === '(' && tokens[at + 1].type === 'operator')) { at++; const value = expression(token.value === 'not' ? 3 : 8); return node('unary', token.start, value.end, { operator: token.value === 'not' ? '!' : token.value, value }); }
    return postfix(primary());
  }
  function postfix(value) {
    while (is('.')) {
      at++; const name = tokens[at]; if (name.type !== 'name') throw new FormulaError('A function name is missing after the dot.', name.start, name.end);
      at++; if (!is('(')) throw new FormulaError(`Write ${name.value}(…) with brackets.`, name.start, name.end);
      at++; const args = list(')'), end = expect(')', `The bracket of ${name.value}( is not closed.`); value = node('call', value.start, end.end, { name: name.value, at: name, args: [value, ...args], dot: true });
    }
    return value;
  }
  function primary() {
    const token = tokens[at++];
    if (token.type === 'number' || token.type === 'text') return node('literal', token.start, token.end, { value: token.value });
    if (token.type === 'name') {
      if (!is('(')) return token.value === 'true' || token.value === 'false' || token.value === 'null' ? node('literal', token.start, token.end, { value: { true: true, false: false, null: null }[token.value] }) : node('name', token.start, token.end, { name: token.value });
      at++; const args = list(')'), end = expect(')', `The bracket of ${token.value}( is not closed.`); return node('call', token.start, end.end, { name: token.value, at: token, args });
    }
    if (token.value === '(') { const value = expression(0); expect(')', 'A closing bracket is missing.'); return { ...value }; }
    if (token.value === '[') { const items = list(']'), end = expect(']', 'The list is not closed. Add ].'); return node('list', token.start, end.end, { items }); }
    throw new FormulaError(token.type === 'end' ? 'The formula ends too early. A value is missing.' : `A value is missing before "${text.slice(token.start, token.end)}".`, token.start, token.end);
  }
  const tree = expression(0);
  if (peek().type !== 'end') throw new FormulaError(is(')') ? 'This closing bracket has no opening bracket.' : `Unexpected "${text.slice(peek().start, peek().end)}". An operator or comma is missing.`, peek().start, peek().end);
  return tree;
}

// ---------- values ----------
const isDate = value => value !== null && typeof value === 'object' && !Array.isArray(value) && 'start' in value;
const kind = value => value == null ? 'empty' : typeof value === 'boolean' ? 'checkbox' : typeof value === 'number' ? 'number' : typeof value === 'string' || isRich(value) ? 'text' : Array.isArray(value) ? 'list' : value instanceof FormulaPage || value.page ? 'page' : isDate(value) ? 'date' : 'person';
const nouns = { empty: 'nothing', checkbox: 'a checkbox', number: 'a number', text: 'text', list: 'a list', page: 'a page', date: 'a date', person: 'a person', any: 'any value' };
/** Text of a value inside a formula; dates read as "December 25, 2026". */
const textOf = value => value == null ? '' : typeof value === 'string' ? value : typeof value === 'number' ? String(roundNumber(value, 12)) : Array.isArray(value) ? value.map(textOf).join(', ') : isDate(value) ? formatDate(value, { dateFormat: 'full' }) : value instanceof FormulaPage ? value.name : displayValue(value);
const numberOf = value => {
  if (typeof value === 'number') return value; if (value == null || value === '') return 0; if (typeof value === 'boolean') return Number(value);
  if (typeof value === 'string' || isRich(value)) { const number = readNumber(textOf(value)); if (number !== null) return number; throw new Error(`"${textOf(value).slice(0, 40)}" is not a number.`); }
  if (Array.isArray(value) && value.length < 2) return numberOf(value[0]);
  throw new Error(`Expected a number but got ${nouns[kind(value)]}.`);
};
const dateOf = value => {
  if (value == null || value === '') return null; if (Array.isArray(value)) { if (value.length < 2) return dateOf(value[0]); throw new Error('Expected a date but got a list.'); }
  if (isDate(value)) return value.start ? value : null;
  if (typeof value === 'string' || isRich(value)) { const text = textOf(value).trim(); if (readDate(text)) return { start: text }; throw new Error(`"${text.slice(0, 40)}" is not a date.`); }
  throw new Error(`Expected a date but got ${nouns[kind(value)]}.`);
};
const listOf = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
const truthy = value => Array.isArray(value) ? value.length > 0 : isRich(value) ? plainText(value) !== '' : isDate(value) ? Boolean(value.start) : Boolean(value);
const emptyValue = value => value == null || value === '' || value === 0 || (Array.isArray(value) && !value.length) || (isDate(value) && !value.start) || (isRich(value) && !plainText(value));
const timeOf = value => readDate(value.start, value.timeZone)?.time ?? NaN;
const idOf = value => value.page || value.id || value.email || value.name;
function same(a, b) {
  if (a === b) return true; if (a == null || b == null) return emptyValue(a) && emptyValue(b) && a !== 0 && b !== 0;
  if (typeof a !== 'object' && typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((item, i) => same(item, b[i])) : Array.isArray(a) ? a.length === 1 && same(a[0], b) : same(b, a);
  if (isRich(a) || isRich(b)) return textOf(a) === textOf(b);
  if (isDate(a) || isDate(b)) { const x = typeof a === 'string' ? { start: a } : a, y = typeof b === 'string' ? { start: b } : b; if (!isDate(x) || !isDate(y)) return false; const end = date => date.end ? readDate(date.end, date.timeZone)?.time : undefined; return timeOf(x) === timeOf(y) && end(x) === end(y); }
  if (typeof a !== 'object' || typeof b !== 'object') { const text = typeof a === 'string' ? a : b, other = text === a ? b : a; return typeof text === 'string' && (other.name === text || other.email === text); }
  return idOf(a) === idOf(b);
}
const collator = new Intl.Collator(undefined, { numeric: true });
function compare(a, b) {
  if (emptyValue(a) && a !== 0) a = null; if (emptyValue(b) && b !== 0) b = null;
  if (a === null || b === null) return typeof a === 'number' || typeof b === 'number' ? (a ?? 0) - (b ?? 0) : a === b ? 0 : a === null ? -1 : 1;
  if (isDate(a) || isDate(b)) return timeOf(dateOf(a)) - timeOf(dateOf(b));
  if (typeof a === 'string' || typeof b === 'string' || isRich(a) || isRich(b) || typeof a === 'object' || typeof b === 'object') return typeof a === 'number' || typeof b === 'number' ? numberOf(a) - numberOf(b) : collator.compare(textOf(a), textOf(b));
  return Number(a) - Number(b);
}
const partsOf = value => isRich(value) ? value.rich : [{ text: textOf(value) }];
const richOf = parts => { const rich = []; for (const part of parts) { if (!part.text) continue; const last = rich.at(-1); if (last && last.href === part.href && String(last.styles || '') === String(part.styles || '')) rich[rich.length - 1] = { ...last, text: last.text + part.text }; else rich.push(part); } return rich.some(part => part.styles?.length || part.href) ? { rich } : rich.map(part => part.text).join(''); };
const joinText = values => values.some(isRich) ? richOf(values.flatMap(partsOf)) : values.map(textOf).join('');
const mapText = (value, change) => isRich(value) ? { rich: value.rich.map(part => ({ ...part, text: change(part.text) })) } : change(textOf(value));
const sliceText = (value, start, end) => { const from = Math.max(0, Math.trunc(start)), to = end === undefined ? Infinity : Math.max(0, Math.trunc(end)); if (!isRich(value)) return textOf(value).slice(from, to); let at = 0; return richOf(value.rich.map(part => { const text = part.text.slice(Math.max(0, from - at), Math.max(0, to - at)); at += part.text.length; return { ...part, text }; })); };
const textLimit = 100000;
const checkSize = value => { if ((typeof value === 'string' && value.length > textLimit) || (Array.isArray(value) && value.length > textLimit)) throw new Error('Formula text is too large.'); return value; };

// ---------- regular expressions ----------
// A pattern such as (a+)+ can take longer than the age of the universe, so repeated groups must be clear about where they end.
const probe = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '\n\téжع日';
const chars = atom => { try { const expression = new RegExp(`^(?:${atom})$`, 'u'); return new Set([...probe].filter(char => expression.test(char))); } catch { return new Set(probe); } };
const overlap = (a, b) => { for (const char of a) if (b.has(char)) return true; return false; };
function safePattern(source) {
  let at = 0;
  const quantifier = () => { const match = /^(?:[*+?]|\{\d+(?:,\d*)?\})\??/.exec(source.slice(at)); if (!match) return null; at += match[0].length; const bounds = /\{(\d+)(,?)(\d*)/.exec(match[0]); return { optional: /^[*?]/.test(match[0]) || bounds?.[1] === '0', many: /^[*+]/.test(match[0]) || (bounds && Boolean(bounds[2]) && !bounds[3]) || Number(bounds?.[3] || bounds?.[1] || 0) > 20 }; };
  const branch = () => {
    const atoms = [];
    while (at < source.length && source[at] !== '|' && source[at] !== ')') {
      const start = at; let atom;
      if (source[at] === '(') { at++; if (source.startsWith('?', at)) { const intro = /^\?(?:<?[=!]|:|<\w+>)/.exec(source.slice(at)); at += intro?.[0].length || 1; } const inner = alternatives(); if (source[at] === ')') at++; atom = { group: inner, set: new Set(inner.flatMap(value => [...value.all])) }; }
      else if (source[at] === '[') { at++; if (source[at] === '^') at++; if (source[at] === ']') at++; while (at < source.length && source[at] !== ']') at += source[at] === '\\' ? 2 : 1; at++; atom = { set: chars(source.slice(start, at)) }; }
      else { at += source[at] === '\\' ? (/^\\[pP]\{/.test(source.slice(at)) ? source.indexOf('}', at) - at + 1 : 2) : 1; const text = source.slice(start, at); if (['^', '$', '\\b', '\\B'].includes(text)) continue; atom = { set: chars(text) }; }
      const count = quantifier(); atom.many = count?.many; atom.optional = count?.optional;
      if (atom.many && atom.group) {
        if (atom.group.some((a, i) => atom.group.some((b, j) => i < j && overlap(a.first, b.first)))) throw new Error('This pattern repeats a group whose choices begin alike. Make them different so that it cannot run forever.');
        for (const value of atom.group) { const loops = value.atoms.filter(item => item.many || item.optional || item.group), fixed = value.atoms.filter(item => !item.many && !item.optional && !item.group); if (loops.length && !fixed.some(item => !loops.some(loop => overlap(item.set, loop.set)))) throw new Error('This pattern repeats a repeated group and could run forever. Simplify it.'); }
      }
      atoms.push(atom);
    }
    const first = new Set(); for (const atom of atoms) { for (const char of atom.set) first.add(char); if (!atom.optional) break; }
    return { atoms, first, all: new Set(atoms.flatMap(atom => [...atom.set])) };
  };
  const alternatives = () => { const values = [branch()]; while (source[at] === '|') { at++; values.push(branch()); } return values; };
  alternatives();
}
const patterns = new Map();
function pattern(value, flags) {
  const source = textOf(value), key = `${flags}/${source}`; if (source.length > 500) throw new Error('The pattern is too long.');
  if (!patterns.has(key)) {
    let result; try { result = new RegExp(source, flags + 'u'); } catch { try { result = new RegExp(source, flags); } catch (error) { throw new Error(`"${source.slice(0, 60)}" is not a valid pattern: ${error.message.replace(/^.*: /, '')}.`); } }
    safePattern(source); if (patterns.size > 200) patterns.clear(); patterns.set(key, result);
  }
  const expression = patterns.get(key); expression.lastIndex = 0; return expression;
}
const searchable = value => { const text = textOf(value); if (text.length > 20000) throw new Error('This text is too long for a pattern.'); return text; };

// ---------- functions ----------
const styles = new Set(['b', 'i', 'u', 's', 'c', ...['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'].flatMap(color => [color, `${color}_background`])]);
const styleNames = names => names.flatMap(listOf).map(name => { const text = textOf(name).trim(); if (!styles.has(text)) throw new Error(`"${text}" is not a style. Use b, i, u, s, c or a colour such as red or red_background.`); return text; });
const numbersIn = args => args.flat(Infinity).filter(value => typeof value === 'number' || (value != null && value !== '' && !isDate(value) && Number.isFinite(Number(textOf(value))))).map(Number);
const datesIn = args => { const values = args.flat(Infinity).filter(value => value != null && value !== ''); return values.length && values.every(isDate) ? values : null; };
const extreme = (args, sign) => { const dates = datesIn(args); if (dates) return dates.reduce((a, b) => (timeOf(b) - timeOf(a)) * sign > 0 ? b : a); const values = numbersIn(args); return values.length ? values.reduce((a, b) => (b - a) * sign > 0 ? b : a) : null; };
const shiftRange = (value, amount, unit) => { const date = dateOf(value); if (!date) return null; const n = numberOf(amount), name = textOf(unit); return { ...date, start: addDate(date.start, n, name, date.timeZone), ...(date.end ? { end: addDate(date.end, n, name, date.timeZone) } : {}), ...(readDate(date.start).day ? {} : { timeZone: undefined }) }; };
const local = value => { const date = dateOf(value); return date ? new Date(timeOf(date)) : null; };
const position = (index, length) => { const n = Math.trunc(numberOf(index)); return n < 0 ? n + length : n; };
const nowText = env => { const now = new Date(env.now ?? Date.now()); now.setSeconds(0, 0); return dateText(now.getTime()); };
const arithmetic = (name, run) => [name, ['number', 'number'], 'number', (_, a, b) => run(numberOf(a), numberOf(b))];
const divide = (a, b) => { if (!b) throw new Error('Division by zero'); return a / b; };
const plus = (a, b) => {
  if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
  const text = value => typeof value === 'string' || (value !== null && typeof value === 'object'); return text(a) || text(b) ? checkSize(joinText([a, b])) : numberOf(a) + numberOf(b);
};
const person = value => { const one = Array.isArray(value) ? value[0] : value; if (one == null || one === '') return null; if (typeof one !== 'object' || isDate(one)) throw new Error(`Expected a person but got ${nouns[kind(one)]}.`); return one; };
const math = name => [name, ['number'], 'number', (_, value) => Math[name](numberOf(value))];
// name, parameters (… repeats, ? optional, => is evaluated per entry), result, function(env, …values)
const table = [
  ['if', ['checkbox', '=>', '=>?'], 'lazy'], ['ifs', ['checkbox', '=>', '=>…'], 'lazy'], ['let', ['=>', '=>', '=>'], 'lazy'], ['lets', ['=>', '=>', '=>', '=>…?'], 'lazy'],
  ['and', ['any…'], 'checkbox', (_, ...args) => args.every(truthy)], ['or', ['any…'], 'checkbox', (_, ...args) => args.some(truthy)], ['not', ['any'], 'checkbox', (_, value) => !truthy(value)],
  ['empty', ['any?'], 'checkbox', (_, value) => emptyValue(value)],
  ['length', ['any'], 'number', (_, value) => Array.isArray(value) ? value.length : [...textOf(value)].length],
  ['substring', ['text', 'number', 'number?'], 'text', (_, value, start, end) => sliceText(value, numberOf(start), end === undefined ? undefined : numberOf(end))],
  ['contains', ['any', 'any'], 'checkbox', (_, value, part) => Array.isArray(value) ? value.some(item => same(item, part) || (typeof part === 'string' && textOf(item) === part)) : textOf(value).includes(textOf(part))],
  ['test', ['text', 'text'], 'checkbox', (_, value, expression) => pattern(expression, '').test(searchable(value))],
  ['match', ['text', 'text'], 'list<text>', (_, value, expression) => [...searchable(value).matchAll(pattern(expression, 'g'))].map(match => match[0])],
  ['replace', ['text', 'text', 'text'], 'text', (_, value, expression, next) => checkSize(searchable(value).replace(pattern(expression, ''), textOf(next)))],
  ['replaceAll', ['text', 'text', 'text'], 'text', (_, value, expression, next) => checkSize(searchable(value).replace(pattern(expression, 'g'), textOf(next)))],
  ['lower', ['text'], 'text', (_, value) => mapText(value, text => text.toLocaleLowerCase())], ['upper', ['text'], 'text', (_, value) => mapText(value, text => text.toLocaleUpperCase())],
  ['trim', ['text'], 'text', (_, value) => { if (!isRich(value)) return textOf(value).trim(); const text = plainText(value); return sliceText(value, text.length - text.trimStart().length, text.trimEnd().length); }],
  ['repeat', ['text', 'number'], 'text', (_, value, times) => { const count = Math.max(0, Math.trunc(numberOf(times))), text = textOf(value); if (!Number.isFinite(count) || text.length * count > textLimit) throw new Error('Formula text is too large.'); return isRich(value) ? richOf(Array.from({ length: count }, () => value.rich).flat()) : text.repeat(count); }],
  ['padStart', ['text', 'number', 'text?'], 'text', (_, value, size, fill = ' ') => textOf(value).padStart(Math.min(1000, numberOf(size)), textOf(fill))], ['padEnd', ['text', 'number', 'text?'], 'text', (_, value, size, fill = ' ') => textOf(value).padEnd(Math.min(1000, numberOf(size)), textOf(fill))],
  ['link', ['text', 'text'], 'text', (_, label, url) => { const href = safeUrl(textOf(url)); if (!href) throw new Error('This is not a web address.'); return { rich: partsOf(label).map(part => ({ ...part, href })) }; }],
  ['style', ['text', 'text…'], 'text', (_, value, ...names) => { const added = styleNames(names); return richOf(partsOf(value).map(part => ({ ...part, styles: [...new Set([...(part.styles || []).filter(old => !added.some(name => isColor(name) && isColor(old) && name.endsWith('_background') === old.endsWith('_background'))), ...added])] }))); }],
  ['unstyle', ['text', 'text…?'], 'text', (_, value, ...names) => { const removed = styleNames(names); return richOf(partsOf(value).map(({ styles: current = [], ...part }) => { const left = removed.length ? current.filter(name => !removed.includes(name)) : []; return left.length ? { ...part, styles: left } : part; })); }],
  ['format', ['any'], 'text', (_, value) => isRich(value) ? value : textOf(value)],
  ['formatNumber', ['number', 'text?', 'number?'], 'text', (_, value, format = 'plain', decimals) => formatNumber(numberOf(value), textOf(format), decimals === undefined ? undefined : numberOf(decimals))],
  arithmetic('subtract', (a, b) => a - b), arithmetic('multiply', (a, b) => a * b), arithmetic('divide', divide), arithmetic('mod', (a, b) => a % b), arithmetic('pow', (a, b) => a ** b),
  ['add', ['any', 'any'], 'number', (_, a, b) => plus(a, b)],
  ['min', ['any…'], 'number', (_, ...args) => extreme(args, -1)], ['max', ['any…'], 'number', (_, ...args) => extreme(args, 1)],
  ['sum', ['any…'], 'number', (_, ...args) => numbersIn(args).reduce((a, b) => a + b, 0)],
  ['median', ['any…'], 'number', (_, ...args) => { const values = numbersIn(args).sort((a, b) => a - b), middle = values.length >> 1; return values.length ? values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2 : null; }],
  ['mean', ['any…'], 'number', (_, ...args) => { const values = numbersIn(args); return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null; }],
  ['round', ['number', 'number?'], 'number', (_, value, places = 0) => roundNumber(numberOf(value), numberOf(places))],
  ...['abs', 'ceil', 'floor', 'cbrt', 'exp', 'sign'].map(math),
  ['sqrt', ['number'], 'number', (_, value) => { if (numberOf(value) < 0) throw new Error('A negative number has no square root.'); return Math.sqrt(numberOf(value)); }],
  ...[['ln', 'log'], ['log10', 'log10'], ['log2', 'log2']].map(([name, run]) => [name, ['number'], 'number', (_, value) => { if (numberOf(value) <= 0) throw new Error('A logarithm needs a number above 0.'); return Math[run](numberOf(value)); }]),
  ['pi', [], 'number', () => Math.PI], ['e', [], 'number', () => Math.E],
  ['toNumber', ['any'], 'number', (_, value) => { if (value == null || value === '') return null; if (isDate(value)) return timeOf(value); if (Array.isArray(value)) { if (value.length > 1) throw new Error('Expected one value but got a list.'); return value.length ? Number(value[0]) : null; } return typeof value === 'object' && !isRich(value) ? null : typeof value === 'boolean' ? Number(value) : readNumber(typeof value === 'number' ? value : textOf(value)); }],
  ['now', [], 'date', env => ({ start: nowText(env) })], ['today', [], 'date', env => ({ start: nowText(env).length === 24 ? dayKey(nowText(env)) : nowText(env).slice(0, 10) })],
  ['minute', ['date'], 'number', (_, value) => local(value)?.getMinutes() ?? null], ['hour', ['date'], 'number', (_, value) => local(value)?.getHours() ?? null],
  ['day', ['date'], 'number', (_, value) => { const key = dayKey(dateOf(value)); return key ? weekday(key) : null; }], ['date', ['date'], 'number', (_, value) => local(value)?.getDate() ?? null],
  ['week', ['date'], 'number', (_, value) => { const key = dayKey(dateOf(value)); return key ? isoWeek(key).week : null; }], ['month', ['date'], 'number', (_, value) => { const date = local(value); return date ? date.getMonth() + 1 : null; }], ['year', ['date'], 'number', (_, value) => local(value)?.getFullYear() ?? null],
  ['dateAdd', ['date', 'number', 'text'], 'date', (_, value, amount, unit) => shiftRange(value, amount, unit)], ['dateSubtract', ['date', 'number', 'text'], 'date', (_, value, amount, unit) => shiftRange(value, -numberOf(amount), unit)],
  ['dateBetween', ['date', 'date', 'text'], 'number', (_, a, b, unit) => { const x = dateOf(a), y = dateOf(b); dateUnit(textOf(unit)); return x && y ? dateBetween(x.start, y.start, textOf(unit), x.timeZone, y.timeZone) : null; }],
  ['dateRange', ['date', 'date'], 'date', (_, a, b) => { const x = dateOf(a), y = dateOf(b); if (!x || !y) return x || y; if (timeOf(x) > timeOf(y)) throw new Error('The start of a range must be before its end.'); return { start: x.start, end: y.end || y.start }; }],
  ['dateStart', ['date'], 'date', (_, value) => { const date = dateOf(value); return date ? { start: date.start, ...(date.timeZone ? { timeZone: date.timeZone } : {}) } : null; }], ['dateEnd', ['date'], 'date', (_, value) => { const date = dateOf(value); return date ? { start: date.end || date.start, ...(date.timeZone ? { timeZone: date.timeZone } : {}) } : null; }],
  ['timestamp', ['date'], 'number', (_, value) => local(value)?.getTime() ?? null], ['fromTimestamp', ['number'], 'date', (_, value) => { const start = dateText(numberOf(value)); if (!start) throw new Error('This number is not a time.'); return { start }; }],
  ['formatDate', ['date', 'text'], 'text', (_, value, format) => { const date = local(value); return date ? formatPattern(date.getTime(), textOf(format)) : ''; }],
  ['parseDate', ['text'], 'date', (_, value) => dateOf(value)],
  ['name', ['person'], 'text', (_, value) => person(value)?.name ?? ''], ['email', ['person'], 'text', (_, value) => person(value)?.email ?? ''],
  ['at', ['list', 'number'], 'item', (_, value, index) => listOf(value)[position(index, listOf(value).length)] ?? null], ['first', ['list'], 'item', (_, value) => listOf(value)[0] ?? null], ['last', ['list'], 'item', (_, value) => listOf(value).at(-1) ?? null],
  ['slice', ['any', 'number', 'number?'], 'same', (_, value, start, end) => Array.isArray(value) ? value.slice(Math.trunc(numberOf(start)), end === undefined ? undefined : Math.trunc(numberOf(end))) : textOf(value).slice(Math.trunc(numberOf(start)), end === undefined ? undefined : Math.trunc(numberOf(end)))],
  ['concat', ['any…'], 'concat', (_, ...args) => checkSize(args.some(Array.isArray) ? args.flatMap(listOf) : joinText(args))],
  ['reverse', ['list'], 'same', (_, value) => [...listOf(value)].reverse()], ['join', ['list', 'text?'], 'text', (_, value, separator = ', ') => { const items = listOf(value).filter(item => item != null); return checkSize(joinText(items.flatMap((item, i) => i ? [separator, item] : [item]))); }],
  ['split', ['text', 'text?'], 'list<text>', (_, value, separator = ',') => checkSize(textOf(value) === '' ? [] : textOf(value).split(textOf(separator)))],
  ['unique', ['list'], 'same', (_, value) => { const seen = new Set(); return listOf(value).filter(item => { const key = item !== null && typeof item === 'object' ? isDate(item) ? `d${timeOf(item)}|${item.end || ''}` : Array.isArray(item) ? JSON.stringify(item) : isRich(item) ? `s${textOf(item)}` : `o${idOf(item)}` : `${typeof item === 'string' ? 's' : typeof item}${item}`; return !seen.has(key) && seen.add(key); }); }],
  ['includes', ['list', 'any'], 'checkbox', (_, value, item) => listOf(value).some(entry => same(entry, item))], ['flat', ['list'], 'flat', (_, value) => checkSize(listOf(value).flat())],
  ...['find', 'findIndex', 'filter', 'some', 'every', 'map'].map(name => [name, ['list', '=>'], 'lazy']), ['sort', ['list', '=>?'], 'lazy'],
  ['id', ['page?'], 'text', (env, value) => { const page = value === undefined ? env.page : Array.isArray(value) ? value[0] : value; return page ? idOf(page) : ''; }],
  ['equal', ['any', 'any'], 'checkbox', (_, a, b) => same(a, b)], ['unequal', ['any', 'any'], 'checkbox', (_, a, b) => !same(a, b)],
  ['prop', ['text', 'text?'], 'lazy'],
];
const isColor = name => name.length > 1;
const functions = new Map(table.map(([name, params, result, run]) => [name, { name, params, result, run, min: params.filter(param => !param.includes('?') && !param.includes('…')).length + (params.at(-1)?.endsWith('…') && name !== 'ifs' ? 1 : 0), max: params.at(-1)?.includes('…') ? Infinity : params.length }]));
for (const [old, name] of [['start', 'dateStart'], ['end', 'dateEnd'], ['larger', '>'], ['largerEq', '>='], ['smaller', '<'], ['smallerEq', '<='], ['unaryMinus', '-'], ['average', 'mean']]) functions.set(old, functions.get(name) || { name: old, params: name === '-' ? ['number'] : ['any', 'any'], result: name === '-' ? 'number' : 'checkbox', min: name === '-' ? 1 : 2, max: name === '-' ? 1 : 2, run: name === '-' ? (_, value) => -numberOf(value) : (_, a, b) => relation[name](compare(a, b)) });
/** Signatures for the editor and the check; names of earlier formulas (start, end, larger …) work but are not listed. */
export const formulaFunctions = table.map(([name, params, result]) => ({ name, params, result }));

// ---------- running ----------
const relation = { '>': n => n > 0, '<': n => n < 0, '>=': n => n >= 0, '<=': n => n <= 0 };
const near = name => { const lower = name.toLowerCase(); return [...functions.keys()].find(key => key.toLowerCase() === lower) || [...functions.keys()].find(key => key.toLowerCase().startsWith(lower.slice(0, 4)) && lower.length > 3); };
const unknownFunction = node => fail(`Unsupported function: ${node.name}${near(node.name) ? `. Did you mean ${near(node.name)}?` : ''}`, node.at);
const counts = (node, spec) => { const n = node.args.length; if (n < spec.min) fail(`${node.name}() needs ${spec.min === spec.max ? spec.min : `at least ${spec.min}`} ${spec.min === 1 ? 'value' : 'values'}, but has ${n}.`, node); if (n > spec.max) fail(`${node.name}() takes ${spec.max === 0 ? 'no values' : `at most ${spec.max} ${spec.max === 1 ? 'value' : 'values'}`}, but has ${n}.`, node.args[spec.max]); };
const tick = scope => { if (--scope.env.steps < 0) throw new FormulaError('Formula is too complex.'); };
const variable = node => { if (node.type !== 'name') fail('Write a name for the variable here.', node); if (['current', 'index', 'true', 'false'].includes(node.name)) fail(`"${node.name}" cannot be used as a name.`, node); return node.name; };
const readProp = (scope, page, name, node) => {
  if (page === undefined) { if (scope.env.has && !scope.env.has(name)) fail(`Unknown property: ${name}`, node); return scope.env.prop(name); }
  const one = Array.isArray(page) && page.length === 1 ? page[0] : page; if (one == null) return null;
  if (!(one instanceof FormulaPage)) fail(Array.isArray(one) ? 'This is a list of pages. Use map(current.prop("…")) or first().' : `Only pages have properties, this is ${nouns[kind(one)]}.`, node); return one.read(name, node);
};
function compile(node) {
  switch (node.type) {
    case 'literal': return () => node.value;
    case 'list': { const items = node.items.map(compile); return scope => { tick(scope); return items.map(item => item(scope)); }; }
    case 'name': return scope => {
      tick(scope); for (let entry = scope.names; entry; entry = entry.next) if (entry.name === node.name) return entry.value;
      if (node.name === 'current' || node.name === 'index') { if (!scope.item) fail(`"${node.name}" only exists inside map, filter, find, some, every and sort.`, node); return scope.item[node.name]; }
      const variables = scope.env.variables; if (variables && Object.hasOwn(variables, node.name)) return variables[node.name];
      if (scope.env.has?.(node.name)) return scope.env.prop(node.name);
      return fail(functions.has(node.name) ? `Write ${node.name}() with brackets.` : `Unknown property: ${node.name}`, node);
    };
    case 'unary': { const value = compile(node.value); return scope => { tick(scope); const result = value(scope); return node.operator === '!' ? !truthy(result) : located(node, () => node.operator === '-' ? -numberOf(result) : numberOf(result)); }; }
    case 'binary': {
      const left = compile(node.left), right = compile(node.right), operator = node.operator;
      if (operator === 'and') return scope => { tick(scope); const value = left(scope); return truthy(value) ? right(scope) : typeof value === 'boolean' ? value : false; };
      if (operator === 'or') return scope => { tick(scope); const value = left(scope); return truthy(value) ? value : right(scope); };
      const run = { '+': plus, '-': (a, b) => isDate(a) && isDate(b) ? timeOf(a) - timeOf(b) : numberOf(a) - numberOf(b), '*': (a, b) => numberOf(a) * numberOf(b), '/': (a, b) => divide(numberOf(a), numberOf(b)), '%': (a, b) => numberOf(a) % numberOf(b), '^': (a, b) => numberOf(a) ** numberOf(b), '==': same, '!=': (a, b) => !same(a, b) }[operator] || ((a, b) => relation[operator](compare(a, b)));
      return scope => { tick(scope); const a = left(scope), b = right(scope); try { return run(a, b); } catch (error) { throw locate(error, node); } };
    }
    case 'call': return compileCall(node);
  }
}
const locate = (error, node) => error instanceof FormulaError && error.position !== undefined ? error : new FormulaError(error.message, (node.at || node).start, node.end);
const located = (node, run) => { try { return run(); } catch (error) { throw locate(error, node); } };
function compileCall(node) {
  const { name } = node, spec = functions.get(name); if (!spec) unknownFunction(node); counts(node, spec);
  if (spec.run) { const args = node.args.map(compile), { run } = spec; return scope => { tick(scope); const values = args.map(arg => arg(scope)); try { return run(scope.env, ...values); } catch (error) { throw locate(error, node); } }; }
  if (name === 'prop') {
    if (node.args.length === 1 && node.args[0].type === 'literal') { const key = String(node.args[0].value); return scope => { tick(scope); return readProp(scope, undefined, key, node.args[0]); }; }
    const args = node.args.map(compile); return scope => { tick(scope); const values = args.map(arg => arg(scope)); return values.length === 1 ? readProp(scope, undefined, textOf(values[0]), node.args[0]) : readProp(scope, values[0], textOf(values[1]), node.args[1]); };
  }
  if (name === 'let' || name === 'lets') {
    if (node.args.length % 2 === 0) fail(`${name}() needs pairs of a name and a value, and the result at the end.`, node);
    const pairs = []; for (let i = 0; i + 1 < node.args.length; i += 2) pairs.push([variable(node.args[i]), compile(node.args[i + 1])]);
    const body = compile(node.args.at(-1)); return scope => { tick(scope); let inner = scope; for (const [key, value] of pairs) inner = { ...inner, names: { name: key, value: value(inner), next: inner.names } }; return body(inner); };
  }
  const args = node.args.map(compile);
  if (name === 'if') return scope => { tick(scope); return truthy(args[0](scope)) ? args[1](scope) : args[2] ? args[2](scope) : null; };
  if (name === 'ifs') return scope => { tick(scope); for (let i = 0; i + 1 < args.length; i += 2) if (truthy(args[i](scope))) return args[i + 1](scope); return args.length % 2 ? args.at(-1)(scope) : null; };
  return scope => {
    tick(scope); const list = listOf(args[0](scope)), run = args[1] && ((current, index) => { tick(scope); return args[1]({ ...scope, item: { current, index } }); });
    switch (name) {
      case 'map': return list.map(run);
      case 'filter': return list.filter((item, i) => truthy(run(item, i)));
      case 'find': return list.find((item, i) => truthy(run(item, i))) ?? null;
      case 'findIndex': return list.findIndex((item, i) => truthy(run(item, i)));
      case 'some': return list.some((item, i) => truthy(run(item, i)));
      case 'every': return list.every((item, i) => truthy(run(item, i)));
      default: { const keyed = list.map((item, i) => [item, run ? run(item, i) : item]); return keyed.sort((a, b) => located(node, () => emptyValue(a[1]) && a[1] !== 0 ? 1 : emptyValue(b[1]) && b[1] !== 0 ? -1 : compare(a[1], b[1]))).map(([item]) => item); }
    }
  };
}
const programs = new Map();
/** The parsed formula, from a cache. names: properties read as text, for loading linked rows in one go. */
export function formulaProgram(expression) {
  let program = programs.get(expression);
  if (!program) {
    try { const tree = parse(expression), names = new Set(); const visit = node => { if (!node) return; if (node.type === 'name') names.add(node.name); if (node.type === 'call' && node.name === 'prop') { const key = node.args.at(-1); if (key?.type === 'literal') names.add(String(key.value)); } for (const child of [...(node.args || []), ...(node.items || []), node.left, node.right, node.value]) if (child && typeof child === 'object' && child.type) visit(child); }; visit(tree); program = { tree, names, run: compile(tree) }; }
    catch (error) { program = { error, names: new Set() }; }
    if (programs.size > 500) programs.clear(); programs.set(expression, program);
  }
  if (program.error) throw program.error; return program;
}
/** Results leave the language as plain data: pages become {page, name}. */
function output(value, depth = 0) {
  if (value === undefined) return null; if (typeof value === 'number') { if (!Number.isFinite(value)) throw new FormulaError('Formula result is not finite.'); return Object.is(value, -0) ? 0 : value; }
  if (Array.isArray(value)) { if (depth > 5) throw new FormulaError('Formula result is nested too deeply.'); return value.map(item => output(item, depth + 1)); }
  if (value instanceof FormulaPage) return { page: value.id, name: value.name };
  if (isDate(value)) return { start: value.start, ...(value.end ? { end: value.end } : {}), ...(value.timeZone ? { timeZone: value.timeZone } : {}) };
  return typeof value === 'function' || typeof value === 'symbol' ? null : value;
}
export function evaluateFormula(expression, scope, { raw = false } = {}) {
  const value = formulaProgram(expression).run({ env: { steps: 100000, ...scope } }); return raw ? value : output(value);
}

// ---------- checking ----------
// Types: 'text' … 'any', 'list' with `of`, 'page' with `db`. scope.type(name, db) gives the type of a property or undefined.
const simple = name => ({ kind: name }), any = simple('any'), listType = of => ({ kind: 'list', of });
const fits = (type, wanted) => {
  const { kind: k } = type; if (k === 'any' || k === 'empty' || wanted === 'any') return true;
  switch (wanted) { case 'number': return k === 'number' || k === 'checkbox'; case 'date': return k === 'date' || k === 'text'; case 'text': return k !== 'checkbox' || true; case 'person': return k === 'person' || (k === 'list' && fits(type.of, 'person')); case 'page': return k === 'page' || (k === 'list' && fits(type.of, 'page')); case 'list': return k === 'list'; default: return true; }
};
const join = (a, b) => !a || a.kind === 'empty' ? b : !b || b.kind === 'empty' || a.kind === b.kind && a.kind !== 'list' && a.db === b.db ? a : a.kind === 'list' && b.kind === 'list' ? listType(join(a.of, b.of)) : any;
function infer(node, scope) {
  const typeOf = (name, db, at) => { const type = scope.type?.(name, db); if (!type) fail(`Unknown property: ${name}`, at); return type; };
  switch (node.type) {
    case 'literal': return simple(kind(node.value));
    case 'list': return listType(node.items.map(item => infer(item, scope)).reduce(join, null) || any);
    case 'name': {
      for (let entry = scope.names; entry; entry = entry.next) if (entry.name === node.name) return entry.type;
      if (node.name === 'current' || node.name === 'index') { if (!scope.item) fail(`"${node.name}" only exists inside map, filter, find, some, every and sort.`, node); return node.name === 'index' ? simple('number') : scope.item; }
      if (scope.variables?.includes(node.name)) return any; const type = scope.type?.(node.name); if (type) return type;
      return fail(functions.has(node.name) ? `Write ${node.name}() with brackets.` : `Unknown property: ${node.name}`, node);
    }
    case 'unary': { const type = infer(node.value, scope); if (node.operator !== '!') { need(type, 'number', node.value, `"${node.operator}"`); return simple('number'); } return simple('checkbox'); }
    case 'binary': {
      const a = infer(node.left, scope), b = infer(node.right, scope), o = node.operator;
      if (o === 'and' || o === 'or') return a.kind === 'checkbox' && b.kind === 'checkbox' ? a : join(a, b).kind === 'any' ? any : o === 'or' ? join(a, b) : any;
      if (['==', '!=', '>', '<', '>=', '<='].includes(o)) { if (a.kind !== b.kind && ![a, b].some(type => ['any', 'empty', 'list'].includes(type.kind)) && !([a, b].some(type => type.kind === 'text') && [a, b].some(type => ['date', 'person', 'page'].includes(type.kind)))) fail(`${nouns[a.kind][0].toUpperCase() + nouns[a.kind].slice(1)} cannot be compared with ${nouns[b.kind]}.`, node); return simple('checkbox'); }
      if (o === '+') return a.kind === 'list' && b.kind === 'list' ? join(a, b) : [a, b].every(type => ['number', 'checkbox', 'empty'].includes(type.kind)) ? simple('number') : [a, b].some(type => !['number', 'checkbox', 'empty', 'any'].includes(type.kind)) ? simple('text') : any;
      if (o === '-' && a.kind === 'date' && b.kind === 'date') return simple('number');
      need(a, 'number', node.left, `"${o}"`); need(b, 'number', node.right, `"${o}"`); return simple('number');
    }
    case 'call': {
      const { name, args } = node, spec = functions.get(name); if (!spec) unknownFunction(node); counts(node, spec);
      if (name === 'prop') { const key = args.at(-1); let db; if (args.length === 2) { const page = infer(args[0], scope); if (page.kind === 'list') fail('This is a list of pages. Use map(current.prop("…")) or first().', args[0]); need(page, 'page', args[0], 'prop'); if (page.kind !== 'page') return any; db = page.db; } if (key.type !== 'literal') { need(infer(key, scope), 'text', key, name); return any; } return typeOf(String(key.value), db, key); }
      if (name === 'let' || name === 'lets') { if (args.length % 2 === 0) fail(`${name}() needs pairs of a name and a value, and the result at the end.`, node); let inner = scope; for (let i = 0; i + 1 < args.length; i += 2) inner = { ...inner, names: { name: variable(args[i]), type: infer(args[i + 1], inner), next: inner.names } }; return infer(args.at(-1), inner); }
      if (name === 'if') { infer(args[0], scope); const yes = infer(args[1], scope); return args[2] ? join(yes, infer(args[2], scope)) : yes; }
      if (name === 'ifs') { let type = null; args.forEach((arg, i) => { const found = infer(arg, scope); if (i % 2 || i === args.length - 1) type = join(type, found); }); return type; }
      if (spec.result === 'lazy') { const list = infer(args[0], scope); need(list, 'list', args[0], name); const inner = args[1] && infer(args[1], { ...scope, item: list.of || any }); return name === 'map' ? listType(inner) : name === 'filter' || name === 'sort' ? list : name === 'find' ? list.of || any : name === 'findIndex' ? simple('number') : simple('checkbox'); }
      const types = args.map((arg, i) => { const type = infer(arg, scope), wanted = (spec.params[Math.min(i, spec.params.length - 1)] || 'any').replace(/[?…]/g, ''); need(type, wanted, arg, name); return type; });
      switch (spec.result) {
        case 'item': return types[0].of || any; case 'same': return types[0]; case 'flat': return types[0].of?.kind === 'list' ? types[0].of : types[0].of ? types[0] : listType(any);
        case 'concat': return types.some(type => type.kind === 'list') ? listType(types.map(type => type.kind === 'list' ? type.of || any : type).reduce(join, null)) : simple('text'); case 'list<text>': return listType(simple('text'));
        case 'number': if (['min', 'max', 'add'].includes(name)) { const flat = types.map(type => type.kind === 'list' ? type.of || any : type).reduce(join, null); if (flat && flat.kind !== 'number') return flat.kind === 'date' ? flat : flat.kind === 'text' && name === 'add' ? flat : any; } return simple('number');
        default: return simple(spec.result);
      }
    }
  }
}
const need = (type, wanted, node, where) => { if (!fits(type, wanted)) fail(`${where}${/^\w/.test(where) ? '()' : ''} expects ${nouns[wanted]} here, but this is ${nouns[type.kind]}.${wanted === 'number' && type.kind === 'text' ? ' Use toNumber().' : ''}`, node); };
/** scope: {type(name, db), variables: names}. Never throws. */
export function checkFormula(expression, scope = {}) {
  try { const type = infer(formulaProgram(expression).tree, scope); return { type: type.kind === 'empty' ? 'any' : type.kind, ...(type.of ? { of: type.of.kind } : {}), detail: type }; }
  catch (error) { return { type: 'any', error: error.message, position: error.position ?? 0, end: error.end ?? expression.length }; }
}
/** Changes the name of a property inside a formula, keeping everything else as written. linked: names read from linked pages, page.prop("…"). */
export function renameInFormula(expression, from, to, linked = false) {
  let tree; try { tree = formulaProgram(expression).tree; } catch { return expression; }
  const edits = []; const visit = node => { if (node.type === 'call' && node.name === 'prop' && node.args.length === (linked ? 2 : 1)) { const key = node.args.at(-1); if (key.type === 'literal' && key.value === from) edits.push([key.start, key.end]); } for (const child of [...(node.args || []), ...(node.items || []), node.left, node.right, node.value]) if (child && typeof child === 'object' && child.type) visit(child); }; visit(tree);
  return edits.sort((a, b) => b[0] - a[0]).reduce((text, [start, end]) => text.slice(0, start) + JSON.stringify(to) + text.slice(end), expression);
}
