// The logic behind the phone's screens: the page tree, search marks, database values, months, times and link words.
import assert from 'node:assert/strict';
import { flatPages, treeRows } from '../mobile/src/pages/tree-rows.ts';
import { marks, matches } from '../mobile/src/ui/marks.ts';
import { ago, clock, dayName } from '../mobile/src/ui/time.ts';
import { canEdit, layoutOf, propertyText, covers, dateOf, dateText, listOf, monthDays, progressOf, stepMonth, telling, textOf, titleOf } from '../mobile/src/database/values.ts';
import { linkWords } from '../mobile/src/settings/link-words.ts';

assert.equal(layoutOf('future'), 'table');
assert.equal(layoutOf('list'), 'list');
for (const type of ['unique_id', 'created_by', 'created_time', 'last_edited_by', 'last_edited_time', 'formula', 'rollup', 'future']) assert(!canEdit({ type }));
assert.equal(propertyText({ type: 'verification' }, { state: 'unverified' }), 'Unverified');
assert.equal(propertyText({ type: 'place' }, { name: 'Office', address: 'Main Street' }), 'Office, Main Street');
assert.equal(propertyText({ type: 'rollup' }, [{ name: 'One' }, { name: 'Two' }]), 'One, Two');
const node = (id, children = []) => ({ id, kind: 'note', label: id, children });
const tree = [node('a', [node('b', [node('c')]), node('d')]), node('e')];
assert.deepEqual(treeRows(tree, new Set(['a', 'e'])).map(row => [row.node.id, row.depth, row.open]), [['a', 0, true], ['b', 1, false], ['d', 1, false], ['e', 0, false]]);
assert.deepEqual(treeRows(tree, new Set(['b'])).map(row => row.node.id), ['a', 'e'], 'a page inside a closed one stays hidden');
assert.deepEqual(flatPages(tree, 'b').map(page => [page.node.id, page.path]), [['a', ''], ['d', 'a'], ['e', '']], 'a branch cannot be moved into itself');
const many = Array.from({ length: 2200 }, (_, i) => node(`n${i}`)), started = performance.now();
treeRows([node('root', many)], new Set(['root'])); assert.ok(performance.now() - started < 60, 'opening 2,200 pages is instant');

const hits = (text, query) => marks(text, query).filter(part => part.hit).map(part => part.text);
assert.deepEqual(hits('Žabljak park office, zabljak', 'zabljak'), ['Žabljak', 'zabljak']);
assert.deepEqual(hits('Проклета авлија', 'авли'), ['авли']);
assert.deepEqual(hits('日本語の検索を確認する', '検索'), ['検索']);
assert.equal(marks('e\u0301te\u0301 and été', 'ete').map(part => part.text).join(''), 'e\u0301te\u0301 and été', 'no letter is lost');
assert.deepEqual(marks('plain', '  '), [{ text: 'plain', hit: false }]);
assert.ok(matches('Weekly notes, Week 51', 'week not')); assert.ok(!matches('Weekly notes', 'week 51')); assert.ok(matches('anything', ''));

const now = new Date(2026, 11, 24, 15, 0).getTime(), before = minutes => now - minutes * 60_000;
assert.deepEqual([0, 1, 59, 60, 180, 16 * 60, 60 * 48].map(minutes => ago(before(minutes), now)), ['just now', '1 minute ago', '59 minutes ago', '1 hour ago', '3 hours ago', 'yesterday', '22 Dec']);
assert.equal(ago(new Date(2024, 0, 3).getTime(), now), '3 Jan 2024'); assert.equal(ago(undefined, now), '');
assert.deepEqual([dayName(before(60), now), dayName(before(60 * 20), now)], ['Today', 'Yesterday']);
assert.deepEqual([clock(0), clock(65), clock(3725)], ['0:00', '1:05', '62:05']);

