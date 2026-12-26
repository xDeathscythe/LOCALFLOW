// Order keys: short texts that sort like the list they belong to. Putting something between two entries needs a new key
// for that entry only, so two computers can sort the same list at the same time. Compare keys with < and >.
const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', last = digits.length - 1;
const at = char => digits.indexOf(char);
const wholeLength = head => head >= 'a' && head <= 'z' ? head.charCodeAt(0) - 95 : head >= 'A' && head <= 'Z' ? 92 - head.charCodeAt(0) : 0;
const smallest = `A${'0'.repeat(26)}`;
export const validKey = key => typeof key === 'string' && key.length < 400 && /^[0-9A-Za-z]+$/.test(key) && wholeLength(key[0]) > 0 && key.length >= wholeLength(key[0]) && key !== smallest && !(key.length > wholeLength(key[0]) && key.endsWith('0'));
const whole = key => key.slice(0, wholeLength(key[0]));

/** A fraction between two fractions; '' is the lowest, null the open end. */
function middle(a, b) {
  if (b !== null) { let same = 0; while ((a[same] || '0') === b[same]) same++; if (same) return b.slice(0, same) + middle(a.slice(same), b.slice(same)); }
  const low = a ? at(a[0]) : 0, high = b === null ? digits.length : at(b[0]);
  if (high - low > 1) return digits[Math.round((low + high) / 2)];
  if (b !== null && b.length > 1) return b[0];
  return digits[low] + middle(a.slice(1), null);
}
function step(value, by) {
  const head = value[0], list = [...value.slice(1)].map(at); let index = list.length - 1;
  for (; index >= 0; index--) { list[index] += by; if (list[index] > last) list[index] = 0; else if (list[index] < 0) list[index] = last; else return head + list.map(digit => digits[digit]).join(''); }
  if (by > 0) { if (head === 'Z') return 'a0'; if (head === 'z') return null; const next = String.fromCharCode(head.charCodeAt(0) + 1); return next + '0'.repeat(wholeLength(next) - 1); }
  if (head === 'a') return 'Zz'; if (head === 'A') return null; const next = String.fromCharCode(head.charCodeAt(0) - 1); return next + 'z'.repeat(wholeLength(next) - 1);
}
/** A key between two keys; null means before the first or after the last one. */
export function between(a, b) {
  if (a !== null && b !== null && a >= b) throw new Error('Invalid order.');
  if (a === null && b === null) return 'a0';
  if (a === null) { const base = whole(b), rest = b.slice(base.length); if (base === smallest) return base + middle('', rest); if (base < b) return base; return step(base, -1) ?? base + middle('', null); }
  const base = whole(a), rest = a.slice(base.length);
  if (b === null) return step(base, 1) ?? base + middle(rest, null);
  const other = whole(b); if (base === other) return base + middle(rest, b.slice(other.length));
  const next = step(base, 1); return next !== null && next < b ? next : base + middle(rest, null);
}
export function spread(a, b, count) {
  if (count <= 0) return []; if (count === 1) return [between(a, b)];
  if (b === null) { const list = [between(a, null)]; while (list.length < count) list.push(between(list.at(-1), null)); return list; }
  if (a === null) { const list = [between(null, b)]; while (list.length < count) list.push(between(null, list.at(-1))); return list.reverse(); }
  const half = Math.floor(count / 2), key = between(a, b); return [...spread(a, key, half), key, ...spread(key, b, count - half - 1)];
}
/** Keys for a list in its present order. As many known keys as possible stay; only moved and new entries get another one.
 *  Two computers can give the same key to two entries: those are sorted by their ids. */
export function assignOrder(keys, ids = []) {
  const tails = [], before = new Array(keys.length).fill(-1), usable = keys.map(validKey), under = (a, b) => keys[a] < keys[b] || (keys[a] === keys[b] && ids[a] < ids[b]);
  keys.forEach((_, index) => {
    if (!usable[index]) return; let low = 0, high = tails.length; while (low < high) { const mid = (low + high) >> 1; if (under(tails[mid], index)) low = mid + 1; else high = mid; }
    before[index] = low ? tails[low - 1] : -1; tails[low] = index;
  });
  const keep = new Set(); for (let index = tails.length ? tails.at(-1) : -1; index >= 0; index = before[index]) keep.add(index);
  const result = keys.slice(); let left = null;
  for (let index = 0; index < keys.length;) {
    if (keep.has(index)) { left = keys[index++]; continue; } let end = index; while (end < keys.length && (!keep.has(end) || keys[end] <= left)) end++;
    spread(left, end < keys.length ? keys[end] : null, end - index).forEach((key, offset) => { result[index + offset] = key; }); index = end;
  }
  return result;
}
