// Store side of the last database abilities: the archive apart from the trash, comment numbers per row and property,
// reactions on rows, custom views, mentions inside text values and the "Pages I own" filter of a wiki.
import assert from 'node:assert/strict';
import { openStore } from './database-fixture.mjs';

const { store, meta, rev, make, add, row, set, close } = openStore();
try {
  // ---- archive: rows leave every view, keep their pages, come back; the trash is something else
  const id = make('Pages', [{ id: 'owner', name: 'Owner', type: 'person' }, { id: 'parent', name: 'Parent', type: 'relation' }, { id: 'children', name: 'Children', type: 'relation' }]);
  const [one, two, three] = ['One', 'Two', 'Three'].map(label => add(id, label)), page = rowId => row(id, rowId).pageId, shown = (request = {}) => store.databasePage({ id, ...request }).rows.map(entry => entry.values.title);
  assert.deepEqual(shown(), ['One', 'Two', 'Three']);
  assert.deepEqual(store.databaseArchive({ id, rowIds: [two] }), { changed: 1 }); assert.deepEqual(shown(), ['One', 'Three'], 'an archived row leaves the view'); assert.deepEqual(shown({ archived: true }), ['Two'], 'the archive is a view of its own');
  assert.equal(store.databasePage({ id }).total, 2); assert(store.read(page(two)), 'its page stays'); assert.equal(store.databaseArchived({ id }).length, 0, 'it is not in the trash');
  const listed = store.databaseArchiveList({ id }); assert.deepEqual(listed.map(entry => [entry.id, entry.label]), [[two, 'Two']]); assert(Date.parse(listed[0].archivedAt));
  assert.equal(store.databaseArchive({ id, rowIds: [two] }).changed, 0, 'archiving twice changes nothing');
  store.databaseArchive({ id, rowIds: [two], archived: false }); assert.deepEqual(shown(), ['One', 'Two', 'Three'], 'restored'); assert.deepEqual(store.databaseArchiveList({ id }), []);
  // The archive of the workspace (page menu) does the same for a row page.
  store.pageArchive({ id: page(three), archived: true }); assert.deepEqual(shown(), ['One', 'Two']); store.pageArchive({ id: page(three), archived: false });
  // Sub-items go with their parent.
  store.databaseSubitems({ id, revision: rev(id), enabled: true }); const { parent } = meta(id).subitems; set(id, three, { [parent]: [one] });
  store.databaseArchive({ id, rowIds: [one] }); assert.deepEqual(shown({ view: { subitems: { display: 'flat' } } }), ['Two'], 'a sub-item is archived with its parent');
  store.databaseArchive({ id, rowIds: [one], archived: false }); assert.equal(shown({ view: { subitems: { display: 'flat' } } }).length, 3);
  assert.throws(() => store.databaseArchive({ id, rowIds: ['nope'] }), /not found/);
  // Filters by "me" work in a wiki view of the pages someone owns.
  set(id, one, { owner: [{ id: 'me', name: 'Me' }] }); assert.deepEqual(shown({ view: { filter: { operator: 'and', filters: [{ property: 'owner', operator: 'contains', value: { me: true } }] } } }), ['One']);

  // ---- comment numbers per row and per property value
  const save = (pageId, kind, property, resolved = false) => store.commentsSave({ pageId, thread: { id: `t${Math.random().toString(36).slice(2)}`, kind, ...(property ? { property } : {}), resolved, comments: [{ id: 'c1', text: 'Looks fine' }] } });
  save(page(one), 'page'); save(page(one), 'property', 'owner'); save(page(one), 'property', 'owner'); save(page(one), 'property', 'owner', true); save(page(two), 'block');
  const counts = store.rowComments({ pageIds: [page(one), page(two), page(three)] });
  assert.deepEqual(counts[page(one)], { all: 3, page: 1, properties: { owner: 2 } }, 'resolved threads do not count'); assert.deepEqual(counts[page(two)], { all: 1, page: 0, properties: {} }); assert.equal(counts[page(three)], undefined);

  // ---- reactions on a row itself
  assert.deepEqual(store.rowReact({ pageId: page(one), emoji: '👍', by: 'Ana' }), { '👍': ['Ana'] }); store.rowReact({ pageId: page(one), emoji: '👍', by: 'Ben' }); store.rowReact({ pageId: page(one), emoji: '🎉', by: 'Ana' });
  assert.deepEqual(store.rowReactions({ pageIds: [page(one)] })[page(one)], { '👍': ['Ana', 'Ben'], '🎉': ['Ana'] }); assert.deepEqual(store.rowReact({ pageId: page(one), emoji: '🎉', by: 'Ana' }), { '👍': ['Ana', 'Ben'] }, 'a second click takes it back');
  assert.throws(() => store.rowReact({ pageId: 'missing', emoji: '👍' }), /not found/); assert.throws(() => store.rowReact({ pageId: page(one), emoji: 'x'.repeat(40) }), /Invalid reaction/);

  // ---- custom and map views
  const views = meta(id).views; store.databasePatch({ id, revision: rev(id), views: [...views, { id: 'custom', name: 'Own', type: 'custom', custom: { code: '<p>Hi</p>', height: 400, edits: false } }, { id: 'map', name: 'Map', type: 'map', map: { height: 600 } }] });
  assert.equal(store.databasePage({ id, viewId: 'custom' }).rows.length, 3, 'a custom view gets every row, also sub-items'); assert.equal(store.databasePage({ id, viewId: 'map' }).rows.length, 3, 'a map shows sub-items too');
  assert.throws(() => store.databasePatch({ id, revision: rev(id), views: [...views, { id: 'bad', name: 'Bad', type: 'custom', custom: { code: 5 } }] }), /Invalid custom view/);
  assert.throws(() => store.databasePatch({ id, revision: rev(id), views: [...views, { id: 'bad', name: 'Bad', type: 'custom', custom: { code: 'x'.repeat(200_001) } }] }), /Invalid custom view/);

  // ---- mentions inside text: stored as they are, read as text everywhere else
  const notes = make('Notes', [{ id: 'text', name: 'Text', type: 'text' }]), mention = { rich: [{ text: 'See ' }, { text: 'One', href: `localflow-note://${page(one)}`, mention: { page: page(one) } }, { text: ' on ' }, { text: '@December 25, 2026', mention: { date: '2026-12-25' } }, { text: ' with ' }, { text: '@Ana', mention: { person: 'Ana' } }] };
  const note = add(notes, 'With mentions', { text: mention }); assert.deepEqual(row(notes, note).values.text, mention);
  assert.deepEqual(store.databasePage({ id: notes, search: 'december 25' }).rows.map(entry => entry.id), [note], 'search finds the text of a mention');
  assert.match(store.databaseExport({ id: notes }), /See One on @December 25, 2026 with @Ana/);
  // ---- limits: at most 500 properties
  const wide = make('Wide'); assert.throws(() => store.databasePatch({ id: wide, revision: rev(wide), properties: [...meta(wide).properties, ...Array.from({ length: 500 }, (_, index) => ({ id: `p${index}`, name: `P${index}`, type: 'text' }))] }), /at most 500 properties/);
  store.databasePatch({ id: wide, revision: rev(wide), properties: [...meta(wide).properties, ...Array.from({ length: 499 }, (_, index) => ({ id: `p${index}`, name: `P${index}`, type: 'text' }))] }); assert.equal(meta(wide).properties.length, 500);
  console.log('DATABASE_PARITY_OK: archive, comment numbers, reactions, custom and map views, mentions');
} finally { close(); }
