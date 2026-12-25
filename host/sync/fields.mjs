// The replicated form of a record: every field on its own path with a stamp that says who wrote it when, and what that
// computer had seen. Lists of records and lists of names are taken apart, so that two computers can change different
// entries of one list. A deleted entry loses only its place (~): what it held is there again when it comes back.
import { assignOrder } from './order.mjs';

// ---------- stamps: { t: time, o: origin, seen?: { origin: time } } ----------
export const later = (a, b) => a.t - b.t || (a.o > b.o ? 1 : a.o < b.o ? -1 : 0);
export const seenBy = stamp => ({ ...stamp.seen, [stamp.o]: Math.max(stamp.t, stamp.seen?.[stamp.o] || 0) });
export const covers = (known, stamp) => { if (!((known[stamp.o] || 0) >= stamp.t)) return false; for (const origin in stamp.seen) if (!((known[origin] || 0) >= stamp.seen[origin])) return false; return true; };
export const joinSeen = (a, b) => { const result = { ...a }; for (const origin in b) if (!(result[origin] >= b[origin])) result[origin] = b[origin]; return result; };
/** The stamp `base` with everything `seen` holds as well. */
export function stampOf(base, seen) { const extra = {}; let any = false; for (const origin in seen) if (origin !== base.o || seen[origin] > base.t) { extra[origin] = seen[origin]; any = true; } return any ? { t: base.t, o: base.o, seen: extra } : { t: base.t, o: base.o }; }
/** 'same', 'older' (a before b), 'newer' or 'both' (neither knew the other). */
export function relation(a, b) { const left = covers(seenBy(b), a), right = covers(seenBy(a), b); return left ? right ? 'same' : 'older' : right ? 'newer' : 'both'; }

export const stable = value => JSON.stringify(value, (key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(name => [name, item[name]])) : item);
export const same = (a, b) => a === b || (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null && (JSON.stringify(a) === JSON.stringify(b) || stable(a) === stable(b)));

// ---------- shape ----------
export const leaf = { type: 'leaf' };
export const names = { type: 'names' };                                         // list of different texts
export const object = (fields = {}, rest = leaf) => ({ type: 'object', fields, rest });
export const records = (fields = {}, { key = 'id', sorted = true, rest = leaf } = {}) => ({ type: 'records', item: object(fields, rest), key, sorted });
const encode = key => key.replace(/[%/]/g, char => char === '/' ? '%2F' : '%25'), decode = key => key.includes('%') ? key.replaceAll('%2F', '/').replaceAll('%25', '%') : key;
export const pathOf = (...keys) => keys.map(encode).join('/');
export const splitPath = path => path.split('/').map(decode);
const list = value => Array.isArray(value) && !value.length;

