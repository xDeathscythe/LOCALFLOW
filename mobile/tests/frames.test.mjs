import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import './setup.mjs';
import { createPlatform } from './platform.mjs';
import * as other from '../../tests/link-client.mjs';

const { createKeys, decode, ecdh, encode, hkdf, open, seal } = await import('@/core/link/frames');
const { readCode } = await import('@/core/link/code');
const vectors = JSON.parse(readFileSync(new URL('../../tests/fixtures/link-vectors.json', import.meta.url), 'utf8'));
const folder = mkdtempSync(join(tmpdir(), 'lf-frames-')), platform = createPlatform(folder);

for (let size = 0; size < 70; size++) { const data = platform.random(size); assert.equal(encode(data), other.b64(data)); assert.deepEqual(decode(encode(data)), data); }
const shared = ecdh(decode(vectors.phone.privateKey), decode(vectors.host.publicKey));
assert.equal(encode(shared), vectors.ecdh);

// Every frame in the shared fixtures opens with its key, whatever the fixture is called.
let opened = 0;
const visit = async value => {
  if (!value || typeof value !== 'object') return;
  if (value.frame && value.key && value.aad && value.headerJson) {
    const { header, payload } = await open(platform, decode(value.key), decode(value.frame), value.aad);
    assert.deepEqual(header, JSON.parse(value.headerJson)); assert.equal(encode(payload), value.payload); opened++;
    await assert.rejects(open(platform, decode(value.key), decode(value.frame), `${value.aad}x`));
  }
  for (const child of Object.values(value)) await visit(child);
};
await visit(vectors);
assert.ok(opened >= 4, `${opened} frames`);
assert.equal(encode(hkdf(shared, decode(vectors.secret), 'localflow/pair/1')), vectors.pair.request.key);

const code = readCode(vectors.qr.text);
assert.equal(code.name, vectors.qr.json.n); assert.deepEqual(code.endpoints, vectors.qr.json.e); assert.equal(encode(code.secret), vectors.qr.json.s);
for (const wrong of ['', 'https://example.com', 'localflow://pair#', 'localflow://pair#%%%', `localflow://pair#${other.b64(Buffer.from('{"v":1}'))}`]) assert.throws(() => readCode(wrong), /not a LocalFlow code/);

// Both directions against an implementation that shares no code with this one.
const mine = createKeys(platform.random), theirs = await other.createKeys();
const key = ecdh(mine.privateKey, theirs.publicKey);
assert.deepEqual(key, await other.ecdh(theirs, mine.publicKey));
const payload = platform.random(70_000), read = await other.open(key, await seal(platform, key, { ime: 'Đorđe 書' }, 'call:a', payload), 'call:a');
assert.equal(read.header.ime, 'Đorđe 書'); assert.deepEqual(new Uint8Array(read.payload), payload);
rmSync(folder, { recursive: true });
console.log(`link frames: ${opened} shared fixtures`);
