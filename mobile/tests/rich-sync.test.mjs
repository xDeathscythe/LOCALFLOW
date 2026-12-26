import assert from 'node:assert/strict';
import { createHost, until } from './host.mjs';
import { everything } from './editor-fixture.mjs';
import './editor-setup.mjs';

const { Editor } = await import('@tiptap/core');
const { phoneSchema } = await import('@/editor/dom/schema');
const { noteSchema } = await import('~/src/components/notes/note-schema');
const { writableValues } = await import('@/core/properties');
const { propertyText } = await import('@/database/values');
const host = await createHost(), { notes } = host;
try {
  const desktop = new Editor({ element: null, extensions: noteSchema(), content: everything });
  const rich = await notes.create({ label: 'Rich', document: desktop.getJSON(), content: desktop.getMarkdown() });
  const { id } = await notes.create({ kind: 'database', label: 'Cost' });
  const metadata = async () => (await notes.databasePage({ id, metadataOnly: true })).database;
  const initial = await metadata(), title = initial.properties[0].id;
  const properties = [...initial.properties, { id: 'n', type: 'number', name: 'Price' },
    { id: 'tags', type: 'multi_select', name: 'Tags', options: [{ name: 'Green' }, { name: 'Red' }] },
    { id: 'f', type: 'formula', name: 'Double', expression: 'prop("Price") * 2' },
    { id: 'uid', type: 'unique_id', name: 'Ticket', prefix: 'T' },
    { id: 'rel', type: 'relation', name: 'Related', target: id },
    { id: 'total', type: 'rollup', name: 'Total', relation: 'rel', targetProperty: 'n', aggregation: 'sum' }];
  const views = [...initial.views, { id: 'tags-board', name: 'Tags', type: 'board', group: { property: 'tags' } },
    { id: 'chart', name: 'Chart', type: 'chart', chart: { type: 'bar', x: { property: 'tags' } } }];
  await notes.databasePatch({ id, revision: initial.revision, properties, views });
  await notes.call('databaseSubitems', { id, revision: (await metadata()).revision, enabled: true });
  const { parent } = (await metadata()).subitems;
  const add = async (label, values) => (await notes.databaseAddRow({ id, label, values })).rows[0].id;
  const one = await add('First', { n: 4, tags: ['Green', 'Red'] }), two = await add('Second', { n: 8, [parent]: [one] });
  await notes.databasePatch({ id, revision: (await metadata()).revision, rows: [{ id: one, values: { rel: [two] } }] });
  const hidden = await add('Archive only', { n: 9 });
  await notes.call('databaseArchive', { id, rowIds: [hidden] });
  const { template, pageId } = await notes.call('databaseTemplateCreate', { id, name: 'Sample' });
  await notes.save({ ...await notes.read(pageId), content: 'Template words' });
  const phone = host.phone(); await phone.start(); await phone.pair(await host.code()); await phone.settled();
  for (const key of [hidden, pageId]) assert(!phone.tree().byId.has(key));
  const page = phone.page(rich.id);
  const editor = new Editor({ element: null, extensions: phoneSchema(), content: page.document });
  const fields = types => Object.fromEntries(Object.entries(types).map(([key, type]) => [key, Object.keys(type.spec.attrs ?? {})]));
  const schema = { nodes: fields(editor.schema.nodes), marks: fields(editor.schema.marks) };
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' Edited');
  await phone.savePage({ ...page, schema, content: editor.getMarkdown(), document: editor.getJSON() }); await phone.settled();
  const read = await notes.read(rich.id), expected = JSON.parse(JSON.stringify(rich.document));
  expected.content.at(-1).content[0].text += ' Edited';
  assert.deepEqual(read.document, expected); assert.equal(read.content, rich.content + ' Edited');
  const open = async options => {
    const state = phone.store.database(id, options); state.subscribe(() => {});
    await until(() => !state.get().loading, 'database loaded');
    assert.equal(state.get().error, undefined); return state;
  };
  const table = await open({}), row = table.get().rows[0];
  const board = (await open({ viewId: 'tags-board' })).get();
  assert.deepEqual(board.groups.filter(group => group.rowIds.includes(one)).map(group => group.label).sort(), ['Green', 'Red']);
  const chart = (await open({ viewId: 'chart' })).get().chart;
  assert.deepEqual(chart, (await notes.databasePage({ id, viewId: 'chart' })).chart);
  assert(chart.points.some(point => point.value > 0));
  assert.equal(row.children, 1); assert.equal(row.values.f, 8); assert.equal(row.values.total, 8);
  assert.deepEqual(row.values.rel, ['Second']);
  assert.equal((await open({ parentRow: one })).get().rows[0].values[title], 'Second');
  assert.deepEqual((await open({ archived: true })).get().rows.map(row => row.id), [hidden]);
  assert.equal(table.get().database.templates[0].name, 'Sample');
  assert.deepEqual(writableValues(properties, { f: 123, n: 0, uid: 44, total: 78, unknown: true }), { n: 0 });
  assert.equal(propertyText(properties.find(p => p.id === 'uid'), 42), 'T-42');
  assert.equal(propertyText({ type: 'formula' }, false), 'No');
  assert.equal(propertyText({ type: 'text' }, { rich: [{ text: 'One' }, { text: ' two' }] }), 'One two');
  const created = await phone.addRow(id, undefined, { uid: 999 }, template.id);
  assert.equal((await notes.read(created)).content, 'Template words');
  await notes.databasePatch({ id, revision: (await metadata()).revision, rows: [{ id: one, values: { n: 18 } }] });
  await assert.rejects(phone.patchRow(id, one, { n: 12 }, { n: 4 }), /Both versions/);
  assert.deepEqual(table.get().conflicts[0], { label: 'First', rowId: one, mine: { n: 12 }, theirs: { n: 18 } });
  assert.equal((await notes.databaseRow({ id, rowId: one })).rows[0].values.n, 18);
  const conflict = table.get().conflicts[0];
  await phone.patchRow(id, one, conflict.mine, conflict.theirs); table.get().dismissConflict(conflict);
  assert.deepEqual(table.get().conflicts, []);
  assert.equal((await notes.databaseRow({ id, rowId: one })).rows[0].values.n, 12);
  await notes.call('databaseArchive', { id, rowIds: [hidden], archived: false });
  await until(() => table.get().rows.some(row => row.id === hidden) && phone.tree().byId.has(hidden), 'unarchived row appears');
  await notes.save({ ...await notes.read(hidden), presentation: { locked: true } });
  await until(() => phone.tree().byId.get(hidden)?.presentation?.locked, 'locked row');
  await assert.rejects(phone.patchRow(id, hidden, { n: 100 }), /Unlock/);
  await assert.rejects(phone.removeNode(hidden), /Unlock/);
  await assert.rejects(phone.moveNode(hidden), /Unlock/);
  await assert.rejects(phone.savePage({ ...phone.page(hidden), presentation: { locked: false }, content: 'Changed' }), /Unlock/);
  desktop.destroy(); editor.destroy();
  console.log('RICH_SYNC_OK');
} finally { await host.close(); }
