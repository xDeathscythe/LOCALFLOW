// Three-way merge of pages: what each side did to every block since the version both had. Blocks only one side touched
// merge; a block both changed keeps the later text and reports a conflict, so that the caller keeps the other page too.
const blockIdOf = block => block?.attrs?.blockId || '';
const bare = block => { if (!block?.attrs || !('blockId' in block.attrs)) return block; const { blockId, ...attrs } = block.attrs; return { ...block, attrs }; };
const withoutIds = value => Array.isArray(value) ? value.map(withoutIds) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(bare(value)).map(([key, item]) => [key, withoutIds(item)])) : value;
const keyOf = block => typeof block === 'string' ? block : JSON.stringify(withoutIds(block));

/** Pairs [a, b] of equal entries, in order. */
export function matches(a, b) {
  const pairs = []; let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) { pairs.push([start, start]); start++; }
  const tail = []; while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) tail.push([--endA, --endB]); tail.reverse();
  const n = endA - start, m = endB - start;
  if (n && m && n * m <= 6_000_000) {
    const width = m + 1, table = new Uint16Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) table[i * width + j] = a[start + i] === b[start + j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++]); else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) i++; else j++;
  } else if (n && m) {
    // Very long lists: entries that are there exactly once on both sides are enough as anchors.
    const count = (list, from, to) => { const map = new Map(); for (let i = from; i < to; i++) map.set(list[i], map.has(list[i]) ? -1 : i); return map; }, left = count(a, start, endA), right = count(b, start, endB); let after = -1;
    for (const [key, i] of left) { const j = right.get(key); if (i >= 0 && j !== undefined && j > after) { pairs.push([i, j]); after = j; } }
  }
  return [...pairs, ...tail];
}
/** What one side made of every base entry: kept (undefined), replaced by an entry, or null for deleted; and what it put before each. */
function script(base, baseKeys, side) {
  const keys = side.map(keyOf), change = new Array(base.length).fill(undefined), own = base.slice(), inserted = Array.from({ length: base.length + 1 }, () => []); let i = 0, j = 0;
  for (const [nextI, nextJ] of [...matches(baseKeys, keys), [base.length, side.length]]) {
    const old = [], added = []; for (let index = i; index < nextI; index++) old.push(index); for (let index = j; index < nextJ; index++) added.push(index);
    const partner = new Map(), used = new Set(), pair = (index, other) => { partner.set(other, index); used.add(index); };
    for (const index of old) { const id = blockIdOf(base[index]); if (!id) continue; const other = added.find(value => !partner.has(value) && blockIdOf(side[value]) === id); if (other !== undefined && ![...partner].some(([value, mate]) => value > other === mate < index)) pair(index, other); }
    if (!used.size) { const type = value => typeof value === 'string' ? '' : value.type; if (old.length === added.length) old.forEach((index, offset) => { if (type(base[index]) === type(side[added[offset]]) || old.length === 1) pair(index, added[offset]); }); else for (let offset = 0; offset < Math.min(old.length, added.length); offset++) if (type(base[old[offset]]) === type(side[added[offset]])) pair(old[offset], added[offset]); else break; }
    let slot = i; for (const other of added) if (partner.has(other)) { change[partner.get(other)] = side[other]; slot = partner.get(other) + 1; } else inserted[slot].push(side[other]);
    for (const index of old) if (!used.has(index)) change[index] = null; if (nextI < base.length) own[nextI] = side[nextJ]; i = nextI + 1; j = nextJ + 1;
  }
  return { change, own, inserted };
}
const containers = block => Array.isArray(block?.content) && block.content.length > 0 && block.content.every(child => child && child.type !== 'text' && !child.marks && child.type !== 'hardBreak');
/** winner comes first where both added something and stays where both changed the same entry. Returns {list, conflict}. */
export function mergeLists(base, winner, loser) {
  const keys = base.map(keyOf), w = script(base, keys, winner), l = script(base, keys, loser), list = []; let conflict = false;
  // A block that one side moved and the other changed: the change goes to the new place.
  const moved = (from, to) => { const places = new Map(); from.inserted.forEach(slot => slot.forEach((block, offset) => places.set(blockIdOf(block) ? `#${blockIdOf(block)}` : keyOf(block), [slot, offset]))); base.forEach((block, index) => { if (from.change[index] !== null || !to.change[index]) return; const place = places.get(blockIdOf(block) ? `#${blockIdOf(block)}` : keys[index]); if (!place || keyOf(place[0][place[1]]) !== keys[index]) return; place[0][place[1]] = to.change[index]; to.change[index] = null; }); }; moved(w, l); moved(l, w);
  for (let index = 0; index <= base.length; index++) {
    const first = w.inserted[index], known = new Map(); for (const block of first) known.set(keyOf(block), (known.get(keyOf(block)) || 0) + 1);
    list.push(...first, ...l.inserted[index].filter(block => { const key = keyOf(block), count = known.get(key); if (!count) return true; known.set(key, count - 1); return false; }));
    if (index === base.length) break; const a = w.change[index], b = l.change[index];
    if (a === undefined) { if (b === undefined) list.push(blockIdOf(w.own[index]) && blockIdOf(w.own[index]) !== blockIdOf(base[index]) ? w.own[index] : l.own[index]); else if (b !== null) list.push(b); }
    else if (a === null) { if (b) list.push(b); }
    else if (!b || keyOf(a) === keyOf(b)) list.push(a);
    else {
      const old = base[index], merged = typeof a === 'object' && a.type === b.type && a.type === old.type && containers(a) && containers(b) && containers(old) ? mergeLists(old.content, a.content, b.content) : null;
      if (!merged) { conflict = true; list.push(a); continue; }
      const attrs = {}; for (const key of new Set([...Object.keys(a.attrs || {}), ...Object.keys(b.attrs || {})])) { const was = JSON.stringify(old.attrs?.[key]), mine = JSON.stringify(a.attrs?.[key]), other = JSON.stringify(b.attrs?.[key]); if (mine !== other && mine !== was && other !== was && key !== 'blockId') conflict = true; const value = mine === was ? b.attrs?.[key] : a.attrs?.[key]; if (value !== undefined) attrs[key] = value; }
      if (merged.conflict) conflict = true; list.push({ ...a, ...(Object.keys(attrs).length ? { attrs } : {}), content: merged.list });
    }
  }
  return { list, conflict };
}
const plain = node => node.text ?? (node.type === 'hardBreak' ? '\n' : (node.content || []).map(plain).join(node.content?.some(child => child.type !== 'text' && child.content) ? '\n' : ''));
const written = (node, depth = 0) => ['bulletList', 'orderedList', 'taskList'].includes(node.type) ? (node.content || []).map((item, index) => `${'  '.repeat(depth)}${node.type === 'orderedList' ? `${index + 1}.` : node.type === 'taskList' ? `- [${item.attrs?.checked ? 'x' : ' '}]` : '-'} ${(item.content || []).map(child => written(child, depth + 1)).join('\n')}`).join('\n') : node.type === 'heading' ? `${'#'.repeat(node.attrs?.level || 1)} ${plain(node)}` : plain(node);
/** The Markdown of merged blocks: each block as the side that has it wrote it. The editor writes the exact form with the next edit. */
function textOfBlocks(blocks, sides) {
  const known = new Map(); for (const [rich, page] of sides) { const list = rich.document.content || [], parts = page.content.split('\n\n'); if (list.length === parts.length) list.forEach((block, index) => { const key = keyOf(block); if (!known.has(key)) known.set(key, parts[index]); }); }
  return blocks.map(block => known.get(keyOf(block)) ?? written(block)).join('\n\n');
}
const parse = rich => { try { return rich ? JSON.parse(rich) : {}; } catch { return {}; } };
/** Pages as {content, rich}. Without a common version, or with older HTML pages, the later page stays and it is a conflict. */
export function mergeDocuments(base, winner, loser) {
  if (!base) return { ...winner, conflict: true }; const b = parse(base.rich), w = parse(winner.rich), l = parse(loser.rich), lines = () => mergeLists(base.content.split('\n'), winner.content.split('\n'), loser.content.split('\n'));
  const same = (x, y) => x.content === y.content && x.rich === y.rich; if (same(base, winner)) return { ...loser, conflict: false }; if (same(base, loser)) return { ...winner, conflict: false };
  if (b.document && w.document && l.document) { const { list, conflict } = mergeLists(b.document.content || [], w.document.content || [], l.document.content || []); const text = lines(); return { content: text.conflict ? textOfBlocks(list, [[w, winner], [l, loser], [b, base]]) : text.list.join('\n'), rich: JSON.stringify({ document: { ...w.document, content: list }, html: null }), conflict }; }
  if ([b, w, l].every(value => !value.document && !value.html)) { const { list, conflict } = lines(); return { content: list.join('\n'), rich: winner.rich, conflict }; }
  return { ...winner, conflict: true };
}

