import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request as rawRequest, createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createLinkService } from '../host/link/index.mjs';
import * as hostCrypto from '../host/link/crypto.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { createRemoteKey } from '../host/remote/envelope.mjs';
import { createRemoteNotesServer } from '../host/remote/server.mjs';
import { b64, bytes, open, openSession, pair, post, random, readCode, seal, sessionRequest } from './link-client.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-link-')), temporary = join(directory, 'runtime', 'temp', 'phone');
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const until = async (check, what) => { for (let i = 0; i < 200; i++) { if (await check()) return; await sleep(25); } throw new Error(`Timed out: ${what}`); };
const refused = (promise, code, status) => assert.rejects(promise, error => { assert.equal(error.code, code, error.message); if (status) assert.equal(error.status, status); return true; });

// The transcription worker's contract (host/transcription-worker.cjs) without a model.
function fakeWorker() {
  const pending = new Map(), sent = [];
  let dictating = false;
  return {
    sent, dictate(value) { dictating = value; },
    isBusy: owner => owner === 'dictation' && dictating,
    cancel(id) { const job = pending.get(id); if (job) { pending.delete(id); job.reject(Object.assign(new Error('Transcription cancelled'), { code: 'CANCELLED' })); } },
    send(action, { path, options }, id, { owner }) {
      assert.equal(action, 'transcribe'); assert.equal(owner, 'phone');
      const audio = readFileSync(path, 'utf8'); sent.push({ id, path, options, audio });
      return new Promise((resolve, reject) => {
        pending.set(id, { reject });
        const finish = () => { if (!pending.delete(id)) return; if (audio === 'broken') reject(new Error(`Invalid data found when processing input: '${path}'`)); else resolve({ rawText: `raw ${audio.slice(0, 40)}`, polishedText: options.cleanup ? `clean ${audio.slice(0, 40)}` : '', language: options.language || 'en', duration: 1, segments: [{ start: 0, end: 1, text: audio.slice(0, 40) }] }); };
        this.finish = finish;
        if (!audio.startsWith('slow')) setTimeout(finish, 5);
      });
    },
  };
}

let saved = null, state, states = [], link;
const vault = { read: async () => saved && structuredClone(saved), write: async value => { saved = structuredClone(value); } };
const worker = fakeWorker(), gardenCalls = [], tunnels = [];
const notes = createNotesService(directory, change => link?.notice('niwa-event', { type: 'notes-changed', ...change }));
const account = { remote: { enabled: false } };
const create = () => createLinkService({ directory, notes, transcription: worker, vault, version: '0.4.0', name: () => 'Studio', account: () => account,
  notify: value => { state = value; states.push(value); }, status: async () => ({ speech: { model: 'large-v3', language: 'sr-en', ready: true }, ai: true }),
  garden: async (action, value) => { gardenCalls.push({ action, value }); if (action === 'open') throw new Error('This garden no longer exists.'); return { gardens: [] }; },
  tunnel: async options => { const tunnel = { options, closed: false }; tunnels.push(tunnel); await options.publishEndpoint('https://quiet-sand.trycloudflare.com'); options.changed({ status: 'online', error: '' }); return { close: async () => { tunnel.closed = true; } }; },
  firewall: { check: async () => 'closed', allow: async () => {} } });