const year = new Date(2026, 5, 1);
assert.equal(dateText({ start: '2026-01-03' }, year), '3 Jan'); assert.equal(dateText({ start: '2026-01-03T23:30:00Z' }, year), '3 Jan', 'the time zone never moves a day');
assert.equal(dateText({ start: '2026-01-03', end: '2026-01-05' }, year), '3–5 Jan'); assert.equal(dateText({ start: '2026-01-30', end: '2026-02-02' }, year), '30 Jan–2 Feb');
assert.equal(dateText({ start: '2025-12-30', end: '2026-01-02' }, year), '30 Dec 2025–2 Jan'); assert.equal(dateText({ start: null }, year), ''); assert.equal(dateText({ start: 'soon' }, year), '');
assert.deepEqual([null, undefined, false, true, 0, 1234.5, ['a', { name: 'b' }, null], { name: 'Mila' }, {}].map(value => textOf(value)), ['', '', '', 'Yes', '0', '1,234.5', 'a, b', 'Mila', '']);
assert.deepEqual(listOf([{ name: 'x' }, 'y']), ['x', 'y']); assert.deepEqual(listOf(''), []); assert.deepEqual(dateOf('2026-01-03'), { start: '2026-01-03' });
const status = { id: 's', name: 'Status', type: 'status', options: [{ name: 'New' }, { name: 'Half' }, { name: 'Done' }] };
assert.deepEqual(['New', 'Half', 'Done', 'Gone', ''].map(value => progressOf(status, value)), [0, .5, 1, 0, 0]);
const properties = [{ id: 't', name: 'Name', type: 'title' }, { id: 'n', name: 'Hours', type: 'number' }, status, { id: 'd', name: 'Due', type: 'date' }];
assert.deepEqual(telling(properties).map(property => property.id), ['d', 'n']); assert.deepEqual(telling(properties, { visible: ['n'] }).map(property => property.id), ['n']);
assert.equal(titleOf({ id: '1', values: { t: 'Row' } }, properties), 'Row'); assert.equal(titleOf({ id: '1', values: {} }, properties), 'Untitled');

const january = monthDays('2026-01', 1);
assert.equal(january[0], '2025-12-29'); assert.equal(january.length % 7, 0); assert.ok(january.includes('2026-01-31'));
assert.equal(monthDays('2026-02', 0).length, 28, 'a month that fits four weeks has no empty ones');
for (let m = 1; m <= 12; m++) for (const first of [0, 1, 6]) { const days = monthDays(`2028-${String(m).padStart(2, '0')}`, first); assert.equal(new Date(`${days[0]}T12:00`).getDay(), first); assert.equal(new Set(days).size, days.length); }
assert.deepEqual([stepMonth('2026-12', 1), stepMonth('2026-01', -1)], ['2027-01', '2025-12']);
assert.ok(covers({ start: '2026-01-03', end: '2026-01-05' }, '2026-01-04')); assert.ok(!covers({ start: '2026-01-03' }, '2026-01-04')); assert.ok(!covers({}, '2026-01-04'));

const idle = { phase: 'idle', done: 0, total: 0, unsent: 0, conflicts: 0 };
assert.equal(linkWords({ phase: 'online', computer: 'Eventide', via: 'home' }, idle), 'Eventide, home network');
assert.equal(linkWords({ phase: 'offline' }, { ...idle, unsent: 3 }), 'Offline, 3 changes waiting'); assert.equal(linkWords({ phase: 'offline' }, { ...idle, unsent: 1 }), 'Offline, 1 change waiting');
assert.equal(linkWords({ phase: 'online', computer: 'Eventide', via: 'home' }, { ...idle, phase: 'syncing', done: 9, total: 60 }), 'Fetching pages, 9 of 60');
console.log('mobile-ui: ok');

// A plugin option of `false` removes the permission from the whole app, also for the parts that need it.
const { default: app } = await import('../mobile/app.json', { with: { type: 'json' } });
for (const plugin of app.expo.plugins) if (Array.isArray(plugin)) for (const [name, value] of Object.entries(plugin[1] ?? {})) assert(!(/^(microphone|camera)Permission$/.test(name) && value === false), `${plugin[0]} would take ${name} away from LocalFlow`);
