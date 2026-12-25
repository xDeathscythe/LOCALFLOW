// The web clipper door: pairing, refusal of everybody else, article, selection, recipe and database clips.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesService } from '../host/notes-service.mjs';
import { pixel } from './fixtures/notion-export.mjs';
process.env.LOCALFLOW_LINK_PREVIEW_TEST = '1'; const { createClipperHost } = createRequire(import.meta.url)('../host/notes/clipper/clipper-host.cjs');
const directory = mkdtempSync(join(tmpdir(), 'localflow-clipper-')), notes = createNotesService(directory, () => {}), events = [], context = { directory, notify: (_, event) => events.push(event), getNotes: async () => notes }, origin = `chrome-extension://${'a'.repeat(32)}`;
const site = http.createServer((request, response) => { response.writeHead(200, { 'Content-Type': 'image/png' }).end(pixel); }); await new Promise(resolve => site.listen(0, '127.0.0.1', resolve)); const web = `http://127.0.0.1:${site.address().port}`;
let clipper = createClipperHost(context), port, token;
const call = (route, body, { from = origin, key = token, headers = {} } = {}) => new Promise((resolve, reject) => { const data = JSON.stringify(body), request = http.request({ host: '127.0.0.1', port, path: `/v1/${route}`, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), ...(from ? { Origin: from } : {}), ...(key ? { Authorization: `Bearer ${key}` } : {}), ...headers } }, response => { let text = ''; response.on('data', chunk => { text += chunk; }); response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(text || '{}') })); }); request.on('error', reject); request.end(data); });
try {
  assert.deepEqual(await clipper.clipperStatus(), { listening: false, paired: false, error: undefined, lastSeenAt: undefined }, 'no door before pairing');
  const { code } = await clipper.clipperPair(), pair = JSON.parse(Buffer.from(code.slice(15), 'base64url').toString()); port = pair.port;
  assert.equal((await call('pair', { secret: 'x'.repeat(43) })).status, 403); assert.equal((await call('pair', { secret: pair.secret }, { from: 'https://example.com' })).status, 403); assert.equal((await call('pair', { secret: pair.secret }, { from: null })).status, 403); assert.equal((await call('pair', { secret: pair.secret }, { headers: { Host: 'evil.example' } })).status, 403);
  token = (await call('pair', { secret: pair.secret })).body.token; assert.equal(token.length, 43); assert.equal((await call('pair', { secret: pair.secret })).status, 403, 'a code works once');
  assert.equal((await call('targets', {}, { key: 'wrong' })).status, 401); assert.equal((await call('targets', {}, { from: `chrome-extension://${'b'.repeat(32)}` })).status, 403); assert.equal((await call('other', {})).status, 403);
  const article = `<html><head><title>Shop | A long read</title></head><body><nav>Menu Home About</nav><article><h1>A long read</h1>${Array.from({ length: 6 }, (_, at) => `<p>Paragraph ${at} of this article has enough words to count as real text, with commas, and a <a href="/next">link</a>.</p>`).join('')}<img src="/pic.png" onerror="bad()"><script>bad()</script></article></body></html>`, parent = await notes.create({ label: 'Reading' });
  assert.deepEqual((await call('targets', { query: 'read' })).body.targets.map(entry => entry.title), ['Reading']);
  let clip = (await call('clip', { url: `${web}/post`, title: 'Shop | A long read', html: article, mode: 'article', target: parent.id })).body, page = await notes.read(clip.id); assert.equal(clip.images, 1); assert(page.html.includes('Paragraph 5') && page.html.includes(`${web}/next`) && page.html.includes('localflow-asset:') && !/bad\(\)|Menu Home|<script/.test(page.html), page.html); assert.equal((await notes.list()).items.find(item => item.id === parent.id).children[0].id, clip.id); assert.equal(events.at(-1).id, clip.id);
  clip = (await call('clip', { url: `${web}/post`, title: 'My words', selection: '<b>only this</b>', mode: 'selection', target: 'new-links' })).body; const db = await notes.databaseRead(clip.target); assert.equal(db.rows[0].values.url, `${web}/post`); assert.match((await notes.read(clip.id)).content, /\*\*only this\*\*/); assert.equal((await call('targets', {})).body.last, clip.target);
  clip = (await call('clip', { url: `${web}/cake`, title: 'Best cake', html: `<html><head><script type="application/ld+json">{"@graph":[{"@type":"Recipe","name":"Plain cake","recipeYield":"8","totalTime":"PT1H10M","recipeIngredient":["2 eggs","flour"],"recipeInstructions":[{"@type":"HowToStep","text":"Mix."},{"@type":"HowToStep","text":"Bake."}]}]}</script></head><body><p>My life story</p></body></html>`, mode: 'article', target: clip.target })).body; page = await notes.read(clip.id); assert.equal(page.label, 'Plain cake'); assert(/2 eggs/.test(page.html) && /1 h 10 min/.test(page.html) && /Bake\./.test(page.html) && !/life story/.test(page.html)); assert.equal((await notes.databaseRead(clip.target)).rows.length, 2);
  assert.equal((await call('clip', { url: 'file:///etc/passwd', mode: 'link' })).status, 500); assert.equal((await call('clip', { url: web, title: 'x', mode: 'link', target: 'gone' })).status, 404);
  // The pairing survives a restart; disconnecting closes the door.
  clipper = createClipperHost(context); await new Promise(resolve => setTimeout(resolve, 100)); assert.equal((await clipper.clipperStatus()).paired, true); await clipper.clipperDisconnect(); assert.equal((await clipper.clipperStatus()).listening, false);
  console.log('NOTES_CLIPPER_OK: pairing, foreign origins refused, article, selection, recipe, database, restart');
} finally { site.close(); await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } process.exit(0);
