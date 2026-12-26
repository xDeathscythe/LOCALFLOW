import assert from 'node:assert/strict';
import { sizeOf, groupsOf, placeNear, arrange, boundsOf, JOIN } from '../src/garden/geometry.mjs';

const thought = (id, x, y, text = 'A thought about the shop window') => ({ id, x, y, text, kind: 'thought', by: 'me', createdAt: 0 });
const overlaps = (a, b) => { const p = sizeOf(a), q = sizeOf(b); return Math.abs(a.x - b.x) < (p.w + q.w) / 2 && Math.abs(a.y - b.y) < (p.h + q.h) / 2; };

const short = sizeOf(thought('a', 0, 0, 'Tea')), long = sizeOf(thought('a', 0, 0, 'word '.repeat(600))), wide = sizeOf(thought('a', 0, 0, '庭の石と砂の話をもう一度考える'));
assert(short.w < long.w && short.h < long.h && long.w <= 304 && long.h < 260, 'Footprints grow with the text and stay readable');
assert(wide.w > sizeOf(thought('a', 0, 0, 'fifteen letters')).w, 'Han and kana take more room');

const { w } = sizeOf(thought('a', 0, 0));
assert.deepEqual(groupsOf([thought('a', 0, 0), thought('b', w + JOIN - 1, 0), thought('c', 0, 2000)]), [['a', 'b'], ['c']], 'Rings that touch join');
assert.equal(groupsOf([thought('a', 0, 0), thought('b', w + JOIN + 1, 0)]).length, 2, 'Rings that do not touch stay apart');

let grown = [thought('t0', 0, 0)];
for (let i = 1; i < 40; i++) grown = [...grown, { ...thought(`t${i}`, 0, 0, 'x'.repeat(4 + i * 7)) }].map((t, at, all) => at === all.length - 1 ? { ...t, ...placeNear(all.slice(0, -1), all[0], sizeOf(t)) } : t);
for (let i = 0; i < grown.length; i++) for (let j = i + 1; j < grown.length; j++) assert(!overlaps(grown[i], grown[j]), `${i} and ${j} overlap`);
assert.equal(groupsOf(grown).length, 1, 'New thoughts join the one they grew from');

const wanted = [['t1', 't5', 't9', 't30'], ['t2', 't3', 't4'], ['t10', 'missing', 't1']];
const moves = arrange(grown, wanted), at = new Map(moves.map(m => [m.id, m])), moved = grown.map(t => ({ ...t, ...at.get(t.id) }));
assert.equal(moves.length, 40, 'Every thought gets one place');
const groups = groupsOf(moved).map(ids => ids.toSorted());
for (const ids of [['t1', 't5', 't9', 't30'], ['t2', 't3', 't4'], ['t10']]) assert(groups.some(group => JSON.stringify(group) === JSON.stringify(ids.toSorted())), `Group ${ids} stays together and separate`);
for (let i = 0; i < moved.length; i++) for (let j = i + 1; j < moved.length; j++) assert(!overlaps(moved[i], moved[j]));
assert(boundsOf(moved).w > 0);
console.log('GARDEN_GEOMETRY_OK');
