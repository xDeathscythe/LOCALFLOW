import assert from 'node:assert/strict';
import { createHost, sleep, until } from './host.mjs';

const host = await createHost(), { notes } = host;
const steps = []; const step = name => { steps.push(name); process.stdout.write(`  ${name}\n`); };
try {
  const folder = await notes.create({ kind: 'folder', label: 'Folder' }), pages = [];
  for (let i = 0; i < 300; i++) pages.push(await notes.create({ label: `Page ${i}`, parentId: i % 3 ? folder.id : undefined, content: `Text number ${i}, čaj i đumbir ${i}`, document: i % 2 ? { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: `Text number ${i}` }] }] } : undefined }));

  step('works with no computer, and sends everything after pairing');
  const phone = host.phone('one'); await phone.start();
  assert.equal(phone.store.link.get().phase, 'unpaired'); assert.equal(phone.tree().ready, true);
  const parent = await phone.createPage({ label: 'Offline parent', content: 'first' });
  const child = await phone.createPage({ label: 'Offline child', parentId: parent, content: 'child' });
  await phone.savePage({ id: parent, label: 'Offline parent', content: `first, then [child](localflow-note://${child})` });
  phone.setSettings({ favorites: [child] });
  assert.equal(phone.tree().byId.get(child).parentId, parent);
  assert.equal(phone.store.search('chil').get().hits[0].id, child);
  assert.equal(phone.page(parent).unsent, true);
  const openCell = phone.store.page(parent), leave = openCell.subscribe(() => {});

  step('first sync of 300 pages');
  const progress = []; phone.store.sync.subscribe(() => progress.push({ ...phone.store.sync.get() }));
  await assert.rejects(phone.pair('hello'), /not a LocalFlow code/);
  assert.deepEqual(await phone.pair(await host.code()), { computer: 'Studio' });
  await phone.settled();
  assert.equal(phone.store.link.get().via, 'home'); await until(() => phone.store.link.get().model === 'large-v3', 'status');
  assert.equal(phone.tree().byId.size, 303);
  assert.ok(progress.some(({ total, done }) => total >= 300 && done > 0 && done < total), 'progress was shown');
  assert.match(phone.page(pages[7].id).content, /number 7/);
  assert.deepEqual(phone.page(pages[7].id).document, (await notes.read(pages[7].id)).document);
  assert.equal(phone.store.search('djumbir 299').get().hits.length + phone.store.search('dumbir 299').get().hits.length, 1);
  assert.equal(phone.platform.shared.computer, 'Studio');

  step('temporary ids become real ones everywhere');
  const { items } = await notes.list(), madeParent = items.find(item => item.label === 'Offline parent'), madeChild = madeParent.children[0];
  assert.equal(phone.tree().byId.get(madeChild.id).parentId, madeParent.id); assert.ok(!phone.tree().byId.has(child));
  assert.equal(openCell.get().page.id, parent, 'an open screen keeps its id'); assert.equal(openCell.get().page.unsent, false);
  assert.equal((await notes.read(madeParent.id)).content, `first, then [child](localflow-note://${madeChild.id})`);
  assert.deepEqual(phone.store.settings.get().favorites, [madeChild.id]);
  await phone.savePage({ id: parent, label: 'Offline parent', content: 'edited under the old id' }); await phone.settled();
  assert.equal((await notes.read(madeParent.id)).content, 'edited under the old id'); assert.equal(openCell.get().page.content, 'edited under the old id');

  step('an edit on the computer arrives without fetching the tree again');
  const seen = async (id, text) => until(() => phone.page(id)?.content === text, `${text} on the phone`);
  let calls = []; const { call } = notes; const watched = notes.syncSnapshot; notes.syncSnapshot = (...args) => { calls.push('snapshot'); return watched(...args); };
  const first = await notes.read(pages[0].id); await notes.save({ ...first, content: 'from the computer' }); await seen(pages[0].id, 'from the computer');
  await phone.settled(); assert.deepEqual(calls, []);
  await notes.rename({ id: pages[1].id, label: 'Renamed there' }); await until(() => phone.tree().byId.get(pages[1].id).label === 'Renamed there', 'rename'); await phone.settled();
  assert.deepEqual(calls, []);
  await notes.move({ id: pages[2].id }); await until(() => !phone.tree().byId.get(pages[2].id).parentId, 'move'); await phone.settled();
  assert.deepEqual(calls, ['snapshot']); notes.syncSnapshot = watched;

  step('offline edits are applied at once and coalesced');
  phone.cut(); await until(() => phone.store.link.get().phase === 'offline', 'offline');
  const id = pages[3].id;
  for (let i = 0; i < 25; i++) await phone.savePage({ id, label: 'Page 3', content: `draft ${i}` });
  await phone.renameNode(pages[4].id, 'A'); await phone.renameNode(pages[4].id, 'Second name');
  await phone.moveNode(pages[5].id, id); await phone.removeNode(pages[6].id);
  assert.equal(phone.page(id).content, 'draft 24'); assert.equal(phone.tree().byId.get(pages[5].id).parentId, id); assert.ok(!phone.tree().byId.has(pages[6].id));
  assert.equal(phone.store.trash.get()[0].id, pages[6].id); assert.equal(phone.store.sync.get().unsent, 4); assert.equal(phone.store.sync.get().phase, 'waiting');
  const before = (await notes.history(id)).length;
  phone.plug(); await phone.settled();
  assert.equal((await notes.read(id)).content, 'draft 24'); assert.equal((await notes.history(id)).length, before + 1, 'many saves became one');
  assert.equal((await notes.read(pages[4].id)).label, 'Second name'); assert.equal((await notes.trash())[0].id, pages[6].id);
  await phone.restoreNode(pages[6].id); await phone.settled();
  assert.equal((await notes.read(pages[6].id)).label, 'Page 6'); assert.ok(phone.tree().byId.has(pages[6].id)); assert.equal(phone.store.trash.get().length, 0);

  step('a lost answer is repeated without doing it twice');
  let lose = 0; phone.net.lose = url => url.endsWith('/call') && lose-- > 0;
  const total = async () => { const count = list => list.reduce((sum, item) => sum + 1 + count(item.children || []), 0); return count((await notes.list()).items); }, had = await total();
  phone.cut(); await sleep(50);
  const once = await phone.createPage({ label: 'Only once', content: 'one' }); await phone.appendToPage(id, 'more words');
  lose = 2; phone.plug(); await until(() => lose <= 0, 'answers lost'); await phone.settled();
  assert.equal(await total(), had + 1); assert.equal((await notes.read(id)).content, 'draft 24\n\nmore words');

  step('a restart in the middle keeps what was not sent');
  phone.net.lose = url => url.endsWith('/call') && lose-- > 0;
  phone.cut(); await sleep(50); await phone.createPage({ label: 'Before the crash', content: 'kept' }); await phone.savePage({ id: once, label: 'Only once', content: 'two' });
  leave(); await phone.quit();
  const again = host.phone('one'); await again.start(); await again.settled();
  assert.equal(await total(), had + 2); assert.equal(again.tree().byId.size, had + 2); assert.equal((await notes.read(again.store.resolve(once))).content, 'two');
  assert.equal(again.page(once).content, 'two');

  step('conflicts keep both versions');
  const clash = async (page, mine, theirs) => {
    again.cut(); await until(() => again.store.link.get().phase === 'offline', 'offline');
    await again.savePage({ id: page, label: again.page(page).label, content: mine });
    await notes.save({ ...await notes.read(page), content: theirs });
    again.plug(); await until(() => again.page(page).conflict?.content === theirs, 'conflict');
    assert.equal(again.page(page).content, mine); assert.equal((await notes.read(page)).content, theirs); assert.equal(again.store.sync.get().conflicts, 1);
  };
  await clash(pages[10].id, 'mine', 'theirs'); await again.savePage({ id: pages[10].id, label: 'Page 10', content: 'mine, longer' });
  await again.resolveConflict(pages[10].id, 'mine'); await again.settled();
  assert.equal((await notes.read(pages[10].id)).content, 'mine, longer'); assert.equal(again.page(pages[10].id).conflict, undefined);
  await clash(pages[11].id, 'mine', 'theirs'); await again.resolveConflict(pages[11].id, 'theirs'); await again.settled();
  assert.equal(again.page(pages[11].id).content, 'theirs'); assert.equal((await notes.read(pages[11].id)).content, 'theirs');
  await clash(pages[12].id, 'mine', 'theirs'); await again.resolveConflict(pages[12].id, 'both'); await again.settled();
  assert.equal((await notes.read(pages[12].id)).content, 'theirs');
  const copy = [...again.tree().byId.values()].find(node => node.label === 'Page 12 (copy)'); assert.equal((await notes.read(copy.id)).content, 'mine'); assert.equal(again.store.sync.get().conflicts, 0);

  step('a new name there and new words here are not a conflict');
  again.cut(); await again.savePage({ id: pages[13].id, label: 'Page 13', content: 'words from the phone' }); await notes.rename({ id: pages[13].id, label: 'Name from there' });
  again.plug(); await again.settled();
  const joined = await notes.read(pages[13].id); assert.deepEqual([joined.label, joined.content], ['Name from there', 'words from the phone']);

  step('a page removed there keeps its unsent words as a new page');
  again.cut(); await again.savePage({ id: pages[14].id, label: 'Page 14', content: 'do not lose this' }); await notes.remove(pages[14].id);
  again.plug(); await again.settled();
  assert.equal(again.page(pages[14].id).content, 'do not lose this'); assert.equal((await notes.read(again.store.resolve(pages[14].id))).content, 'do not lose this');

  step('a page locked there');
  again.cut(); await again.savePage({ id: pages[15].id, label: 'Page 15', content: 'late words' }); await notes.save({ ...await notes.read(pages[15].id), presentation: { locked: true } });
  again.plug(); await until(() => again.page(pages[15].id).conflict, 'refused save becomes a conflict'); assert.equal(again.page(pages[15].id).content, 'late words');
  await again.resolveConflict(pages[15].id, 'theirs'); await assert.rejects(again.savePage({ id: pages[15].id, label: 'x', content: 'y' }), /Unlock/);

  step('an open editor cannot overwrite what arrived while it was typing');
  const typing = { id: pages[17].id, label: 'Page 17', revision: again.page(pages[17].id).revision };
  for (const content of ['a', 'ab', 'a', 'ab', 'abc']) { await again.savePage({ ...typing, content }); await again.settled(); }
  await notes.rename({ id: typing.id, label: 'Page 17' }); await notes.rename({ id: typing.id, label: 'New name' }); await until(() => again.page(typing.id).label === 'New name', 'name'); await again.settled();
  await again.savePage({ ...typing, label: 'New name', content: 'abcd' }); await again.settled(); assert.equal((await notes.read(typing.id)).content, 'abcd', 'its own saves and a new name are no conflict');
  await notes.save({ ...await notes.read(typing.id), content: 'from the computer' }); await until(() => again.page(typing.id).content === 'from the computer', 'arrived');
  await again.savePage({ ...typing, label: 'New name', content: 'abcde' }); assert.equal(again.page(typing.id).conflict.content, 'from the computer'); assert.equal(again.page(typing.id).content, 'abcde'); await again.settled();
  assert.equal((await notes.read(typing.id)).content, 'from the computer'); await again.resolveConflict(typing.id, 'mine'); await again.settled();
  await again.savePage({ ...typing, label: 'New name', content: 'abcdef' }); await again.settled(); assert.equal((await notes.read(typing.id)).content, 'abcdef');

  step('a page thrown away with a conflict stays away');
  await clash(pages[16].id, 'mine', 'theirs'); await again.removeNode(pages[16].id); await again.settled(); await notes.create({ label: 'Makes the phone look again' });
  await until(() => [...again.tree().byId.values()].some(node => node.label === 'Makes the phone look again'), 'news'); await again.settled();
  assert.equal(again.store.sync.get().conflicts, 0); assert.ok(![...again.tree().byId.values()].some(node => node.label === 'Page 16')); assert.equal(again.store.trash.get()[0].id, pages[16].id);

  step('two phones and the computer agree');
  const other = host.phone('two'); await other.start(); await other.pair(await host.code()); await other.settled(); await again.settled();
  await Promise.all([again.createPage({ label: 'From one' }), other.createPage({ label: 'From two' }), notes.create({ label: 'From the computer' }), other.moveNode(pages[20].id, pages[21].id), again.savePage({ id: pages[22].id, label: 'Page 22', content: 'x' })]);
  const flat = tree => JSON.stringify(tree.items, (key, value) => ['updatedAt', 'parentId'].includes(key) ? undefined : value), order = nodes => nodes.map(({ id, label, children }) => ({ id, label, children: order(children || []) }));
  await until(async () => { await again.settled(); await other.settled(); const real = JSON.stringify(order((await notes.list()).items)); return JSON.stringify(order(again.tree().items)) === real && JSON.stringify(order(other.tree().items)) === real; }, 'the same tree everywhere');
  assert.equal(typeof flat(again.tree()), 'string');

  step('a page that is not on the phone yet');
  assert.match(other.store.page('nothing').get().error ?? '', /^$/); const missing = other.store.page('nothing'), off = missing.subscribe(() => {}); assert.match(missing.get().error, /no longer here/); off();
  const third = host.phone('three'); await third.start(); const early = third.store.page(pages[200].id), stop = early.subscribe(() => {}); await third.pair(await host.code());
  await until(() => early.get().page, 'opened during the first sync'); assert.match(early.get().page.content, /number 200/); stop(); await third.settled();

  step('another computer');
  const elsewhere = await createHost();
  try {
    await elsewhere.notes.create({ label: 'On the second computer', content: 'b' });
    third.cut(); await third.savePage({ id: pages[30].id, label: 'Page 30', content: 'unsent words' }); await third.unpair(); third.net.down = false;
    await third.pair(await elsewhere.code()); await third.settled();
    assert.deepEqual([...third.tree().byId.values()].map(node => node.label).sort(), ['On the second computer', 'Page 30']);
    assert.equal((await elsewhere.notes.read(third.store.resolve(pages[30].id))).content, 'unsent words'); assert.equal((await notes.read(pages[30].id)).content.includes('unsent'), false);
  } finally { await elsewhere.close(); }

  step('removed on the computer');
  const { devices } = host.link.state(); for (const device of devices) await host.link.call('remove', { id: device.id });
  other.reconnect(); await until(() => other.store.link.get().phase === 'unpaired', 'unpaired'); assert.match(other.store.link.get().error, /Pair it again/);
  assert.ok(other.tree().byId.size > 300, 'the pages stay'); assert.equal(other.platform.shared, null);
  console.log(`sync: ${steps.length} scenarios`);
} finally { await host.close(); }
process.exit(0);
