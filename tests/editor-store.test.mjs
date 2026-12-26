import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesStore } from '../host/notes-store.mjs';
import { guessColumn } from '../host/notes/page-blocks.mjs';
import { importUploadPaths } from '../host/notes/uploads.mjs';
const require = createRequire(import.meta.url), { createLinkPreview, localAddress } = require('../host/notes/link-preview.cjs');
const directory = mkdtempSync(join(tmpdir(), 'localflow-editor-store-')), changes = [];
let store = createNotesStore(directory, change => changes.push(change));
const comment = (id, text) => ({ id, text, by: 'Me', createdAt: new Date().toISOString() });
try {
  // Comments: threads of every kind, replies, resolve, single removal; the page itself stays untouched.
  const page = store.create({ label: 'Page', content: 'Text' });
  store.commentsSave({ pageId: page.id, thread: { id: 't1', kind: 'text', quote: 'Text', resolved: false, comments: [comment('c1', 'First')] } });
  let thread = store.commentsSave({ pageId: page.id, thread: { id: 't1', kind: 'text', quote: 'Text', resolved: false, comments: [comment('c1', 'First'), { ...comment('c2', 'Reply'), reactions: { '👍': ['Me', 'Me'] } }] } });
  assert.deepEqual(thread.comments[1].reactions, { '👍': ['Me'] });
  store.commentsSave({ pageId: page.id, thread: { id: 't2', kind: 'page', resolved: false, comments: [comment('c3', 'Whole page')] } });
  assert.deepEqual(store.commentsCount({ pageIds: [page.id, 'none'] }), { [page.id]: 2 });
  assert.equal(store.commentsAll({})?.threads[0].page, 'Page');
  store.commentsSave({ pageId: page.id, thread: { ...thread, resolved: true } });
  assert.deepEqual(store.commentsCount({ pageIds: [page.id] }), { [page.id]: 1 });
  assert.equal(store.commentsRemove({ pageId: page.id, threadId: 't1', commentId: 'c1' }).threads.find(value => value.id === 't1').comments.length, 1);
  assert.equal(store.commentsRemove({ pageId: page.id, threadId: 't1', commentId: 'c2' }).threads.length, 1);
  assert.equal(store.read(page.id).revision, page.revision);
  assert.throws(() => store.commentsSave({ pageId: page.id, thread: { id: 't4', kind: 'page', comments: [comment('c', ' ')] } }), /Write a comment/);
  const other = store.create({ label: 'Other', content: '' });
  assert.throws(() => store.commentsSave({ pageId: other.id, thread: { id: 't2', kind: 'page', comments: [comment('c', 'x')] } }), /another page/);
  assert(changes.some(change => change.ids.includes(page.id) && change.tree === false));

  // Versions: one snapshot at the start of a session, names, reading and restoring; short saves do not push it out.
  let note = page; const first = page.revision;
  for (let index = 0; index < 30; index++) note = store.save({ ...note, content: `Draft ${index}` });
  let versions = store.versionList({ id: page.id });
  assert(versions.some(version => version.revision === first), 'The state before the session is kept although 30 saves followed.');
  store.versionName({ id: page.id, revision: note.revision, name: 'Ready' });
  assert.equal(store.versionList({ id: page.id }).find(version => version.revision === note.revision).name, 'Ready');
  assert.equal(store.versionRead({ id: page.id, revision: first }).content, 'Text');
  note = store.versionRestore({ id: page.id, revision: first }); assert.equal(note.content, 'Text');
  store.save({ ...note, presentation: { locked: true } });
  assert.throws(() => store.versionRestore({ id: page.id, revision: first }), /Unlock/);

  // Presentation: drawn covers, app icons, verification; anything else is refused.
  let styled = store.save({ ...other, presentation: { cover: 'gradient:dusk', iconText: 'i:Rocket:blue', outline: false, backlinks: 'expanded', comments: 'off', owner: 'Ana', verification: { state: 'verified', until: '2027-01-01' } } });
  assert.equal(styled.presentation.cover, 'gradient:dusk'); assert.equal(styled.presentation.verification.until, '2027-01-01'); assert.equal(styled.presentation.outline, false);
  for (const presentation of [{ cover: 'javascript:alert(1)' }, { cover: 'gradient:<x>' }, { comments: 'loud' }]) assert.throws(() => store.save({ ...styled, presentation }));

  // A simple table becomes a database with typed columns; every cell arrives.
  const table = store.tableToDatabase({ label: 'Tasks', rows: [['Task', 'Hours', 'Due', 'Done', 'Hours'], ['Write', '1,250.5', '2026-12-30', 'yes', 'a'], ['日本語', '2', '', 'no', '']] }), database = store.databaseRead(table.id);
  assert.deepEqual(database.properties.map(property => [property.name, property.type]), [['Task', 'title'], ['Hours', 'number'], ['Due', 'date'], ['Done', 'checkbox'], ['Hours 2', 'text']]);
  const values = database.rows.map(row => database.properties.map(property => row.values[property.id]));
  assert.deepEqual(values, [['Write', 1250.5, { start: '2026-12-30' }, true, 'a'], ['日本語', 2, null, false, null]]);
  assert.equal(store.read(database.rows[1].pageId).label, '日本語');
  assert.equal(guessColumn(['1', 'two']), 'text'); assert.equal(guessColumn(['https://a.b/c']), 'url');

  const synced = store.create({ label: 'Synced', content: 'Shared' });
  const holder = store.create({ label: 'Holder', content: '', document: { type: 'doc', content: [{ type: 'syncedBlock', attrs: { sourceId: synced.id } }] } });
  assert.deepEqual(store.syncedPlaces({ sourceId: synced.id }), [{ id: holder.id, label: 'Holder' }]);

  // An older database gets the new tables; its notes stay.
  store.close(); store = createNotesStore(directory); assert.equal(store.read(holder.id).label, 'Holder'); assert.equal(store.commentsList({ pageId: page.id }).threads.length, 1);

  // Bookmarks: description, relative pictures stored with the notes, redirects, and no way into the own network.
  for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1']) assert(localAddress(address), address);
  for (const address of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert(!localAddress(address), address);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const server = http.createServer((request, response) => {
    if (request.url === '/old') return response.writeHead(302, { Location: '/page' }).end();
    if (request.url.endsWith('.png')) return response.writeHead(200, { 'Content-Type': 'image/png' }).end(png);
    if (request.url === '/deck') return response.writeHead(200, { 'Content-Type': 'text/html' }).end(`<html><head><link rel="alternate" type="application/json+oembed" href="/deck.json"></head><body>App</body></html>`);
    if (request.url === '/deck.json') return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ title: 'Quarterly deck', author_name: 'Ana', provider_name: 'Slides Co', thumbnail_url: `http://127.0.0.1:${server.address().port}/thumb.png` }));
    if (request.url === '/page') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<html><head><title>Plain</title><meta property="og:title" content="A &amp; B  title"><meta name="description" content="Über text"><meta property="og:image" content="/cover.png"><link rel="icon" href="icon.png"></head><body>x</body></html>');
    response.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const base = `http://127.0.0.1:${server.address().port}`;
  const saved = [], host = createLinkPreview({ directory, native: async (method, value) => { saved.push([method, value]); return join(directory, 'copy.png'); } });
  await assert.rejects(host.linkPreview({ url: base + '/page' }), /inside this network/);
  await assert.rejects(host.linkPreview({ url: 'file:///etc/hosts' }), /http/);
  process.env.LOCALFLOW_LINK_PREVIEW_TEST = '1';
  const preview = await host.linkPreview({ url: base + '/old' });
  assert.equal(preview.title, 'A & B title'); assert.equal(preview.description, 'Über text'); assert.equal(preview.url, base + '/page'); assert.match(preview.image, /^localflow-asset:\/\//); assert.match(preview.icon, /^localflow-asset:\/\//);
  await assert.rejects(host.linkPreview({ url: base + '/none' }), /404/);
  const deck = await host.linkPreview({ url: base + '/deck' }); assert.equal(deck.title, 'Quarterly deck'); assert.equal(deck.description, 'By Ana'); assert.equal(deck.site, 'Slides Co'); assert.match(deck.image, /^localflow-asset:\/\//, 'oEmbed gives title, author, provider and picture.');
  assert.equal(await host.assetSaveAs({ url: preview.image, name: 'My/picture' }), join(directory, 'copy.png')); assert(existsSync(join(directory, 'copy.png'))); assert.equal(saved[0][1].defaultName, 'My-picture.png');
  assert.equal((await host.assetInfo({ url: preview.image })).size, png.length); server.close();

  const large = join(directory, 'film.mp4'); writeFileSync(large, Buffer.alloc(21_000_000, 7));
  const [film] = await importUploadPaths(join(directory, 'notes'), [large]); assert.equal(film.mime, 'video/mp4'); assert.equal(film.size, 21_000_000); assert.equal((await host.assetInfo({ url: film.url })).size, 21_000_000);
  console.log('EDITOR_STORE_OK: comments, versions, page look, table to database, synced places, bookmarks, large files');
} finally { store.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
