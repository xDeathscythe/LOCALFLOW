import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHost, until } from './host.mjs';

const { display, uniquePage } = await import('@/system/display');
const { classifyShare, saveShare } = await import('@/core/shared');
const note = (id, label) => ({ id, label, kind: 'note', children: [], content: 'never shared' });
const items = [note('a', 'North'), note('b', 'North'), note('c', 'South'), note('d', 'Fourth')];
assert.equal(uniquePage(items, 'north', true), undefined);
assert.equal(uniquePage(items, ' south ', true).id, 'c');
const snapshot = (nodes, options = {}, paired = true) => display(nodes, ['b', 'a'], items, options, paired);
const before = snapshot(items, { widgetPage: 'c' });
assert.equal(JSON.stringify(before).includes('never shared'), false);
assert.equal(JSON.parse(before.snapshot).showLocked, false);
assert.equal(JSON.parse(before.snapshot).groups.page[0].id, 'c');
assert.equal(JSON.parse(before.snapshot).groups.recent.length, 3);
assert.deepEqual(snapshot(items, { systemSearch: false }).pages, []);
assert.deepEqual(snapshot(items, {}, false), snapshot([]));
const after = snapshot(items.slice(1));
assert.equal(after.pages.some(page => page.id === 'a'), false);
assert.deepEqual(JSON.parse(after.snapshot).groups.favorites.map(row => row.id), ['b']);
assert.throws(() => classifyShare([{ shareType: 'file', value: 'https://example.invalid' }]));
let discarded = 0;
await assert.rejects(saveShare({
  uploadAsset: async file => ({ ...file, url: 'localflow-asset://pending/test', discard: () => discarded++ }),
  createPage: async () => { throw new Error('Storage full'); },
}, { words: '', files: [{ name: 'fixture.pdf', mime: 'application/pdf', uri: 'file:///fixture.pdf' }] }), /Storage full/);
assert.equal(discarded, 1);
const host = await createHost();
try {
  const { notes } = host, db = await notes.create({ kind: 'database', label: 'Trips' });
  const rich = await notes.create({ label: 'One', content: 'Original', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Original' }] }] } });
  const phone = host.phone();
  await phone.start(); await phone.pair(await host.code()); await phone.settled();
  phone.cut(); await until(() => phone.store.link.get().phase === 'offline', 'disconnected');
  const file = join(host.directory, 'map.pdf'), image = join(host.directory, 'picture.png');
  writeFileSync(file, 'pdf fixture'); writeFileSync(image, 'picture fixture');
  const share = classifyShare([
    { shareType: 'text', value: 'Plan' }, { shareType: 'url', value: 'https://example.invalid/trip' },
    { shareType: 'image', value: pathToFileURL(image).href, mimeType: 'image/png' },
    { shareType: 'file', value: 'content://fixture/map', contentUri: pathToFileURL(file).href, originalName: 'map.pdf', contentMimeType: 'application/pdf' },
  ]);
  const ids = [];
  for (const target of [undefined, db, rich]) ids.push(await saveShare(phone, share, target));
  assert.equal(phone.tree().byId.get(ids[1]).parentId, db.id);
  unlinkSync(file); unlinkSync(image);
  const url = phone.page(ids[0]).content.match(/localflow-asset:[^)]+/)[0];
  assert.equal(readFileSync(new URL(await phone.assetFile(ids[0], url)), 'utf8'), 'picture fixture');
  await phone.quit();
  const again = host.phone(phone.name);
  await again.start(); await again.settled();
  for (const id of ids) {
    const page = await notes.read(again.store.resolve(id));
    assert.match(page.content, /https:\/\/example.invalid\/trip/);
    assert.doesNotMatch(page.content, /pending|file:|content:/);
    assert.match(page.content, /map.pdf/);
    assert.match(page.content, /picture.png/);
    if (id === rich.id) assert.deepEqual(page.document.content.map(node => node.type), ['paragraph', 'paragraph', 'paragraph', 'image', 'attachment']);
  }
  assert.equal(again.tree().byId.get(again.store.resolve(ids[1])).parentId, db.id);
} finally { await host.close(); }
