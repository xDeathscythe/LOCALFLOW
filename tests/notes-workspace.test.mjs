// Search, links, reminders, inbox, Trash, sidebar data, tasks and calendar of the notes store, and search with 20 000 pages.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesStore } from '../host/notes-store.mjs';
import { instantOf, nextRepeat, reminderAt } from '../host/notes/workspace/dates.mjs';
import { marksIn, parseQuery } from '../host/notes/workspace/words.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-workspace-'));
let store;
try {
  // Keep the task and its one-hour reminder on the same local calendar day.
  mock.timers.enable({ apis: ['Date'], now: new Date(2026, 5, 15, 11).getTime() });
  store = createNotesStore(directory); const titles = query => store.search(typeof query === 'string' ? { query } : query).results.map(result => result.title);
  // Dates.
  assert.equal(instantOf('2026-07-01T12:00', 'America/New_York'), Date.parse('2026-07-01T16:00:00Z')); assert.equal(instantOf('2026-01-01T12:00', 'Asia/Tokyo'), Date.parse('2026-01-01T03:00:00Z'));
  assert.equal(reminderAt({ start: '2026-12-25', reminder: { minutesBefore: 1440 } }), new Date(2026, 11, 24, 9).getTime()); assert.equal(new Date(nextRepeat(new Date(2026, 0, 31, 8).getTime(), { every: 1, unit: 'month' }, new Date(2026, 1, 1).getTime())).getDate(), 28);
  // Search.
  for (const [text, term, expected] of [
    ['🌱 Zürich 東京', 'zurich', 'Zürich'], ['Straße 冒険', '冒険', '冒険'],
    ['Crème brûlée', 'brulee', 'brûlée'], ['a\u0301 خبر', 'خبر', 'خبر'],
  ]) {
    const [range] = marksIn(text, parseQuery(term).terms);
    assert.equal(text.slice(...range), expected);
  }
  assert.deepEqual(marksIn('A recent page', []), []);
  const preview = store.create({ label: 'Preview', content: '🌿東京'.repeat(2000), html: '<p>Rich content</p>' });
  assert.equal(store.searchPreviewRead({ id: preview.id }), preview.content.slice(0, 6000));
  store.save({ ...preview, content: 'Changed' });
  assert.equal(store.searchPreviewRead({ id: preview.id }), 'Changed');
  store.remove(preview.id);
  assert.throws(() => store.searchPreviewRead({ id: preview.id }), /not found/);
  store.trashDelete({ ids: [preview.id] });
  const plan = store.create({ label: 'LocalFlow plan', content: '# Plan\n\nWe go to **Zürich** on Monday. 東京タワーに行きました。' });
  mock.timers.tick(1000); // Give created_old two distinct creation times.
  const other = store.create({ label: 'Đorđe notes', parentId: plan.id, document: { type: 'doc', content: [{ type: 'paragraph', attrs: { blockId: 'b1' }, content: [{ type: 'text', text: 'see the ' }, { type: 'text', text: 'plan', marks: [{ type: 'link', attrs: { href: `localflow-note://${plan.id}` } }] }] }, { type: 'paragraph', attrs: { blockId: 'b2' }, content: [{ type: 'text', text: 'second harvest' }, { type: 'pageMention', attrs: { id: plan.id } }] }] }, content: 'see the [plan](localflow-note://x)\n\nsecond harvest' });
  assert.deepEqual(titles('flow'), ['LocalFlow plan'], 'inside a word of a title'); assert.deepEqual(titles('ZURICH'), ['LocalFlow plan']); assert.deepEqual(titles('東京'), ['LocalFlow plan']); assert.deepEqual(titles('京都'), []); assert.deepEqual(titles('dorde'), ['Đorđe notes']); assert.deepEqual(titles('"on monday"'), ['LocalFlow plan']); assert.deepEqual(titles('"monday on"'), []); assert.deepEqual(titles('" ( * AND'), []);
  assert.deepEqual(titles({ query: 'zurich', filters: { title: true } }), []); assert.deepEqual(titles({ query: 'plan', filters: { in: plan.id } }), ['Đorđe notes']); assert.deepEqual(titles({ query: '', sort: 'created_old' }), ['LocalFlow plan', 'Đorđe notes']); assert.deepEqual(titles({ query: 'plan', filters: { kind: ['database'] } }), []);
  const hit = store.search({ query: 'harvest' }).results[0]; assert.equal(hit.blockId, 'b2'); assert.deepEqual(hit.path, [{ id: plan.id, label: 'LocalFlow plan' }]); assert.equal(hit.snippet.slice(...hit.marks[0]), 'harvest');
  store.rename({ id: plan.id, label: 'Riverbank' });
  assert.deepEqual(titles('flow'), []); assert.deepEqual(titles('verbank'), ['Riverbank']);
  store.rename({ id: plan.id, label: 'LocalFlow plan' });
  assert.deepEqual(titles('flow'), ['LocalFlow plan']);
  // Backlinks from links, mentions and relations; they follow edits.
  const links = store.backlinks({ id: plan.id }); assert.deepEqual(links.map(link => [link.kind, link.blockId, link.text]), [['link', 'b1', 'see the plan'], ['mention', 'b2', 'second harvest']]);
  const people = store.create({ kind: 'database', label: 'People' }), tasks = store.create({ kind: 'database', label: 'Tasks' }); let db = store.databaseRead(people.id); store.databaseAddRow({ id: people.id, label: 'Mira' }); const mira = store.databaseRead(people.id).rows[0].pageId;
  db = store.databaseRead(tasks.id); store.databasePatch({ id: tasks.id, revision: db.revision, properties: [...db.properties, { id: 'who', name: 'Contact', type: 'relation', target: people.id }, { id: 'state', name: 'Status', type: 'status', options: [{ name: 'Open', group: 'todo' }, { name: 'Shipped', group: 'complete' }] }, { id: 'due', name: 'Due', type: 'date' }, { id: 'owner', name: 'Owner', type: 'person' }] });
  const soon = new Date(Date.now() + 3_600_000), pad = value => String(value).padStart(2, '0'), local = `${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}T${pad(soon.getHours())}:${pad(soon.getMinutes())}`;
  store.databaseAddRow({ id: tasks.id, label: 'Call', values: { who: [mira], state: 'Open', due: { start: local, reminder: { minutesBefore: 60 } }, owner: [{ name: 'Mira' }] } }); store.databaseAddRow({ id: tasks.id, label: 'Old', values: { state: 'Shipped' } }); store.databaseAddRow({ id: tasks.id, label: 'Free', values: { state: 'Open' } });
  assert.deepEqual(store.backlinks({ id: mira }).map(link => [link.title, link.kind, link.text]), [['Call', 'relation', 'Contact']]); assert(titles('mira').includes('Call'), 'row values are found');
  { const base = store.databaseRead(tasks.id), row = base.rows.find(entry => entry.values.state === 'Shipped'); store.databasePatch({ id: tasks.id, revision: base.revision, properties: [...base.properties, { id: 'memo', name: 'Memo', type: 'text' }] }); store.databasePatch({ id: tasks.id, revision: store.databaseRead(tasks.id).revision, rows: [{ id: row.id, values: { memo: { rich: [{ text: 'Ask ' }, { text: 'Mira', href: `localflow-note://${mira}`, mention: { page: mira } }] } } }] }); assert(store.backlinks({ id: mira }).some(link => link.title === 'Old' && link.kind === 'mention' && link.text === 'Memo'), 'a page mentioned in a cell'); }
  // Tasks: mine and unassigned ones; the calendar shows the chosen date property.
  assert.deepEqual(store.homeTasks({}).tasks.map(task => task.title), ['Free']); store.workspaceSave({ settings: { user: { name: 'Mira' } } }); assert.deepEqual(store.homeTasks({}).tasks.map(task => task.title), ['Call', 'Free']); assert.equal(store.homeTasks({}).tasks[0].complete, 'Shipped');
  store.workspaceSave({ calendar: { sources: [{ id: tasks.id, property: 'due', color: 'green' }] } }); const day = local.slice(0, 10), entries = store.calendarRead({ from: day, to: day }); assert.deepEqual(entries.map(entry => [entry.kind, entry.title]), [['page', 'Call'], ['reminder', 'Due']]); assert.equal(store.calendarSources().length, 1); assert.equal(store.calendarRead({ from: '2001-01-01', to: '2001-01-31' }).length, 0);
  // Reminders reach the inbox once, repeat, snooze and wake.
  const now = Date.now(); let tick = store.reminderTick({ now: now + 60_000 }); assert.deepEqual(tick.items.map(item => item.title), ['Call']); assert.equal(store.reminderTick({ now: now + 61_000 }).items.length, 0);
  const { id } = store.reminderSave({ pageId: plan.id, at: now - 5, text: 'Look again', repeat: { every: 1, unit: 'week' } }); tick = store.reminderTick({ now }); assert.equal(tick.items[0].text, 'Look again'); assert.equal(store.reminderList({ pageId: plan.id })[0].at, new Date(new Date(now - 5).setDate(new Date(now - 5).getDate() + 7)).getTime()); store.reminderRemove({ id }); assert.equal(store.reminderList({ pageId: plan.id }).length, 0);
  let inbox = store.inboxList({}); assert.equal(inbox.unread, 2); store.inboxRead({ ids: [inbox.items[0].id] }); assert.equal(store.inboxList({ filter: 'unread' }).items.length, 1); store.inboxSnooze({ ids: [inbox.items[0].id], until: now + 100_000 }); assert.equal(store.inboxList({}).items.length, 1); assert.equal(store.inboxList({ filter: 'snoozed' }).items.length, 1); assert.equal(store.reminderTick({ now: now + 100_001 }).items.length, 1); assert.equal(store.inboxList({}).unread, 2); store.inboxArchive({ all: true }); assert.equal(store.inboxList({}).items.length, 0); assert.equal(store.inboxList({ filter: 'archived' }).items.length, 2);
  // Favorites, recents and sections survive a restart and forget deleted pages.
  store.workspaceSave({ favorites: [plan.id, other.id], sections: [{ id: 'private', kind: 'private' }, { id: 'work', kind: 'group', name: 'Work', iconText: '🛠', ids: [people.id], sort: 'title' }] }); store.pageVisit({ id: other.id }); store.pageVisit({ id: plan.id }); store.close(); store = createNotesStore(directory); assert.deepEqual(store.workspaceRead().favorites, [plan.id, other.id]); assert.deepEqual(store.workspaceRead().recents.map(entry => entry.id), [plan.id, other.id]); assert.equal(store.workspaceRead().sections[1].name, 'Work'); assert.throws(() => store.workspaceSave({ sections: [{ id: 'x', kind: 'odd' }] })); assert.throws(() => store.workspaceSave({ nonsense: 1 }));
  // Many pages at once, with undo to the exact place.
  const order = () => store.list().items.map(item => item.label), before = order(); const moved = store.pagesMove({ ids: [people.id, plan.id], parentId: undefined }); assert.deepEqual(order(), ['Tasks', 'People', 'LocalFlow plan']); store.pagesPlace({ places: moved.undo }); assert.deepEqual(order(), before);
  const removed = store.pagesRemove({ ids: [plan.id, other.id, people.id] }); assert.deepEqual(removed.ids, [plan.id, people.id], 'a sub-page goes with its page'); assert.deepEqual(titles('harvest'), []); assert.equal(store.workspaceRead().favorites.length, 0); assert.equal(store.trashList({ query: 'local' })[0].count, 1); assert.match(store.trashPreview({ id: plan.id }).content, /Zürich/); store.pagesRestore({ ids: removed.ids }); assert.deepEqual(order(), before); assert.deepEqual(titles('harvest'), ['Đorđe notes']);
  store.pagesLook({ ids: [plan.id, tasks.id], presentation: { iconText: '🌍' } }); assert.equal(store.search({ query: 'tasks' }).results[0].iconText, '🌍'); store.pageArchive({ id: plan.id, archived: true }); assert.deepEqual(titles('harvest'), []); assert.deepEqual(titles({ query: 'harvest', filters: { archived: true } }), ['Đorđe notes']); store.pageArchive({ id: plan.id, archived: false }); assert.deepEqual(titles('harvest'), ['Đorđe notes']);
  const extra = store.create({ label: 'Extra', content: 'Added words' }); store.create({ label: 'Child of extra', parentId: extra.id }); const target = store.create({ label: 'Target', content: 'Start' }); store.pagesMerge({ id: target.id, from: extra.id }); assert.match(store.read(target.id).content, /Start\n\n## Extra\n\nAdded words/); assert.equal(store.list().items.find(item => item.id === target.id).children[0].label, 'Child of extra');
  assert.equal(store.pageInfo({ id: target.id }).subpages, 1); assert.equal(store.pageInfo({ id: target.id }).versions, 1);
  // Deleting for good, by hand and after the chosen time.
  assert.equal(store.trashExpire({ now: now + 1e12 }).deleted, 0, 'off until chosen'); store.pagesRemove({ ids: [target.id] }); store.workspaceSave({ settings: { trashDays: 30 } }); assert.equal(store.trashExpire({ now }).deleted, 0); assert.equal(store.trashExpire({ now: now + 31 * 86_400_000 }).deleted, 3); assert.equal(store.trashList({}).length, 0); assert.throws(() => store.trashPreview({ id: target.id }));
  store.close();

  mock.timers.reset();
  // 20 000 pages.
  const large = join(directory, 'large'); store = createNotesStore(large); const words = 'river mountain planning budget travel winter summer engine garden letter market window forest signal bridge copper silver planet music story'.split(' ');
  const pick = seed => words[(seed * 7919 + (seed >> 3)) % words.length], pages = Array.from({ length: 20_000 }, (_, at) => ({ id: `page-${at}`, kind: 'note', label: `${pick(at)} ${pick(at * 3 + 1)} ${at}`, children: [], content: Array.from({ length: 60 }, (_, word) => pick(at * 31 + word * 17)).join(' ') + (at === 12_345 ? ' 特別な文章 needle' : '') })), folders = Array.from({ length: 100 }, (_, at) => ({ id: `folder-${at}`, kind: 'folder', label: `Folder ${at}`, children: pages.slice(at * 200, at * 200 + 200) }));
  store.importBundle({ sourceId: 'large', items: folders }); let start = performance.now(), turns = 0; while (store.searchIndex({ budget: 200 }).left) turns++; console.log(`index 20 000 pages: ${Math.round(performance.now() - start)} ms in ${turns + 1} steps`);
  store.search({ query: 'warm' }); const slow = {}; for (const query of [{ query: 'needle' }, { query: '特別' }, { query: 'river' }, { query: 'river mount' }, { query: 'pl' }, { query: '"planning budget"' }, { query: 'm', limit: 20 }, { query: '' }, { query: 'river', sort: 'edited' }, { query: 'garden', filters: { in: 'folder-7' } }]) { const times = Array.from({ length: 5 }, () => { const from = performance.now(); store.search(query); return performance.now() - from; }).sort((a, b) => a - b); slow[JSON.stringify(query)] = Math.round(times[2]); }
  console.log('median ms', slow); assert.deepEqual(store.search({ query: 'needle' }).results.map(result => result.id), ['page-12345']); assert(Math.max(...Object.values(slow)) < 400, 'search stays quick with 20 000 pages');
  console.log('NOTES_WORKSPACE_OK: search, backlinks, tasks, calendar, reminders, inbox, sections, bulk work with undo, archive, merge, Trash');
} finally {
  mock.timers.reset();
  store?.close();
  rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