/** Paths as a tree of { value?, children: Map }. A deleted field has no value. */
export function treeOf(fields) {
  const root = { children: new Map() };
  for (const [path, field] of fields) { if (field.value === undefined) continue; let node = root; for (const key of path.split('/')) { let child = node.children.get(key); if (!child) node.children.set(key, child = { children: new Map() }); node = child; } node.value = field.value; }
  return root;
}
const empty = { children: new Map() };
/** The record from its fields; undefined when nothing is left of it. */
export function build(shape, node = empty) {
  if (shape.type === 'leaf') return node.value;
  if (shape.type === 'object') { const result = {}; let any = false; for (const [key, child] of node.children) { if (key === '~') continue; const name = decode(key), value = build(shape.fields[name] || shape.rest, child); if (value !== undefined) { result[name] = value; any = true; } } return any ? result : undefined; }
  if (!list(node.value)) return node.value;
  const entries = [...node.children].filter(([, child]) => (shape.type === 'names' ? child.value : child.children.get('~')?.value) !== undefined).map(([key, child]) => ({ key: decode(key), child, order: shape.type === 'names' ? child.value : child.children.get('~').value }));
  entries.sort((a, b) => a.order < b.order ? -1 : a.order > b.order ? 1 : a.key < b.key ? -1 : 1);
  return shape.type === 'names' ? entries.map(entry => entry.key) : entries.map(entry => ({ [shape.key]: entry.key, ...build(shape.item, entry.child) }));
}
/** Calls write(path, value) for every field in which the record differs from its fields. */
export function difference(shape, value, node = empty, path, write) {
  const put = (at, next, before) => { if (!same(next, before)) write(at, next); };
  if (shape.type === 'leaf') return put(path, value, node.value);
  const below = key => path ? `${path}/${encode(key)}` : encode(key);
  if (shape.type === 'object') { const record = value && typeof value === 'object' ? value : {}, done = new Set(); for (const [key, item] of Object.entries(record)) { if (item === undefined || key === '~') continue; done.add(encode(key)); difference(shape.fields[key] || shape.rest, item, node.children.get(encode(key)), below(key), write); } for (const [key, child] of node.children) if (key !== '~' && !done.has(key)) { const name = decode(key), inner = shape.fields[name] || shape.rest; if (inner.type === 'object') difference(inner, undefined, child, below(name), write); else put(below(name), undefined, child.value); } return undefined; }
  const keys = Array.isArray(value) ? value.map(item => shape.type === 'names' ? item : item?.[shape.key]) : null;
  if (!keys || keys.some(key => typeof key !== 'string') || new Set(keys).size !== keys.length) return put(path, value, node.value);
  put(path, [], node.value); const old = key => node.children.get(encode(key)), place = child => shape.type === 'names' ? child?.value : child?.children.get('~')?.value, wasList = list(node.value);
  const order = shape.sorted === false ? keys.map(() => 'a0') : assignOrder(keys.map(key => place(old(key))), keys);
  keys.forEach((key, index) => { if (shape.type === 'names') return put(below(key), order[index], place(old(key))); put(`${below(key)}/~`, order[index], place(old(key))); const { [shape.key]: own, ...rest } = value[index]; return difference(shape.item, rest, old(key), below(key), write); });
  // Entries that were already gone when this stopped being a list are deleted now that it is one again.
  if (wasList || node.children.size) { const now = new Set(keys.map(encode)); for (const [key, child] of node.children) if (!now.has(key) && place(child) !== undefined) write(shape.type === 'names' ? `${path ? `${path}/` : ''}${key}` : `${path ? `${path}/` : ''}${key}/~`, undefined); }
  return undefined;
}

// ---------- compact form for the database and the wire ----------
/** One stamp for most fields (s), the values (f), other stamps and deleted fields (x). index(origin) gives its number. */
export function pack(fields, index) {
  const stamps = new Map(), short = stamp => { const seen = {}; for (const origin in stamp.seen) seen[index(origin)] = stamp.seen[origin]; return stamp.seen ? [stamp.t, index(stamp.o), seen] : [stamp.t, index(stamp.o)]; };
  const texts = new Map(); for (const [path, { value, stamp }] of fields) { const text = JSON.stringify(short(stamp)); texts.set(path, text); if (value !== undefined) stamps.set(text, (stamps.get(text) || 0) + 1); }
  let common = '', count = 0; for (const [text, uses] of stamps) if (uses > count) { common = text; count = uses; }
  const f = {}, x = {}; let other = false; for (const [path, { value }] of fields) { if (value !== undefined) f[path] = value; if (value === undefined || texts.get(path) !== common) { x[path] = JSON.parse(texts.get(path)); other = true; } }
  return { ...(common ? { s: JSON.parse(common) } : {}), f, ...(other ? { x } : {}) };
}
export function unpack({ s, f = {}, x = {} }, origin) {
  const long = ([t, o, seen]) => seen ? { t, o: origin(o), seen: Object.fromEntries(Object.entries(seen).map(([key, time]) => [origin(Number(key)), time])) } : { t, o: origin(o) }, common = s && long(s), fields = new Map();
  for (const path in f) fields.set(path, { value: f[path], stamp: x[path] ? long(x[path]) : common }); for (const path in x) if (!(path in f)) fields.set(path, { value: undefined, stamp: long(x[path]) }); return fields;
}

// ---------- deleted and brought back ----------
/** A record deleted for good keeps { k: what the deletion had seen }. When it comes back, k stays: a field covered by it is old everywhere, also on a computer that never heard of the deletion. */
export const isGone = entity => { const gone = entity?.fields.get('gone')?.value; return Boolean(gone && !gone.back); };
export const dropOld = entity => { const gone = entity.fields.get('gone')?.value; if (gone?.back) for (const [path, field] of entity.fields) if (path !== 'gone' && covers(gone.k, field.stamp)) entity.fields.delete(path); };
