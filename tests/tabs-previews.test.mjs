// Tab groups and split view (arrangement), own emoji, page analytics and the people filter of the search. Made-up data only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesStore } from '../host/notes-store.mjs';

// The arrangement of tabs is plain TypeScript; Node runs it with type stripping.
const groups = await import('../src/components/notes/tab-groups.ts');
const tab = (key, extra = {}) => ({ key, stack: [key], at: 0, ...extra }), keys = list => list.map(item => `${item.key}${item.group ? `:${item.group}` : ''}`);
{
  let tabs = [tab('a'), tab('b'), tab('c'), tab('d'), tab('p', { pinned: true })], list = [];
  assert.deepEqual(keys(groups.arrange(tabs)), ['p', 'a', 'b', 'c', 'd'], 'pinned tabs first');
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'create', keys: ['b', 'd'], id: 'g1', name: 'Work' }));
  assert.deepEqual(keys(tabs), ['p', 'a', 'b:g1', 'd:g1', 'c'], 'a new group gathers its tabs where the first one was'); assert.equal(list[0].name, 'Work'); assert.ok(list[0].color);
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'order', keys: ['c'], before: 'd' }));
  assert.deepEqual(keys(tabs), ['p', 'a', 'b:g1', 'c:g1', 'd:g1'], 'dropped between two tabs of a group, a tab joins it');
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'shift', group: 'g1', by: -1 }));
  assert.deepEqual(keys(tabs), ['p', 'b:g1', 'c:g1', 'd:g1', 'a'], 'a group moves over the tab before it, never over pinned tabs');
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'shift', group: 'g1', by: -1 }));
  assert.deepEqual(keys(tabs), ['p', 'b:g1', 'c:g1', 'd:g1', 'a']);
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'collapse', group: 'g1' })); assert.equal(list[0].collapsed, true);
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'add', keys: ['a'], group: 'g1' })); assert.equal(list[0].collapsed, false, 'adding a tab opens the group'); assert.deepEqual(keys(tabs), ['p', 'b:g1', 'c:g1', 'd:g1', 'a:g1']);
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'leave', keys: ['c'] })); assert.deepEqual(keys(tabs), ['p', 'b:g1', 'd:g1', 'a:g1', 'c'], 'a tab leaves to the end of its group');
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'order', keys: ['b', 'd'], before: 'p' }));
  assert.deepEqual(keys(tabs), ['p', 'b', 'd', 'a:g1', 'c'], 'several chosen tabs move together; pinned stay first');
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'create', keys: ['p'], id: 'g2' })); assert.equal(list.length, 1, 'a pinned tab makes no group');
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'ungroup', group: 'g1' })); assert.deepEqual(list, [], 'a group without tabs goes'); assert.deepEqual(keys(tabs), ['p', 'b', 'd', 'a', 'c']);
  // Kept over restarts beside the tabs, under a key of its own.
  const storage = new Map(), local = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  ({ tabs, groups: list } = groups.changeGroups(tabs, list, { type: 'create', keys: ['a', 'c'], id: 'g3', name: 'Reading', color: 'green' }));
  groups.saveTabLayout(local, tabs, list, { ref: 'b', size: .4 }); const back = groups.loadTabLayout(local);
  assert.deepEqual(back.groups, [{ id: 'g3', name: 'Reading', color: 'green' }]); assert.deepEqual(back.member, { a: 'g3', c: 'g3' }); assert.deepEqual(back.split, { ref: 'b', size: .4 });
  assert.deepEqual(keys(groups.withGroups([tab('p', { pinned: true }), tab('a'), tab('b'), tab('c')], back.member)), ['p', 'a:g3', 'c:g3', 'b']);
  storage.set('localflow.notes.tab-groups.v1', '{bad'); assert.deepEqual(groups.loadTabLayout(local), { groups: [], member: {}, split: null }, 'a damaged entry is ignored');
  storage.set('localflow.notes.tab-groups.v1', JSON.stringify({ groups: [{ id: 'x', color: 'neon' }], member: { a: 'x', b: 'missing' }, split: { ref: 'a', size: 9 } }));
  assert.deepEqual(groups.loadTabLayout(local), { groups: [{ id: 'x', name: '', color: 'gray' }], member: { a: 'x' }, split: { ref: 'a', size: .8 } });
}

