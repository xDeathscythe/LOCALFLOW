// Order keys, three-way merge, text changes and field stamps of the sync, with random data.
import assert from 'node:assert/strict';
import { assignOrder, between, spread, validKey } from '../host/sync/order.mjs';
import { applyDelta, mergeDocuments, mergeLists, textDelta } from '../host/sync/merge.mjs';
import { build, difference, leaf, names, object, pack, records, relation, same, stampOf, treeOf, unpack } from '../host/sync/fields.mjs';

let seed = Number(process.env.LOCALFLOW_TEST_SEED || 7); const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, pick = list => list[Math.floor(random() * list.length)], int = count => Math.floor(random() * count);
const increasing = list => list.every((key, index) => validKey(key) && (!index || list[index - 1] < key));

// Order: any sequence of moves keeps the list sorted and changes few keys.
{
  let list = spread(null, null, 200).map((key, id) => ({ id, key })); assert.ok(increasing(list.map(entry => entry.key)));
  for (let step = 0; step < 4000; step++) {
    if (random() < .3) list.splice(int(list.length + 1), 0, { id: 1000 + step, key: undefined }); else { const [entry] = list.splice(int(list.length), 1); list.splice(int(list.length + 1), 0, entry); } if (list.length > 300) list.splice(int(list.length), 1);
    const keys = assignOrder(list.map(entry => entry.key)); assert.ok(increasing(keys), `step ${step}`); assert.ok(keys.filter((key, index) => key !== list[index].key).length <= 1); list.forEach((entry, index) => { entry.key = keys[index]; });
  }
  let front = 'a0', back = 'a0'; for (let i = 0; i < 5000; i++) { front = between(null, front); back = between(back, null); } assert.ok(front < 'a0' && back > 'a0' && back.length < 6 && front.length < 6);
  assert.ok(increasing(assignOrder(['a1', 'a1', 'a1', 'a0', 'x-', undefined])));
}
// Blocks.
const text = (value, blockId) => ({ type: 'paragraph', ...(blockId ? { attrs: { blockId } } : {}), content: value ? [{ type: 'text', text: value }] : undefined });
const task = value => ({ type: 'taskItem', attrs: { checked: false }, content: [text(value)] }), page = (...blocks) => ({ content: blocks.map(block => block.content?.[0]?.text || '').join('\n'), rich: JSON.stringify({ document: { type: 'doc', content: blocks }, html: null }) }), blocksOf = value => JSON.parse(value.rich).document.content;
{
  const base = page(text('one'), text('two'), text('three'));
  let merged = mergeDocuments(base, page(text('one!'), text('two'), text('three')), page(text('one'), text('two?'), text('three'), text('four'))); assert.equal(merged.conflict, false); assert.deepEqual(blocksOf(merged).map(block => block.content[0].text), ['one!', 'two?', 'three', 'four']); assert.equal(merged.content, 'one!\ntwo?\nthree\nfour');
  merged = mergeDocuments(base, page(text('A'), text('two'), text('three')), page(text('B'), text('two'), text('three'), text('kept'))); assert.equal(merged.conflict, true); assert.deepEqual(blocksOf(merged).map(block => block.content[0].text), ['A', 'two', 'three', 'kept']);
  // The Markdown beside the blocks keeps every text as well, also where its lines alone would be a conflict.
  { const old = { content: 'x\n\ny', rich: page(text('x'), text('y')).rich }, one = { content: '**new**\n\ny', rich: page(text('new'), text('y')).rich }, two = { content: 'added\n\nx', rich: page(text('added'), text('x')).rich }, result = mergeDocuments(old, one, two); assert.equal(result.conflict, false); assert.equal(result.content, 'added\n\n**new**'); }
  // Both add at the end: both stay, nothing is a conflict. Deleting a block the other side edits keeps the edit.
  merged = mergeDocuments(base, page(text('one'), text('two'), text('three'), text('mine')), page(text('one'), text('two'), text('three'), text('yours'))); assert.equal(merged.conflict, false); assert.deepEqual(blocksOf(merged).slice(3).map(block => block.content[0].text), ['mine', 'yours']);
  merged = mergeDocuments(base, page(text('one'), text('three')), page(text('one'), text('two, longer'), text('three'))); assert.equal(merged.conflict, false); assert.ok(blocksOf(merged).some(block => block.content[0].text === 'two, longer'));
  // Different items of one list.
  const list = (...items) => ({ type: 'taskList', content: items }), done = value => ({ ...task(value), attrs: { checked: true } });
  merged = mergeDocuments(page(list(task('a'), task('b'), task('c'))), page(list(done('a'), task('b'), task('c'))), page(list(task('a'), task('b'), done('c'), task('d')))); assert.equal(merged.conflict, false); assert.deepEqual(blocksOf(merged)[0].content.map(item => [item.content[0].content[0].text, item.attrs.checked]), [['a', true], ['b', false], ['c', true], ['d', false]]);
  // One side moves a block, the other changes it.
  merged = mergeDocuments(page(text('one', 'x1'), text('two', 'x2'), text('three', 'x3')), page(text('two', 'x2'), text('three', 'x3'), text('one', 'x1')), page(text('one, new', 'x1'), text('two', 'x2'), text('three', 'x3'))); assert.equal(merged.conflict, false); assert.deepEqual(blocksOf(merged).map(block => block.content[0].text), ['two', 'three', 'one, new']);
  assert.equal(mergeDocuments(null, page(text('x')), page(text('y'))).conflict, true);
}
// Random edits: the order of the sides does not matter for the caller, and no text a side added is lost without a conflict.
for (let round = 0; round < 1500; round++) {
  const base = Array.from({ length: int(9) }, (_, index) => text(`b${index}`, random() < .5 ? `i${index}` : undefined)); let count = 0;
  const edit = side => { const list = structuredClone(base); for (let step = 0; step < 1 + int(4); step++) { const kind = int(4), index = int(list.length); if (kind === 0) list.splice(int(list.length + 1), 0, text(`${side}${count++}`)); else if (!list.length) continue; else if (kind === 1) list[index].content = [{ type: 'text', text: `${side}${count++}` }]; else if (kind === 2) list.splice(index, 1); else list.splice(int(list.length), 0, ...list.splice(index, 1)); } return list; };
  const a = edit('A'), b = edit('B'), { list, conflict } = mergeLists(base, a, b), now = new Set(list.map(block => block.content?.[0]?.text));
  for (const block of a) { const word = block.content?.[0]?.text; if (word?.startsWith('A')) assert.ok(now.has(word), `${word} is lost`); } for (const block of b) { const word = block.content?.[0]?.text; if (word?.startsWith('B')) assert.ok(conflict || now.has(word), `${word} is lost`); }
  assert.deepEqual(mergeLists(base, a, base).list, a); assert.deepEqual(mergeLists(base, base, b).list, b); assert.deepEqual(mergeLists(base, a, a).list, a);
}
for (let round = 0; round < 1500; round++) {
  const make = () => Array.from({ length: int(60) }, () => pick(['{"type":"a","text":"', 'word ', 'x', '\n', 'ж', '"}'])).join(''), from = (random() < .5 ? '{' : '') + make(), to = random() < .5 ? make() : from.slice(0, int(from.length)) + make() + from.slice(int(from.length)); assert.equal(applyDelta(from, textDelta(from, to)), to);
}
{ const lines = Array.from({ length: 3000 }, (_, index) => `line ${index} with some words\n`), next = lines.slice(); next[3] = 'A\n'; next[2900] = 'B\n'; const delta = textDelta(lines.join(''), next.join('')); assert.equal(applyDelta(lines.join(''), delta), next.join('')); assert.ok(JSON.stringify(delta).length < 120); }
// Records: what a record differs in is written, and the record comes back from its fields.
const shape = object({ look: object(), tags: names, items: records({ options: records({}, { key: 'name' }), only: names }), recent: records({}, { sorted: false }) });
{
  const make = () => ({ label: pick(['a', 'b/c', '100%']), ...(random() < .5 ? { look: { icon: int(3), 'a/b': 1 } } : {}), tags: random() < .2 ? null : [...new Set(Array.from({ length: int(5) }, () => pick(['x', 'y/z', '~', 'q%', 'w'])))], items: random() < .1 ? 'odd' : [...new Set(Array.from({ length: int(5) }, () => `i/${int(6)}`))].map(id => ({ id, name: int(4), options: [...new Set(Array.from({ length: int(4) }, () => `o${int(5)}`))].map(name => ({ name, color: int(3) })), only: ['k'].slice(int(2)) })), files: [{ url: int(3) }] });
  let fields = new Map(), clock = 0, numbers = [], origin = id => { if (!numbers.includes(id)) numbers.push(id); return numbers.indexOf(id); };
  for (let step = 0; step < 3000; step++) {
    const value = make(), stamp = { t: ++clock, o: pick(['A', 'B']), ...(random() < .2 ? { seen: { C: clock } } : {}) }; difference(shape, value, treeOf(fields), '', (path, item) => fields.set(path, { value: item, stamp }));
    assert.ok(same(build(shape, treeOf(fields)), value), `step ${step}`); difference(shape, value, treeOf(fields), '', path => assert.fail(`${path} differs`));
    const packed = JSON.parse(JSON.stringify(pack(fields, origin))); fields = unpack(packed, index => numbers[index]); assert.ok(same(build(shape, treeOf(fields)), value));
  }
}
assert.equal(relation({ t: 1, o: 'A' }, { t: 2, o: 'B', seen: { A: 1 } }), 'older'); assert.equal(relation({ t: 1, o: 'A' }, { t: 2, o: 'B' }), 'both'); assert.equal(relation({ t: 2, o: 'A' }, { t: 1, o: 'A' }), 'newer'); assert.equal(relation({ t: 2, o: 'A' }, { t: 2, o: 'A' }), 'same'); assert.deepEqual(stampOf({ t: 5, o: 'A' }, { A: 5, B: 2 }), { t: 5, o: 'A', seen: { B: 2 } });
console.log('SYNC_MERGE_OK: order keys, blocks, list items, moves, texts and record fields with random edits');