try {
  // Fixed vectors: the host's own frame code against the document-only client's.
  const vectors = JSON.parse(readFileSync(new URL('./fixtures/link-vectors.json', import.meta.url))), raw = text => Buffer.from(text, 'base64url');
  const shared = hostCrypto.ecdh(raw(vectors.host.privateKey), raw(vectors.phone.publicKey));
  assert.equal(b64(shared), vectors.ecdh);
  assert.equal(b64(hostCrypto.hkdf(shared, raw(vectors.secret), 'localflow/pair/1')), vectors.pair.request.key);
  assert.equal(b64(hostCrypto.hkdf(shared, Buffer.alloc(32), 'localflow/device/1')), vectors.session.request.key);
  assert.equal(b64(hostCrypto.hkdf(shared, Buffer.concat([raw(vectors.session.clientNonce), raw(vectors.session.hostNonce)]), 'localflow/session/1')), vectors.session.sessionKey);
  for (const frame of [vectors.pair.request, vectors.pair.response, vectors.session.request, vectors.session.response, vectors.call.request, vectors.call.response, vectors.call.empty]) {
    const opened = hostCrypto.open(raw(frame.key), raw(frame.frame), frame.aad);
    assert.equal(JSON.stringify(opened.header), frame.headerJson); assert.equal(b64(opened.payload), frame.payload);
    const again = await open(raw(frame.key), new Uint8Array(hostCrypto.seal(raw(frame.key), opened.header, opened.payload, frame.aad)), frame.aad);
    assert.equal(JSON.stringify(again.header), frame.headerJson); assert.equal(b64(again.payload), frame.payload);
  }
  assert.throws(() => hostCrypto.ecdh(raw(vectors.host.privateKey), Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)])), 'a point outside the curve is refused');
  assert.throws(() => hostCrypto.open(raw(vectors.pair.request.key), raw(vectors.pair.request.frame), 'paired'), 'another purpose is refused');

  // Off until it is turned on; the obtained port is kept.
  link = create();
  assert.equal(link.state().enabled, false); assert.equal(await link.resume(), undefined); assert.equal(link.state().status, 'off');
  await assert.rejects(link.call('code'), /Turn on/); await assert.rejects(link.call('constructor'), /Unknown/);
  const blocker = createServer(); await new Promise(resolve => { blocker.once('error', resolve); blocker.listen(47811, '0.0.0.0', resolve); });
  await link.call('enable');
  assert.equal(state.status, 'on'); const port = JSON.parse(readFileSync(join(directory, 'link', 'config.json'))).port;
  assert.notEqual(port, 47811); await new Promise(resolve => blocker.close(resolve));
  const base = `http://127.0.0.1:${port}`, hello = await (await fetch(base + '/link/hello')).json();
  assert.deepEqual(Object.keys(hello), ['name', 'link', 'hostId']); assert.equal(hello.link, 1);
  await until(() => state.firewall === 'closed', 'firewall state');

  // Refusals before anything is known about the caller.
  assert.equal((await fetch(base + '/link/hello', { headers: { origin: 'https://example.invalid' } })).status, 403);
  assert.equal((await post(base + '/link/call', 'x', { origin: 'null' })).json().code, 'origin');
  for (const path of ['/', '/link', '/link/hello/..', '/link/../package.json', '/link/pair?x']) assert([403, 404].includes((await post(base + path, 'x')).status), path);
  assert.equal((await fetch(base + '/link/pair')).status, 404);
  assert.equal((await post(base + '/link/call', new Uint8Array(100))).json().code, 'session');
  assert.equal((await post(base + '/link/session', new Uint8Array(100), { 'x-lf-device': randomUUID() })).json().code, 'unpaired');
  assert.equal((await post(base + '/link/pair', new Uint8Array(100))).json().code, 'code');

  // Pairing.
  const show = async () => { const { text, expiresAt } = await link.call('code'); assert(expiresAt > Date.now()); return readCode(text); };
  let code = await show();
  assert.deepEqual([code.v, code.n, code.h, bytes(code.k).length, bytes(code.s).length], [1, 'Studio', hello.hostId, 65, 32]);
  assert(code.e.length && code.e.every(endpoint => endpoint.endsWith(`:${port}`)));
  assert.equal((await post(base + '/link/pair', new Uint8Array(5000))).status, 413);
  await refused(pair(code, { base, secret: random(32) }), 'frame', 400);
  const phone = await pair(code, { base, name: 'Pixel\n"9" <b>', platform: 'android' });
  assert.equal(phone.hostId, hello.hostId); assert.equal(phone.name, 'Studio'); assert.deepEqual(phone.endpoints, code.e);
  assert.equal(state.devices[0].name, 'Pixel "9" <b>'); assert.equal(state.pairingUntil, null, 'the page learns at once that the code was used');
  await refused(pair(code, { base }), 'code', 403);
  code = await show();
  for (let i = 0; i < 5; i++) await refused(pair(code, { base, secret: random(32) }), 'frame', 400);
  await refused(pair(code, { base }), 'code', 403); assert.equal(state.pairingUntil, null);
  code = await show(); mock.timers.enable({ apis: ['Date'], now: Date.now() + 10 * 60_000 + 1000 });
  await refused(pair(code, { base }), 'code', 403); mock.timers.reset();

  // Sessions.
  const session = await openSession(phone);
  assert.equal(session.expiresIn, 1800); assert.deepEqual(session.computer, { name: 'Studio', platform: process.platform, version: '0.4.0' }); assert.deepEqual(session.endpoints, code.e);
  const once = await sessionRequest(phone); await openSession(phone, once); await refused(openSession(phone, once), 'session', 401);
  await refused(openSession({ ...phone, shared: random(32) }), 'frame', 400);
  await refused(openSession({ ...phone, deviceId: randomUUID() }), 'unpaired', 401);
  const second = await pair(await show(), { base, name: 'iPhone', platform: 'ios' });
  await refused(openSession({ ...phone, deviceId: second.deviceId }), 'frame', 400);

  // Calls: replay, tampering, wrong keys, sizes.
  const id = randomUUID(), frame = await seal(session.key, { id, op: 'status', args: {} }, undefined, `call:${session.session}`);
  const status = (await session.send(id, frame)).header.value;
  assert.deepEqual(status, { computer: 'Studio', version: '0.4.0', platform: process.platform, speech: { model: 'large-v3', language: 'sr-en', ready: true }, ai: true, endpoints: code.e });
  assert.equal((await session.send(id, frame)).header.code, 'duplicate');
  await refused(session.call('status', {}, undefined, id), 'duplicate');
  const tampered = await seal(session.key, { id: randomUUID(), op: 'status' }, undefined, `call:${session.session}`); tampered[30] ^= 1;
  await refused(session.send('x', tampered), 'frame', 400);
  await refused(session.send('x', await seal(random(32), { id: randomUUID(), op: 'status' }, undefined, `call:${session.session}`)), 'frame', 400);
  await refused(session.send('x', await seal(session.key, { id: randomUUID(), op: 'status' }, undefined, 'call:another')), 'frame', 400);
  await refused(session.send('x', await seal(session.key, { id: 'short', op: 'status' }, undefined, `call:${session.session}`)), 'frame', 400);
  await refused(session.send('x', await seal(session.key, '[1]', undefined, `call:${session.session}`)), 'frame', 400);
  for (const op of ['shell', 'constructor', '__proto__', 'notes.remove', 'settings', 7]) await refused(session.call(op, {}), 'unknown');
  await refused(session.call('status', [1]), 'invalid');
  const declared = await new Promise((resolve, reject) => { const request = rawRequest(base + '/link/call', { method: 'POST', headers: { 'x-lf-session': session.session, 'content-length': 27 * 1024 * 1024 } }, response => { response.resume(); resolve(response.statusCode); }); request.on('error', reject); request.flushHeaders(); });
  assert.equal(declared, 413);
  const streamed = await new Promise(resolve => { const request = rawRequest(base + '/link/call', { method: 'POST', headers: { 'x-lf-session': session.session } }, response => { response.resume(); resolve(response.statusCode); }); request.on('error', () => resolve('closed')); const part = Buffer.alloc(1024 * 1024); let sent = 0; const more = () => { if (sent++ < 28 && !request.destroyed) request.write(part, more); }; more(); });
  assert([413, 'closed'].includes(streamed), String(streamed));

  // Transcription.
  const audio = text => new TextEncoder().encode(text), mime = 'audio/mp4';
  const quick = await session.call('transcribe', { requestId: 'phrase-0001', mime, language: 'sr-en' }, audio('dobar dan'));
  assert.deepEqual(quick, { done: true, result: { text: 'raw dobar dan', rawText: 'raw dobar dan', language: 'sr-en', duration: 1, segments: [{ start: 0, end: 1, text: 'dobar dan' }] } });
  assert.deepEqual(worker.sent[0].options, { language: 'sr-en', cleanup: false, cleanupLevel: 'none' });
  assert.deepEqual(await session.call('transcribe', { requestId: 'phrase-0001', mime }, audio('dobar dan')), quick); assert.equal(worker.sent.length, 1, 'the same recording is transcribed once');
  assert.equal((await session.call('transcribe', { requestId: 'phrase-0002', mime, cleanup: 'medium' }, audio('hello'))).result.text, 'clean hello');
  const running = session.call('transcribe', { requestId: 'phrase-slow', mime }, audio('slow one'));
  await until(() => worker.sent.at(-1).audio === 'slow one', 'the slow recording');
  const joined = session.call('transcribe', { requestId: 'phrase-slow', mime }, audio('slow one')), waited = session.call('transcribe.wait', { requestId: 'phrase-slow' });
  await sleep(50); worker.finish();
  assert.deepEqual(await joined, await running); assert.deepEqual(await waited, await running); assert.equal(worker.sent.length, 3);
  const cancelled = refused(session.call('transcribe', { requestId: 'phrase-cancel', mime }, audio('slow cancelled')), 'cancelled');
  await until(() => worker.sent.at(-1).audio === 'slow cancelled', 'the cancelled recording');
  assert.deepEqual(await session.call('transcribe.cancel', { requestId: 'phrase-cancel' }), { cancelled: true }); await cancelled;
  assert.deepEqual(await session.call('transcribe.cancel', { requestId: 'phrase-cancel' }), { cancelled: false });
  await assert.rejects(session.call('transcribe', { requestId: 'phrase-broken', mime }, audio('broken')), error => error.code === 'failed' && !error.message.includes('temp') && /could not read/.test(error.message));
  assert.equal((await session.call('transcribe', { requestId: 'phrase-broken', mime }, audio('sent again'))).result.text, 'raw sent again', 'a failed recording can be sent again');
  await refused(session.call('transcribe.wait', { requestId: 'phrase-nobody' }), 'gone'); await refused(session.call('transcribe', { requestId: 'phrase-empty', mime }), 'gone');
  for (const bad of [{ requestId: '../../x', mime }, { requestId: 'phrase-bad1', mime: 'text/html' }, { requestId: 'phrase-bad2', mime, language: 'english' }, { requestId: 'phrase-bad3', mime, language: ['sr'] }, { requestId: 'phrase-bad4', mime, cleanup: 'max' }]) await refused(session.call('transcribe', bad, audio('x')), 'invalid');
  // The computer's own dictation goes first.
  const before = worker.sent.length, polite = session.call('transcribe', { requestId: 'phrase-polite', mime }, audio('slow polite'));
  await until(() => worker.sent.length === before + 1, 'the first attempt'); worker.dictate(true); await sleep(300); assert.equal(worker.sent.length, before + 1);
  worker.dictate(false); await until(() => worker.sent.length === before + 2, 'the second attempt'); worker.finish(); assert.equal((await polite).result.text, 'raw slow polite');
  // Words survive a failed cleanup.
  const kept = session.call('transcribe', { requestId: 'phrase-partial', mime, cleanup: 'high' }, audio('slow partial')); await until(() => worker.sent.at(-1).audio === 'slow partial', 'partial');
  link.notice('worker-progress', { id: worker.sent.at(-1).id, type: 'partial-result', data: { rawText: 'the words', language: 'en', duration: 2, segments: [] } }); worker.cancel(worker.sent.at(-1).id);
  assert.deepEqual((await kept).result, { text: 'the words', rawText: 'the words', language: 'en', duration: 2, segments: [] });
  // In parts.
  const recording = Buffer.alloc(9 * 1024 * 1024, 'long recording '), uploadId = 'upload-0001', size = 4 * 1024 * 1024;
  assert.deepEqual(await session.call('upload', { uploadId, offset: size }, recording.subarray(size, 2 * size)), { received: 0 });
  assert.deepEqual(await session.call('upload', { uploadId, offset: 0 }, recording.subarray(0, size)), { received: size });
  assert.deepEqual(await session.call('upload', { uploadId, offset: 0 }, recording.subarray(0, size)), { received: size }, 'a repeated part changes nothing');
  await refused(session.call('upload', { uploadId, offset: size }, recording.subarray(0, size + 1)), 'invalid');
  assert.deepEqual(await session.call('upload', { uploadId, offset: size }, recording.subarray(size, 2 * size)), { received: 2 * size });
  assert.deepEqual(await session.call('upload', { uploadId, offset: 2 * size }, recording.subarray(2 * size)), { received: recording.length });
  const other = await openSession(second);
  await refused(other.call('transcribe', { requestId: 'phrase-other', mime, uploadId }), 'gone');
  await session.call('transcribe', { requestId: 'phrase-long', mime, uploadId }); assert(recording.equals(Buffer.from(worker.sent.at(-1).audio)));
  await refused(session.call('transcribe', { requestId: 'phrase-long2', mime, uploadId }), 'gone');
  await until(() => !readdirSync(temporary).length, 'recordings are deleted after transcription');

  // Notes.
  const snapshot = await session.call('notes.snapshot', {}); assert.equal(snapshot.directory, undefined);
  const edit = { operationId: randomUUID(), operation: 'create', value: { label: 'Sa telefona', content: 'Razgovor o budžetu', kind: 'note' }, treeRevision: snapshot.treeRevision };
  const created = await session.call('notes.apply', edit); assert.equal((await notes.read(created.value.id)).content, 'Razgovor o budžetu');
  assert.deepEqual(await session.call('notes.apply', edit), created, 'a repeated operation is not applied twice');
  const page = await session.call('notes.read', { id: created.value.id }); assert.equal(page.path, undefined);
  await notes.save({ ...await notes.read(page.id), content: 'Promenjeno na računaru' });
  const conflict = await session.call('notes.apply', { operationId: randomUUID(), operation: 'save', value: { ...page, content: 'Promenjeno na telefonu' } });
  assert.equal(conflict.conflict, true); assert.equal(conflict.current.content, 'Promenjeno na računaru');
  // A matching revision is insufficient if the sender only understands part of the document.
  const rich = await notes.create({ label: 'Preserve', content: 'Original', document: { type: 'doc', content: [
    { type: 'callout', attrs: { icon: '💡' }, content: [{ type: 'paragraph' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Original', marks: [{ type: 'comment', attrs: { thread: 't' } }] }] },
  ] } });
  const stripped = { ...rich, content: 'Lossy', document: { type: 'doc', content: [{ type: 'paragraph' }] } };
  for (const schema of [undefined, { nodes: { doc: [], paragraph: [], callout: [], text: [] }, marks: {} },
    { nodes: { doc: [], paragraph: [], callout: ['icon'], text: [] }, marks: {} }]) {
    await refused(session.call('notes.apply', { operationId: randomUUID(), operation: 'save', schema, value: stripped }), 'failed');
    assert.deepEqual((await notes.read(rich.id)).document, rich.document);
  }

  assert.equal((await session.call('notes.apply', { operationId: randomUUID(), operation: 'create', value: { label: 'x' }, treeRevision: 'old' })).conflict, true);
  assert((await session.call('notes.changes', { cursor: snapshot.cursor })).changes.some(change => change.id === page.id));
  const large = await Promise.all(Array.from({ length: 4 }, (_, i) => notes.create({ label: `Large ${i}`, content: 'ž'.repeat(1_900_000) })));
  const ids = [page.id, 'missing-page', ...large.map(note => note.id)], many = await session.call('notes.readMany', { ids });
  assert.deepEqual(many.notes.map(note => note.id), [page.id, large[0].id, large[1].id, large[2].id]); assert.deepEqual(many.missing, ['missing-page']); assert.deepEqual(many.remaining, [large[3].id]);
  await assert.rejects(session.call('notes.readMany', { ids: Array(201).fill(page.id) }), /200/);
  assert.deepEqual((await session.call('notes.search', { query: 'racunaru' })).results.map(({ id, label, quote }) => ({ id, label, quote })), [{ id: page.id, label: 'Sa telefona', quote: 'Promenjeno na računaru' }]);
  await notes.remove(large[0].id); await notes.remove(large[1].id);
  assert.deepEqual((await session.call('notes.trash', {})).items.map(({ id, label, kind }) => ({ id, label, kind })), [1, 0].map(i => ({ id: large[i].id, label: `Large ${i}`, kind: 'note' })));
  // Pictures.
  const image = Buffer.alloc(1_500_000, 'image'), uploaded = await session.call('notes.upload', { name: '../..\\slika', mime: 'image/png' }, image);
  assert.equal(uploaded.name, 'slika.png'); assert.equal(uploaded.mime, 'image/png'); assert.match(uploaded.url, /^localflow-asset:\/\/[a-f0-9]{32}\/slika\.png$/); assert(!existsSync(join(directory, '..', 'slika.png')));
  await assert.rejects(session.call('notes.asset', { noteId: page.id, url: uploaded.url }), /not referenced/);
  await notes.save({ ...await notes.read(page.id), content: `![](${uploaded.url})` });
  const start = await session.call('notes.asset', { noteId: page.id, url: uploaded.url }), rest = await session.call('notes.asset', { noteId: page.id, url: uploaded.url, offset: start.value.nextOffset, etag: start.value.etag });
  assert.equal(start.value.mime, 'image/png'); assert.equal(start.value.size, image.length); assert(image.equals(Buffer.concat([start.data, rest.data])));
  await refused(session.call('notes.asset', { noteId: page.id, url: uploaded.url, etag: 'old' }), 'changed');
  writeFileSync(join(directory, 'secret.txt'), 'secret');
  for (const url of ['file:///C:/Windows/win.ini', join(directory, 'secret.txt'), `${uploaded.url.slice(0, 50)}/../../../secret.txt`]) await assert.rejects(session.call('notes.asset', { noteId: page.id, url, directory: '/' }));
  // Databases and gardens.
  const table = await notes.create({ kind: 'database', label: 'Kontakti' });
  const row = (await session.call('database.addRow', { id: table.id, label: 'Ana' })).rows[0]; assert(row);
  assert.equal((await session.call('database.page', { id: table.id, search: "ana'" })).total, 0); assert.equal((await session.call('database.page', { id: table.id, search: 'ana' })).total, 1);
  assert.equal((await session.call('database.options', { id: table.id }))[0].label, 'Ana');
  assert.deepEqual(await session.call('garden', { action: 'list' }), { gardens: [] }); assert.deepEqual(gardenCalls[0], { action: 'list', value: undefined });
  await assert.rejects(session.call('garden', { action: 'open', value: { id: 'x' } }), /no longer exists/); await refused(session.call('garden', { action: '__proto__' }), 'invalid');

  // News.
  const { cursor, changes } = await session.call('events', {}); assert.deepEqual(changes, [{ kind: 'notes', ids: [] }, { kind: 'garden', ids: [] }]);
  const news = session.call('events', { after: cursor }); await sleep(100);
  await notes.save({ ...await notes.read(page.id), content: 'Novo' }); link.notice('garden-state', { id: 'garden-1' });
  const heard = await news; assert.deepEqual(new Map(heard.changes.map(change => [change.kind, change.ids])), new Map([['notes', [page.id]], ['garden', ['garden-1']]])); assert(heard.cursor > cursor);
  assert.equal((await session.call('events', { after: heard.cursor + 1e6 })).changes.length, 2);
  // Nothing to say after twenty seconds: both long waits answer, and the recording goes on.
  const began = performance.now(), [working, quiet] = await Promise.all([session.call('transcribe', { requestId: 'phrase-twenty', mime }, audio('slow twenty')), session.call('events', { after: heard.cursor })]);
  assert.deepEqual(working, { done: false }); assert.deepEqual(quiet, { cursor: heard.cursor, changes: [] }); assert(performance.now() - began > 19_000 && performance.now() - began < 25_000);
  worker.finish(); assert.equal((await session.call('transcribe.wait', { requestId: 'phrase-twenty' })).result.text, 'raw slow twenty');
  // Six calls at a time.
  const polls = Array.from({ length: 6 }, () => session.call('events', { after: heard.cursor }).catch(error => error)); await sleep(150);
  await refused(session.call('status', {}), 'busy', 429); assert.equal((await other.call('status', {})).computer, 'Studio');

  // Removing a phone ends everything it has open, at once.
  const removedAt = performance.now(); await link.call('remove', { id: phone.deviceId });
  assert((await Promise.all(polls)).every(error => error.code === 'session' && error.status === 401)); assert(performance.now() - removedAt < 2000);
  await refused(session.call('status', {}), 'session', 401); await refused(openSession(phone), 'unpaired', 401);
  assert.deepEqual(state.devices.map(device => device.id), [second.deviceId]);
  // At most eight sessions: the oldest goes.
  const nine = []; for (let i = 0; i < 9; i++) nine.push(await openSession(second));
  await refused(nine[0].call('status', {}), 'session', 401); assert.equal((await nine[1].call('status', {})).ai, true);
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 31 * 60_000 }); await refused(nine[8].call('status', {}), 'session', 401); mock.timers.reset();

  // Away from home, through a tunnel or the account's server.
  await link.call('away', { enabled: true });
  assert.equal(tunnels[0].options.localPort, port); assert.equal(state.away.address, 'https://quiet-sand.trycloudflare.com');
  assert.equal((await openSession(second)).endpoints.at(-1), 'https://quiet-sand.trycloudflare.com');
  const relay = await createRemoteNotesServer({ directory, notes, configuration: { jwks: { keys: [] }, issuer: 'https://accounts.invalid' }, encryptionKey: (await createRemoteKey()).privateKey, link: (request, response) => link.handleRemote(request, response) });
  const through = `http://127.0.0.1:${relay.port}`; assert.equal((await (await fetch(through + '/health')).json()).name, 'LocalFlow Notes'); assert.equal((await (await openSession({ ...second, base: through })).call('status', {})).computer, 'Studio');
  account.remote = { enabled: true, status: 'online', endpoint: 'https://studio.remote.invalid' }; link.notice('account-state', account); await until(() => tunnels[0].closed, 'the own tunnel closes');
  await until(() => state.away.address === 'https://studio.remote.invalid' && state.away.account, 'the account address');
  await link.call('away', { enabled: false }); assert.equal((await fetch(through + '/link/hello')).status, 401); await relay.close();

  // Per address: thirty handshakes a minute.
  let limited; for (let i = 0; i < 31 && !limited; i++) { const answer = await post(base + '/link/session', 'x', { 'x-lf-device': 'nobody' }); if (answer.status === 429) limited = answer; }
  assert.equal(limited.json().code, 'busy');

  // The choice, the phones and the port survive a restart; nothing secret reaches the page's state.
  await link.close(); assert.equal(await fetch(base + '/link/hello').catch(() => 'closed'), 'closed'); assert(!existsSync(temporary));
  link = create(); await link.resume(); assert.equal(JSON.parse(readFileSync(join(directory, 'link', 'config.json'))).port, port);
  assert.equal((await (await openSession(second)).call('status', {})).computer, 'Studio'); assert.equal(state.devices[0].name, 'iPhone');
  await link.call('disable'); assert.equal(state.enabled, false); assert.equal(await fetch(base + '/link/hello').catch(() => 'closed'), 'closed');
  const visible = JSON.stringify(states) + readFileSync(join(directory, 'link', 'config.json'), 'utf8');
  for (const secret of [saved.privateKey, saved.publicKey, code.s, session.session, ...saved.devices.map(device => device.publicKey)]) assert(!visible.includes(secret));
  console.log('LINK_OK: vectors, pairing, sessions, replay, tampering, limits, transcription, uploads, notes, conflict, search, pictures, databases, gardens, news, removal, tunnel, restart');
} finally { mock.timers.reset(); await link?.close(); await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 5 }); }
