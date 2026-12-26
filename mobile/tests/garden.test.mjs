import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHost, until } from './host.mjs';

const host = await createHost(), phone = host.phone('garden'), { gardens, notes } = host;
let steps = 0; const step = name => { steps++; process.stdout.write(`  ${name}\n`); };
const thought = (id, text, x = 0, y = 0) => ({ id, text, x, y, kind: 'thought', by: 'me', createdAt: 1 });
const online = () => until(() => phone.store.link.get().phase === 'online', 'online'), there = id => gardens.call('open', { id });
try {
  await phone.start(); const heard = []; phone.onGarden(change => heard.push(change));

  step('a garden made with no computer');
  const made = await phone.garden('create', {}); await phone.garden('edit', { id: made.id, origin: 'phone', ops: [{ type: 'put', thought: thought('one-0001', 'First thought') }] });
  for (let x = 0; x < 30; x++) await phone.garden('edit', { id: made.id, origin: 'phone', ops: [{ type: 'move', moves: [{ id: 'one-0001', x, y: 5 }] }] });
  assert.equal((await phone.garden('open', { id: made.id })).title, 'First thought'); assert.deepEqual((await phone.garden('list')).gardens.map(({ count, shape }) => [count, shape[0][0]]), [[1, 29]]);
  await assert.rejects(phone.garden('gather', { id: made.id }), /needs your computer/); assert.equal(heard.at(-1).origin, 'phone');

  step('sent once, with one request for many small edits');
  const old = await gardens.call('create', { title: 'Made there' }); await gardens.call('edit', { id: old.id, ops: [{ type: 'put', thought: thought('old-0001', 'Older') }] });
  await phone.pair(await host.code()); await phone.settled(); await until(async () => (await phone.garden('list')).gardens.length === 2, 'both gardens');
  const real = await there(made.id); assert.deepEqual(real.thoughts.map(({ x, y, text }) => [x, y, text]), [[29, 5, 'First thought']]); assert.ok(real.revision <= 3, `revision ${real.revision}`);
  assert.deepEqual(await phone.garden('open', { id: made.id }), real); assert.equal((await gardens.call('list')).gardens.length, 2);

  step('edits from both sides meet');
  heard.length = 0; await gardens.call('edit', { id: made.id, origin: 'desk', ops: [{ type: 'put', thought: thought('two-0001', 'From the computer', 300) }] });
  await until(() => heard.some(({ garden }) => garden?.thoughts.length === 2), 'news'); phone.cut(); await until(() => phone.store.link.get().phase === 'offline', 'offline');
  await phone.garden('edit', { id: made.id, origin: 'phone', ops: [{ type: 'put', thought: thought('three-01', 'From the phone', 600) }, { type: 'move', moves: [{ id: 'one-0001', x: 100, y: 100 }] }, { type: 'remove', ids: ['two-0001'] }] });
  await gardens.call('edit', { id: made.id, ops: [{ type: 'move', moves: [{ id: 'one-0001', x: -5, y: -5 }] }, { type: 'put', thought: thought('four-001', 'Also there', 900) }] });
  assert.equal((await phone.garden('open', { id: made.id })).thoughts.length, 2);
  phone.plug(); await online(); await phone.settled();
  const met = await until(async () => { const garden = await phone.garden('open', { id: made.id }); return garden.thoughts.some(({ id }) => id === 'four-001') && garden; }, 'merged');
  assert.deepEqual(met.thoughts.map(({ id, x }) => [id, x]).sort(), [['four-001', 900], ['one-0001', 100], ['three-01', 600]]); assert.deepEqual(met, await there(made.id));

  step('one refused thought does not take the others with it, and a repeated create makes one garden');
  phone.cut(); const second = await phone.garden('create', { title: 'Second' });
  await phone.garden('edit', { id: second.id, ops: [{ type: 'put', thought: thought('good-001', 'Good') }, { type: 'put', thought: thought('faraway1', 'Outside the sand', 999_999) }] });
  await assert.rejects(phone.garden('edit', { id: second.id, ops: [{ type: 'put', thought: thought('empty-01', ' ') }] }), /needs some words/); await assert.rejects(phone.garden('edit', { id: second.id, ops: [{ type: 'put', thought: thought('long-001', 'x'.repeat(4001)) }] }), /4,000/);
  let lose = 3; phone.net.lose = url => url.endsWith('/call') && lose-- > 0; phone.plug(); await until(() => lose <= 0, 'lost'); await phone.settled();
  assert.deepEqual((await there(second.id)).thoughts.map(({ id }) => id), ['good-001']); assert.equal((await gardens.call('list')).gardens.length, 3);

  step('removing and bringing back');
  await phone.garden('remove', { id: second.id }); assert.equal((await phone.garden('list')).gardens.length, 2); await phone.settled(); assert.equal((await gardens.call('list')).gardens.length, 2);
  await phone.garden('restore', { id: second.id }); await phone.settled(); await until(async () => (await phone.garden('list')).gardens.length === 3, 'restored');
  await gardens.call('remove', { id: old.id }); await until(async () => (await phone.garden('list')).gardens.length === 2, 'removed there');

  step('databases, also offline');
  const base = await notes.create({ kind: 'database', label: 'Books' }), title = (await notes.databaseRead(base.id)).properties[0].id;
  await notes.databasePatch({ id: base.id, revision: (await notes.databaseRead(base.id)).revision, properties: [...(await notes.databaseRead(base.id)).properties, { id: 'pages', name: 'Pages', type: 'number' }] });
  for (let i = 0; i < 130; i++) await notes.databaseAddRow({ id: base.id, label: `Book ${i}`, values: { pages: i } });
  await phone.settled(); await until(() => phone.tree().byId.get(base.id)?.children.length === 130, 'rows as pages'); await phone.settled();
  const table = phone.store.database(base.id, {}), leave = table.subscribe(() => {}); await until(() => table.get().rows.length === 100 && !table.get().loading, 'rows'); assert.equal(table.get().total, 130);
  table.get().more(); await until(() => table.get().rows.length === 130, 'more rows');
  const row = table.get().rows[0].id, changing = phone.patchRow(base.id, row, { pages: 999 }); assert.equal(table.get().rows[0].values.pages, 999); await changing;
  assert.equal((await notes.databaseRow({ id: base.id, rowId: row })).database.rows[0].values.pages, 999);
  const added = await phone.addRow(base.id, 'New book', { pages: 7 }); await until(() => phone.tree().byId.get(added)?.parentId === base.id, 'new row page');
  await phone.patchRow(base.id, added, { [title]: 'Renamed book' }); await until(() => phone.tree().byId.get(added).label === 'Renamed book', 'renamed through its row'); await phone.settled(); leave();
  phone.cut(); await until(() => phone.store.link.get().phase === 'offline', 'offline'); const offline = phone.store.database(base.id, {}); assert.ok(offline.get().rows.length >= 100);
  await assert.rejects(phone.patchRow(base.id, row, { pages: 1 }), /Connect to your computer/); phone.plug(); await online();

  step('pictures and files');
  const file = join(host.directory, 'photo one.png'); writeFileSync(file, Buffer.alloc(2_500_000, 7));
  const asset = await phone.uploadAsset({ uri: pathToFileURL(file).href, name: 'photo one.png', mime: 'image/png' }); assert.match(asset.url, /^localflow-asset:/); assert.equal(asset.size, 2_500_000);
  const page = await phone.createPage({ label: 'With a picture', content: `![](${asset.url})` }); await phone.settled();
  const { files } = phone.platform, local = await phone.assetFile(page, asset.url); assert.equal(files.size(local), 2_500_000); files.remove(local);
  const [one, two] = await Promise.all([phone.assetFile(page, asset.url), phone.assetFile(page, asset.url)]); assert.equal(one, two); assert.equal(files.size(one), 2_500_000); assert.match(one, /\.png$/);
  assert.equal(await phone.assetFile(page, 'https://example.com/a.png'), 'https://example.com/a.png');
  console.log(`gardens, databases and files: ${steps} scenarios`);
} finally { await host.close(); }
process.exit(0);