const directory = mkdtempSync(join(tmpdir(), 'localflow-tabs-'));
try {
  let store = createNotesStore(directory);
  // Own emoji.
  assert.deepEqual(store.emojiList(), []);
  store.emojiSave({ name: 'Party Parrot', icon: 'localflow-asset://parrot.png' }); store.emojiSave({ name: ':ship_it:', icon: 'https://example.com/ship.png' });
  assert.deepEqual(store.emojiList().map(emoji => emoji.name), ['party_parrot', 'ship_it'], 'names are short and lower case');
  assert.throws(() => store.emojiSave({ name: 'ship_it', icon: 'localflow-asset://other.png' }), /already/);
  assert.throws(() => store.emojiSave({ name: 'bad name!', icon: 'localflow-asset://x.png' }), /name/); assert.throws(() => store.emojiSave({ name: 'x', icon: 'javascript:alert(1)' }), /image|picture/);
  store.emojiSave({ name: 'shipit', icon: 'localflow-asset://ship2.png', previous: 'ship_it' }); assert.deepEqual(store.emojiList().map(emoji => [emoji.name, emoji.icon]), [['party_parrot', 'localflow-asset://parrot.png'], ['shipit', 'localflow-asset://ship2.png']], 'renamed with a new picture');
  store.emojiRemove({ name: 'party_parrot' }); assert.deepEqual(store.emojiList().map(emoji => emoji.name), ['shipit']);

  // Page analytics: views per day and by whom.
  store.workspaceSave({ settings: { user: { name: 'Ada Example' } } });
  const page = store.create({ label: 'Roadmap', content: 'Plans with [@Grace Example](localflow-person:Grace%20Example).' }), other = store.create({ label: 'Groceries', content: 'Milk' });
  store.pageVisit({ id: page.id }); store.pageVisit({ id: page.id }); store.pageVisit({ id: other.id });
  let views = store.pageAnalytics({ id: page.id, days: 7 }); assert.equal(views.days.length, 7); assert.equal(views.days.at(-1).count, 2, 'today'); assert.equal(views.inRange, 2); assert.equal(views.total, 2); assert.equal(views.activeDays, 1);
  assert.deepEqual(views.viewers.map(viewer => [viewer.name, viewer.count]), [['Ada Example', 2]]);
  store.workspaceSave({ settings: { user: { name: 'Ada E.' } } }); store.pageVisit({ id: page.id }); views = store.pageAnalytics({ id: page.id });
  assert.equal(views.days.length, 30); assert.deepEqual(views.viewers.map(viewer => [viewer.name, viewer.count]), [['Ada Example', 2], ['Ada E.', 1]]);
  assert.throws(() => store.pageAnalytics({ id: 'missing' }), /not found/);
  store.pagesRemove({ ids: [other.id] }); store.trashDelete({ all: true }); store.close(); store = createNotesStore(directory);
  assert.equal(store.pageAnalytics({ id: page.id }).total, 3, 'kept over a restart');

  // People in the search: made, changed, assigned, mentioned or commented.
  const tasks = store.create({ kind: 'database', label: 'Tasks' }); let db = store.databaseRead(tasks.id);
  store.databasePatch({ id: tasks.id, revision: db.revision, properties: [...db.properties, { id: 'owner', name: 'Owner', type: 'person' }] });
  store.databaseAddRow({ id: tasks.id, label: 'Write report', values: { owner: [{ name: 'Linus Example' }] } }); store.databaseAddRow({ id: tasks.id, label: 'Water plants' });
  const people = store.searchPeople(); for (const name of ['Ada E.', 'Grace Example', 'Linus Example']) assert.ok(people.includes(name), name);
  const titles = (filters, query = '') => store.search({ query, filters }).results.map(result => result.title).sort();
  assert.deepEqual(titles({ people: ['Grace Example'] }), ['Roadmap'], 'mentioned');
  assert.deepEqual(titles({ people: ['linus example'] }), ['Write report'], 'assigned, any case');
  assert.deepEqual(titles({ people: ['Grace Example', 'Linus Example'] }), ['Roadmap', 'Write report'], 'any of them');
  assert.deepEqual(titles({ people: ['Grace Example'] }, 'groceries'), []); assert.deepEqual(titles({ people: ['Nobody'] }), []);
  assert.ok(titles({}).includes('Water plants'), 'without people the search is as before');
  // Every match counts, not only the first 200: the one row of Linus comes after 260 others.
  for (let at = 0; at < 260; at++) store.create({ label: `Plain page ${at}`, content: 'plain words' }); store.databaseAddRow({ id: tasks.id, label: 'Plain row of Linus', values: { owner: [{ name: 'Linus Example' }] } });
  const plain = store.search({ query: 'plain', filters: { people: ['Linus Example'] }, sort: 'created_old' }); assert.deepEqual(plain.results.map(result => result.title), ['Plain row of Linus']); assert.equal(plain.total, 1);
  store.close();
  console.log('tabs and previews: ok');
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