// ---------- changes of a text on the wire ----------
const splice = (from, to) => { let start = 0, end = 0; const limit = Math.min(from.length, to.length); while (start < limit && from[start] === to[start]) start++; while (end < limit - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end++; return [start, from.length - start - end, to.slice(start, to.length - end)]; };
const pieces = text => text.split(text.startsWith('{') ? /(?=\{"type":)/ : /(?<=\n)/);
/** [[position in the old text, characters to drop, new text], …] from front to back. */
export function textDelta(from, to) {
  if (from === to) return []; const one = splice(from, to); if (one[2].length < 400) return [one];
  const a = pieces(from), b = pieces(to), changes = []; let i = 0, j = 0, position = 0;
  for (const [nextI, nextJ] of [...matches(a, b), [a.length, b.length]]) { const old = a.slice(i, nextI).join(''), next = b.slice(j, nextJ).join(''); if (old !== next) { const [start, drop, text] = splice(old, next); changes.push([position + start, drop, text]); } position += old.length + (a[nextI]?.length || 0); i = nextI + 1; j = nextJ + 1; }
  return JSON.stringify(changes).length < one[2].length ? changes : [one];
}
export function applyDelta(text, changes) { let result = '', position = 0; for (const [start, drop, added] of changes) { result += text.slice(position, start) + added; position = start + drop; } return result + text.slice(position); }
