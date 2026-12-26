import assert from 'node:assert/strict';
import { createHost, until } from './host.mjs';

const host = await createHost(), { notes } = host;
try {
  const { id } = await notes.create({ kind: 'database', label: 'Climbing' });
  const metadata = async () => (await notes.databasePage({ id, metadataOnly: true })).database;
  const original = await metadata(), title = original.properties[0].id;
  const tags = { id: 'route', type: 'select', name: 'Route', options: [{ name: 'Red' }, { name: 'Blue' }] };
  // The phone caches the unfiltered second tab. A newly added tab must not inherit
  // the first tab's filter when it borrows those rows offline.
  const blue = { id: 'blue', name: 'Blue only', type: 'list', filter: { property: 'route', operator: 'is', value: 'Blue' } };
  await notes.databasePatch({ id, revision: original.revision, properties: [...original.properties, tags], views: [blue, ...original.views] });
  const first = (await notes.databaseAddRow({ id, label: 'East', values: { route: 'Red' } })).rows[0];
  const second = (await notes.databaseAddRow({ id, label: 'West', values: { route: 'Blue' } })).rows[0];
  const { template, pageId } = await notes.call('databaseTemplateCreate', { id, name: 'Climb' });
  await notes.save({ ...await notes.read(pageId), content: 'Remember the ropes' });
  let phone = host.phone('layout');
  await phone.start(); await phone.pair(await host.code()); await phone.settled();
  const open = async (key = id, options = {}) => {
    const cell = phone.store.database(key, options);
    cell.subscribe(() => {});
    await until(() => !cell.get().loading, 'database');
    assert.equal(cell.get().error, undefined);
    return cell;
  };
  let table = await open(id, { viewId: original.views[0].id });
  const edit = patch => phone.editLayout({ id, revision: table.get().database.revision, ...patch });
  const view = { id: 'wall', name: 'Wall', type: 'board', group: { property: 'route' },
    sorts: [{ property: title, direction: 'desc' }], order: ['route', title], visible: [title, 'route'],
    filter: { operator: 'and', filters: [{ operator: 'or', filters: [{ property: 'route', operator: 'is', value: 'Red' }] }] } };
  phone.cut(); await until(() => phone.store.link.get().phase === 'offline', 'offline');
  await edit({ views: [...original.views, view] });
  await edit({ renameOption: { property: 'route', from: 'Red', to: 'Orange' } });
  await edit({ reorder: { id: first.id, afterId: second.id } });
  await edit({ templateId: template.id ?? template });
  const board = await open(id, { viewId: 'wall' });
  assert.equal(board.get().rows[0].values.route, 'Orange');
  assert.equal(board.get().rows.length, 1);
  assert.equal(table.get().rows[0].id, second.id);
  assert.equal(table.get().pending[0].edits.length, 4);
  await phone.quit();
  phone = host.phone('layout'); await phone.start(); await phone.settled();
  table = await open();
  await until(() => !table.get().loading && !table.get().pending?.length, () => JSON.stringify(table.get().pending));
  const current = await metadata();
  assert.equal(current.views.at(-1).filter.filters[0].filters[0].value, 'Orange');
  assert.deepEqual(current.views.at(-1).order, ['route', title]);
  const result = await notes.databasePage({ id });
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[0].id, second.id);
  assert.equal((await notes.read(result.rows[2].pageId)).content, 'Remember the ropes');
  const request = { id, revision: current.revision, property: 'route', type: 'number' };
  assert.equal((await phone.convertProperty({ ...request, preview: true })).lost, 2);
  assert.equal((await metadata()).revision, current.revision);
  await phone.convertProperty({ ...request, type: 'text' });
  await until(() => table.get().database.properties.find(p => p.id === 'route').type === 'text', 'conversion');
  const before = table.get().database;
  await notes.databasePatch({ id, revision: before.revision, views: [{ ...view, name: 'Desktop' }] });
  await phone.editLayout({ id, revision: before.revision, views: [{ ...view, name: 'Phone' }] });
  await until(() => table.get().pending?.[0].error, 'conflict');
  assert.equal(table.get().pending[0].edits[0].views[0].name, 'Phone');
  assert.equal((await metadata()).views[0].name, 'Desktop');
  phone.resolveLayout(id, true);
  await until(() => table.get().database.views[0].name === 'Desktop', 'discard');
  const holder = await notes.create({ kind: 'database', label: 'Linked' });
  const linked = (await notes.databasePage({ id: holder.id, metadataOnly: true })).database;
  await notes.databasePatch({ id: holder.id, revision: linked.revision, views: [{ ...view, sourceId: id }] });
  const state = (await open(holder.id)).get(), owner = state.database.container;
  await phone.editLayout({ id: owner.id, revision: owner.revision, views: [{ ...state.database.views[0], name: 'Linked edit' }] });
  assert.equal((await notes.databasePage({ id: holder.id })).container.views[0].name, 'Linked edit');
  assert.equal((await metadata()).views[0].name, 'Desktop');
  console.log('Database layouts, cached view, revisions, restart, option rename, manual order, template, conversion, conflict and linked owner.');
} finally { await host.close(); }

// A reply lost after a write must never let a retry create a second row.
// An old computer can reject optional operations without consuming the draft.
const { layoutQueue } = await import('@/core/layouts');
const { LinkError } = await import('@/core/link/errors');
const kv = new Map([['hostId', 'studio']]), values = { get: (key, fallback) => kv.get(key) ?? fallback, set: (key, value) => kv.set(key, value) };
let count = 0, accepted = 0, old = true;
const link = {
  pairing: () => ({ hostId: 'studio' }), state: { get: () => ({ phase: 'online' }) },
  async call(op, edit) {
    assert.equal(op, 'database.templateRow');
    if (old) throw new LinkError('unknown', 'Update LocalFlow.');
    if (edit.revision !== String(accepted)) throw new LinkError('failed', 'Revision changed');
    accepted++; throw new LinkError('offline', 'Lost reply');
  },
};
const queue = layoutQueue({ values, link, newId: () => String(++count) + '-local' }, () => {});
const preview = () => queue.project({ database: { id: 'wall', revision: '0', views: [], properties: [] }, rows: [] }, 'wall').pending;
await queue.editLayout({ id: 'wall', revision: '0', templateId: 'sample' });
assert.equal(preview()[0].error, 'Update LocalFlow.');
old = false;
queue.resolveLayout('wall', false);
await until(() => accepted === 1, 'template received');
await new Promise(done => setImmediate(done));
queue.resume();
await until(() => preview()[0].error === 'Revision changed', 'lost receipt refused');
assert.equal(accepted, 1);
assert.equal(preview()[0].edits[0].templateId, 'sample');
values.set('hostId', 'unrelated');
assert.equal(preview().length, 0);
