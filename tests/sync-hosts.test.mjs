// Three real hosts with the real account broker of the repository (a made-up owner), real HTTP and encryption. The tunnel is
// replaced by a table of addresses, so that nothing leaves this computer. LOCALFLOW_TEST_LOG=1 prints what happens.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccountBroker } from '../services/account/server.mjs';
import { createAccountService } from '../host/account/service.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { storeUploads } from '../host/notes/uploads.mjs';
import { body, paragraph, treeOf } from './sync-fixture.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-sync-hosts-')), origin = 'https://accounts.localflow-test.invalid', owner = { id: 'user-owner', name: 'Owner', email: 'owner@example.invalid' }, log = process.env.LOCALFLOW_TEST_LOG ? console.log : () => {}, started = Date.now();
const provider = { calendarEnabled: false, async authenticate() { return owner; }, async calendar() { return { items: [] }; } };
const broker = await createAccountBroker({ directory: join(directory, 'broker'), origin, provider, publishableKey: 'pk_test_' + Buffer.from('fixture.clerk.accounts.dev$').toString('base64') }); await new Promise(resolve => broker.server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${broker.server.address().port}`, tunnels = new Map(), wire = { bytes: 0, requests: 0, texts: [], paths: [] }; let pauseChecked = false, serviceDown = false, counter = 0, breakAfter = Infinity;
const until = async (what, test, ms = 15_000) => { const end = Date.now() + ms; let last; for (;;) { try { last = await test(); if (last) return last; } catch (error) { last = error; } if (Date.now() > end) throw new Error(`Waited in vain: ${what} ${last instanceof Error ? last.stack : ''}`); await new Promise(resolve => setTimeout(resolve, 40)); } };
async function computer(name) {
  const home = join(directory, name); let vault = null, online = true, host; const notes = createNotesService(home, change => host?.account.notesChanged(change));
  const fetchImpl = async (url, options) => {
    url = String(url); if (!online) throw new TypeError('fetch failed'); if (url.startsWith(origin)) { if (serviceDown) throw new TypeError('fetch failed'); return fetch(url.replace(origin, base), options); }
    const tunnel = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(url)?.[0]; if (tunnel) { const port = tunnels.get(tunnel); if (!port) throw new TypeError('fetch failed'); url = url.replace(tunnel, `http://127.0.0.1:${port}`); } if (--breakAfter < 0) { breakAfter = Infinity; throw new TypeError('fetch failed'); }
    // Exercise requests that are still in flight when the PC pauses during the third device's join.
    if (name === 'PC' && hosts.length === 3 && !pauseChecked) await new Promise(resolve => setTimeout(resolve, 45));
    wire.paths.push(`${name} ${tunnel ? 'tunnel' : 'home'} ${new URL(url).pathname} ${options?.body?.length || 0} up`); const response = await fetch(url, options), text = await response.text(); wire.bytes += (options?.body?.length || 0) + text.length; wire.requests++; if (wire.texts.length < 400) wire.texts.push(options?.body || '', text); return new Response(text, { status: response.status, headers: response.headers });
  };
  const account = createAccountService({ directory: home, notes, fetchImpl, allowLoopback: true, defaultServiceUrl: origin, syncTiming: { wait: 1500, settle: 60, retry: 150, longest: 1000, passive: 2500 }, notify: () => {}, vault: { read: async () => vault, write: async value => { vault = value && structuredClone(value); } },
    openBrowser: async destination => { const response = await fetch(`${base}/v1/login/complete`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer browser' }, body: JSON.stringify({ requestId: new URL(destination).searchParams.get('request') }) }); await fetch((await response.json()).redirectUri, { redirect: 'manual' }); },
    tunnelStarter: async ({ localPort, publishEndpoint, changed }) => { const address = `https://fixture-${name.toLowerCase()}-${++counter}.trycloudflare.com`; tunnels.set(address, localPort); let open = true; const ready = publishEndpoint(address).then(() => changed({ status: 'online', error: '' }), () => {}); return { online: () => open && tunnels.has(address), close: async () => { open = false; await ready; tunnels.delete(address); } }; } });
  await account.ready; await account.call('configure', { name }); await account.call('login'); host = { name, home, notes, account, call: (method, value = {}) => notes.call(method, value), set online(value) { online = value; }, tree: async () => treeOf((await notes.list()).items), device: other => account.state().sync.devices.find(entry => entry.name === other), close: async () => { await account.close(); await notes.close(); } }; await until(`${name} signed in`, () => account.state().user); return host;
}
const quiet = async () => { for (let last = -1; last !== wire.bytes;) { last = wire.bytes; await new Promise(resolve => setTimeout(resolve, 450)); } };
const same = async (...hosts) => { const trees = await Promise.all(hosts.map(host => host.tree())); return trees.every(tree => JSON.stringify(tree) === JSON.stringify(trees[0])) && trees[0]; }, refreshAll = async (...hosts) => { for (let round = 0; round < 2; round++) for (const host of hosts) await host.account.call('refresh'); };
const write = async (host, id, change) => { const note = await host.notes.read(id); return host.notes.save({ ...note, ...change(note) }); }, textIn = async (host, id) => (await host.notes.read(id)).content;
const hosts = []; const add = async name => { const host = await computer(name); hosts.push(host); return host; }, step = text => log(`${Date.now() - started} ms ${text}`);
try {
  const mac = await add('Mac'), pc = await add('PC');
  // Nothing is sent before the owner turns sync on, on both computers.
  const garden = await mac.notes.create({ label: 'Garden', ...body([paragraph('Plant the secret-word-tulips')]) }), work = await pc.notes.create({ label: 'Work', ...body([paragraph('Order paper')]) }); await refreshAll(mac, pc); assert.equal(wire.requests, 0); assert.equal(mac.account.state().sync.on, false); assert.equal(tunnels.size, 0);
  await mac.account.call('syncSet', { on: true }); await refreshAll(mac, pc); await until('PC reports that sync is off there', () => /off|offline/.test(mac.device('PC')?.status)); assert.deepEqual(await pc.tree(), ['Work']);
  await pc.account.call('syncSet', { on: true }); await refreshAll(mac, pc); await until('both have all notes', async () => (await same(mac, pc))?.length === 2); step('joined'); assert.equal(await textIn(pc, garden.id), 'Plant the secret-word-tulips'); assert.equal(await textIn(mac, work.id), 'Order paper'); assert.ok(!wire.texts.join('').includes('secret-word')); assert.ok(!wire.texts.join('').includes('Garden'));
  await until('status', () => mac.device('PC')?.status === 'online' && pc.device('Mac')?.status === 'online' && mac.device('PC').lastSync && pc.device('Mac').lastSync); assert.equal(mac.account.state().remote.enabled, false);
  const remote = await fetch(`http://127.0.0.1:${[...tunnels.values()][0]}/v1/notes/request`, { method: 'POST', body: '{}' }); assert.equal(remote.status, 400);

  // A change arrives by itself, in both directions, and costs little.
  await write(mac, garden.id, () => body([paragraph('Plant tulips'), paragraph('Water them')])); await until('edit from Mac', async () => (await textIn(pc, garden.id)).includes('Water them')); await write(pc, garden.id, note => body([...note.document.content, paragraph('Cut the grass')])); await until('edit from PC', async () => (await textIn(mac, garden.id)).includes('Cut the grass')); step('live edits');
  const long = await mac.notes.create({ label: 'Long page', ...body(Array.from({ length: 2000 }, (_, index) => paragraph(`Line ${index} ${Math.random().toString(36)} of a long page with many words`))) }); await until('long page', async () => (await same(mac, pc))?.length === 3); await quiet();
  const before = wire.bytes, first = wire.paths.length; await write(mac, long.id, note => { const blocks = structuredClone(note.document.content); blocks[1000].content[0].text += '!'; return body(blocks); }); await until('one letter', async () => (await textIn(pc, long.id)).includes('words!')); await quiet(); /* One message is about 2 KB; a slow computer needs a few more of them, but never sends the page. */ const cost = wire.bytes - before, whole = JSON.stringify((await mac.notes.read(long.id)).document).length; step(`one letter in a page of ${whole} characters: ${cost} bytes`); if (cost > 10_000) log(wire.paths.slice(first - 14).join('\n')); assert.ok(cost < whole / 10 && cost < 25_000, `one letter cost ${cost} bytes of a page of ${whole}`);

  // Files: the connection breaks in the middle and goes on where it was.
  const data = Buffer.alloc(3_400_000); for (let index = 0; index < data.length; index += 7) data[index] = (index * 31) % 251; const [asset] = await storeUploads(join(mac.home, 'notes'), [{ name: 'Plan für Garten (1).bin', data }]); const chunks = () => wire.paths.length; breakAfter = 9; await write(mac, garden.id, note => ({ ...body([...note.document.content, { type: 'paragraph', content: [{ type: 'text', text: 'Plan', marks: [{ type: 'link', attrs: { href: asset.url } }] }] }]), content: `${note.content}\n\n[Plan](${asset.url})` }));
  const file = join(pc.home, 'notes', 'imports', new URL(asset.url).hostname, 'Plan für Garten (1).bin'); await until('file', () => existsSync(file) && readFileSync(file).equals(data), 25_000); breakAfter = Infinity; assert.ok(chunks() > 0); await until('no file is missing', async () => (await pc.call('syncState')).files === 0); step('file with a broken connection');

  // Both edit the same line while they cannot reach each other: both texts stay.
  mac.online = false; pc.online = false; await write(mac, work.id, () => body([paragraph('Order blue paper')])); await write(pc, work.id, () => body([paragraph('Order red paper')])); await new Promise(resolve => setTimeout(resolve, 400)); mac.online = true; pc.online = true;
  await until('conflict copy', async () => (await same(mac, pc))?.includes('Work (conflict copy)')); const all = async host => (await Promise.all((await host.notes.list()).items.map(async item => (await host.notes.read(item.id)).content))).join('\n'); for (const host of [mac, pc]) { const text = await all(host); assert.ok(text.includes('Order blue paper') && text.includes('Order red paper')); } step('conflict copy');
  const listed = await mac.call('syncConflicts'); assert.equal(listed.length, 1); assert.equal(listed[0].kind, 'copy'); await mac.call('syncConflictResolve', { id: listed[0].id }); await until('list is empty on both', async () => !(await pc.call('syncConflicts')).length && !(await mac.call('syncConflicts')).length);

  // A computer that does not keep notes sends its own and can look at the others.
  const laptop = await add('Laptop'); const travel = await laptop.notes.create({ label: 'Travel', ...body([paragraph('Book the train')]) }); await laptop.account.call('syncSet', { on: true, here: false }); await refreshAll(laptop, mac, pc); await until('Travel on Mac and PC', async () => (await same(mac, pc))?.includes('Travel')); assert.deepEqual(await laptop.tree(), ['Travel']); await refreshAll(laptop);
  const away = laptop.account.state().sync.devices.find(entry => entry.name === 'PC'), seen = await until('look at the PC', () => laptop.account.call('syncBrowse', { hostId: away.id })); assert.ok(treeOf(seen.items).includes('Garden')); assert.ok((await laptop.account.call('syncOpen', { hostId: away.id, id: garden.id })).content.includes('Cut the grass')); assert.deepEqual(await laptop.tree(), ['Travel']); step('computer that keeps no notes');
  await write(pc, travel.id, () => body([paragraph('Book the train'), paragraph('Seat by the window')])); await until('edit of Travel on Mac', async () => (await textIn(mac, travel.id)).includes('window')); assert.ok(!(await textIn(laptop, travel.id)).includes('window')); await laptop.account.call('syncSet', { here: true }); await until('Laptop keeps notes now', async () => (await same(mac, pc, laptop)) && (await textIn(laptop, travel.id)).includes('window'), 25_000); step('turned on later');

  // Pause, and "Sync now".
  await pc.account.call('syncSet', { paused: true });
  assert.equal(pc.account.state().sync.paused, 'user');
  await write(mac, garden.id, note => body([...note.document.content.slice(0, 2), paragraph('While paused')]));
  await until('the active laptop receives the edit', async () => (await textIn(laptop, garden.id)).includes('While paused'));
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.ok(!(await textIn(pc, garden.id)).includes('While paused'));
  assert.equal(pc.device('Mac').status, 'off');
  pauseChecked = true;
  await until('Mac knows', () => /off|error|offline|online/.test(mac.device('PC').status));
  await pc.account.call('syncNow');
  await until('after the pause', async () => (await textIn(pc, garden.id)).includes('While paused'));
  assert.equal(pc.account.state().sync.paused, ''); step('pause');

  // Automations run where the change was made, not again where it arrives; repeating templates on one computer.
  const tasks = await mac.notes.create({ label: 'Tasks', kind: 'database' }); let { revision, properties } = await mac.call('databaseSource', { id: tasks.id }); ({ revision } = await mac.notes.databasePatch({ id: tasks.id, revision, properties: [...properties, { id: 'done', name: 'Done', type: 'number' }], metadata: { automations: [{ id: 'log', name: 'Log', enabled: true, match: 'any', triggers: [{ type: 'property_edited', property: 'done' }], actions: [{ type: 'add_row', values: { title: { kind: 'value', value: 'Logged' } } }] }] } }));
  await mac.notes.databaseAddRow({ id: tasks.id, label: 'First' }); await until('row on PC', async () => (await pc.tree()).some(line => line.trim() === 'First')); const row = (await pc.notes.databaseRead(tasks.id)).rows[0]; await pc.notes.databasePatch({ id: tasks.id, revision: (await pc.notes.databaseRead(tasks.id)).revision, rows: [{ id: row.id, values: { done: 1 } }] }); const logged = async host => (await host.notes.databaseRead(tasks.id)).rows.filter(item => item.values.title === 'Logged').length;
  await until('logged on all', async () => (await Promise.all([mac, pc, laptop].map(logged))).every(count => count === 1)); await new Promise(resolve => setTimeout(resolve, 700)); assert.deepEqual(await Promise.all([mac, pc, laptop].map(logged)), [1, 1, 1]); step('automation ran once');
  const { template } = await mac.call('databaseTemplateCreate', { id: tasks.id, name: 'Every day' }); let source = await mac.call('databaseSource', { id: tasks.id }); const start = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10); await mac.notes.databasePatch({ id: tasks.id, revision: source.revision, metadata: { templates: source.templates.map(item => item.id === template.id ? { ...item, repeat: { every: 1, unit: 'day', start, time: '00:00' } } : item) } }); await until('template on all', async () => (await Promise.all([mac, pc, laptop].map(host => host.call('databaseSource', { id: tasks.id })))).every(item => item.templates?.[0]?.repeat)); await new Promise(resolve => setTimeout(resolve, 500));
  const tomorrow = new Date(Date.now() + 86_400_000 + 60_000).toISOString(), made = async host => (await host.notes.databaseRead(tasks.id)).rows.length - 2; await Promise.all([mac, pc, laptop].map(host => host.call('databaseTick', { now: tomorrow }))); await until('one page for the day', async () => { const counts = await Promise.all([mac, pc, laptop].map(made)); if (!counts.every(count => count === 1)) throw new Error(JSON.stringify([counts, (await pc.notes.databaseRead(tasks.id)).rows.map(item => item.values.title)])); return true; }); await new Promise(resolve => setTimeout(resolve, 600)); assert.deepEqual(await Promise.all([mac, pc, laptop].map(made)), [1, 1, 1]); step('repeating template ran once');

  // At home without a tunnel and without the internet.
  for (const host of [mac, pc]) await host.account.call('syncSet', { lan: true }); await until('they know each other at home', async () => { for (const host of [mac, pc]) await host.account.call('syncNow'); await new Promise(resolve => setTimeout(resolve, 300)); return mac.device('PC')?.way === 'home' || pc.device('Mac')?.way === 'home'; }, 20_000); tunnels.clear(); serviceDown = true; wire.paths.length = 0;
  await write(mac, garden.id, note => body([...note.document.content, paragraph('Without internet')])); await until('at home', async () => (await textIn(pc, garden.id)).includes('Without internet'), 20_000); assert.ok(wire.paths.some(path => path.includes(' home ')) && !wire.paths.some(path => path.includes(' tunnel '))); step('home network'); serviceDown = false;
  // A revoked computer is not let in, neither through the tunnel nor at home.
  const stolen = pc.account.state().deviceId; await mac.account.call('revokeDevice', { deviceId: stolen }); await new Promise(resolve => setTimeout(resolve, 200)); await write(mac, garden.id, note => body([...note.document.content, paragraph('After the revocation')])); await new Promise(resolve => setTimeout(resolve, 1500)); await pc.account.call('refresh'); await new Promise(resolve => setTimeout(resolve, 600)); assert.ok(!(await textIn(pc, garden.id)).includes('After the revocation')); assert.equal(pc.account.state().status, 'sign-in-required'); step('revoked');

  await mac.account.call('logout'); assert.equal(mac.account.state().sync.on, false); assert.ok((await mac.tree()).includes('Garden')); for (const host of hosts) assert.deepEqual(await host.call('syncState').then(state => state.on ? host.call('syncVerify') : []), [], host.name);
  console.log(`SYNC_HOSTS_OK: nothing before it is on, join, live edits (${cost} bytes for a letter in a long page), files with resume, conflict copy, notes kept elsewhere, pause, automations and templates once, home network, revocation, sign-out`);
} finally { await Promise.race([Promise.allSettled(hosts.map(host => host.close())), new Promise(resolve => setTimeout(resolve, 5000))]); broker.server.closeAllConnections?.(); await broker.close?.(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
process.exit(0);
