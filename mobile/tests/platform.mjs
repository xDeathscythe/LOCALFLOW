// The phone's side of the platform, made from Node: a file instead of the keychain, node:sqlite and node:crypto.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** `net.down` cuts the network, `net.lose` lets a request through and drops its answer, `net.route` sends it elsewhere or nowhere. */
export function createPlatform(folder, { net = {}, frames = [] } = {}) {
  mkdirSync(folder, { recursive: true });
  const secret = join(folder, 'secret.json'), wake = [], opened = [];
  const path = uri => fileURLToPath(uri);
  return {
    wake: active => wake.forEach(listener => listener(active)), close: () => opened.forEach(db => db.close()),
    device: { name: 'Test phone', os: 'android' },
    random: size => new Uint8Array(randomBytes(size)),
    sha256: async text => createHash('sha256').update(text).digest('hex'),
    async seal(key, plaintext, aad) {
      const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(aad);
      return new Uint8Array(Buffer.concat([nonce, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]));
    },
    async open(key, frame, aad) {
      const cipher = createDecipheriv('aes-256-gcm', key, frame.subarray(0, 12)).setAAD(aad).setAuthTag(frame.subarray(-16));
      return new Uint8Array(Buffer.concat([cipher.update(frame.subarray(12, -16)), cipher.final()]));
    },
    secret: { get: async () => existsSync(secret) ? readFileSync(secret, 'utf8') : null, set: async value => { if (value === null) rmSync(secret, { force: true }); else writeFileSync(secret, value); } },
    database() {
      const db = new DatabaseSync(join(folder, 'phone.db')); opened.push(db); db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;'); let inside = false;
      return {
        exec: sql => db.exec(sql),
        run: (sql, ...values) => void db.prepare(sql).run(...values),
        get: (sql, ...values) => db.prepare(sql).get(...values),
        all: (sql, ...values) => db.prepare(sql).all(...values),
        async runAsync(sql, ...values) { await new Promise(done => setImmediate(done)); db.prepare(sql).run(...values); },
        transaction(work) {
          if (inside) throw new Error('A transaction inside a transaction.'); // SQLite on the phone refuses it too.
          inside = true; db.exec('BEGIN');
          try { const value = work(); db.exec('COMMIT'); return value; } catch (error) { db.exec('ROLLBACK'); throw error; } finally { inside = false; }
        },
      };
    },
    async fetch(url, options) {
      if (net.down) throw new Error('Network is down.');
      net.calls = (net.calls || 0) + 1;
      const to = net.route ? net.route(url, options) : url; if (!to) throw new Error('No way there.');
      const response = await fetch(to, options);
      const data = new Uint8Array(await response.arrayBuffer());
      if (net.down || net.lose?.(url)) throw new Error('The answer was lost.');
      return { status: response.status, retryAfter: Number(response.headers.get('retry-after')) || 0, bytes: async () => data };
    },
    files: {
      path: (name, kept) => { const place = join(folder, kept ? 'files' : 'cache'); mkdirSync(place, { recursive: true }); return pathToFileURL(join(place, name)).href; },
      exists: uri => existsSync(path(uri)), size: uri => statSync(path(uri)).size,
      async read(uri, offset, length) { const file = openSync(path(uri), 'r'), data = new Uint8Array(length); try { return data.subarray(0, readSync(file, data, 0, length, offset)); } finally { closeSync(file); } },
      append: async (uri, data) => appendFileSync(path(uri), data), copy: async (from, to) => copyFileSync(path(from), path(to)), move: async (from, to) => renameSync(path(from), path(to)),
      remove: uri => rmSync(path(uri), { force: true }),
    },
    room: {
      format: 'wav',
      uri: id => pathToFileURL(join(folder, id + '.wav')).href,
      async start(id) {
        const file = path(this.uri(id));
        let recording = true, blocked = false, seconds = 0;
        writeFileSync(file, Buffer.alloc(44));
        frames.room = duration => {
          if (recording) { appendFileSync(file, Buffer.alloc(duration * 32000, 1)); seconds += duration; }
        };
        frames.interrupt = value => { blocked = value; if (blocked) recording = false; };
        return {
          async reactivate() { if (blocked) throw new Error("Busy"); },
          status: () => ({ recording, seconds, canRecord: true }),
          pause() { recording = false; }, resume() { if (!blocked) recording = true; },
          async stop() { recording = false; },
        };
      },
    },
    async microphone(uri, { samples, lost }) {
      const said = []; let stopped = false;
      frames.say = async data => { for (let at = 0; at < data.length && !stopped; at += 1600) { const part = data.slice(at, at + 1600); said.push(part); samples(part, 16000); await new Promise(done => setTimeout(done, 1)); } };
      frames.lose = lost;
      return { uri, async stop() { stopped = true; const all = said.flatMap(part => [...part]), wav = Buffer.alloc(44 + all.length * 2); wav.write('RIFF', 0); wav.writeUInt32LE(36 + all.length * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(all.length * 2, 40); all.forEach((value, i) => wav.writeInt16LE(Math.round(value * 32767), 44 + i * 2)); writeFileSync(path(uri), wav); } };
    },
    onActive: listener => void wake.push(listener),
    keyboard(link) { this.shared = link; },
  };
}
