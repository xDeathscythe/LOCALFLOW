// The real host of LocalFlow Link on 127.0.0.1 with a pretend speech model and one paired phone, for the Android voice
// keyboard: its JVM tests, and an emulator, where 10.0.2.2 is this computer.
//   node tests/keyboard-host.mjs [--emulator]
// Prints what the app gives the keyboard, then answers each line on stdin: slow <ms> | restart | remove | calls | quit
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createLinkService } from '../host/link/index.mjs';
import { b64, bytes, createKeys, ecdh, hkdf, open, post, readCode, seal } from './link-client.mjs';

// Nothing outside this computer may reach a test.
const listen = Server.prototype.listen;
Server.prototype.listen = function (port, host, ...rest) { return listen.call(this, port, host === '0.0.0.0' ? '127.0.0.1' : host, ...rest); };
const port = await new Promise(resolve => { const probe = createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });

const directory = mkdtempSync(join(tmpdir(), 'localflow-keyboard-'));
mkdirSync(join(directory, 'link')); writeFileSync(join(directory, 'link', 'config.json'), JSON.stringify({ enabled: true, port }));
const sentences = ['Dobar dan, ovo je prva rečenica.', 'A ovo je druga.', 'Treća ide odmah za njom, bez čekanja.', '¿Y esto?', 'And this one is English.'];
const calls = [], running = new Map(); let slow = 150, saved = null, service;
const transcription = {
  isBusy: () => false,
  cancel(id) { running.get(id)?.(Object.assign(new Error('Transcription cancelled'), { code: 'CANCELLED' })); return running.has(id); },
  send(action, { path, options }, id) {
    const sound = readFileSync(path), seconds = (sound.length - 44) / 2 / sound.readUInt32LE(24), text = sentences[calls.length % sentences.length];
    calls.push({ action, seconds, channels: sound.readUInt16LE(22), rate: sound.readUInt32LE(24), language: options.language ?? null, cleanup: options.cleanupLevel });
    return new Promise((resolve, reject) => { running.set(id, reject); setTimeout(() => resolve({ rawText: text, polishedText: '', language: 'sr', duration: seconds, segments: [] }), slow); }).finally(() => running.delete(id));
  },
};
const start = async () => {
  service = createLinkService({ directory, transcription, notes: {}, garden: async () => null, status: async () => ({ speech: { model: 'pretend', language: 'auto', ready: true }, ai: false }), version: '0.4.0', name: () => 'Eventide', firewall: null, vault: { read: async () => saved, write: async value => { saved = value; } } });
  await service.resume(); if (service.state().status !== 'on') throw new Error(service.state().error);
};
await start();

const code = readCode((await service.call('code')).text), keys = await createKeys(), key = await hkdf(await ecdh(keys, bytes(code.k)), bytes(code.s), 'localflow/pair/1');
const response = await post(`http://127.0.0.1:${port}/link/pair`, Buffer.concat([keys.publicKey, await seal(key, { name: 'Test phone', platform: 'android' }, undefined, 'pair')]));
const { header } = await open(key, response.data, 'paired');
const link = JSON.stringify({ deviceId: header.deviceId, hostId: header.hostId, hostKey: code.k, privateKey: keys.d, endpoints: [`http://${process.argv.includes('--emulator') ? '10.0.2.2' : '127.0.0.1'}:${port}`], computer: header.name, language: '', cleanup: 'none' });
console.log(process.argv.includes('--emulator') ? b64(Buffer.from(link)) : link);

const commands = {
  slow: value => { slow = Number(value); }, calls: () => calls,
  async restart() { await service.close(); await start(); }, remove: () => service.call('remove', { id: header.deviceId }).then(() => null),
};
for await (const line of createInterface({ input: process.stdin })) {
  const [name, value] = line.trim().split(' ');
  if (name === 'quit') break;
  console.log(commands[name] ? JSON.stringify(await commands[name](value) ?? 'ok') : 'unknown');
}
await service.close(); rmSync(directory, { recursive: true, force: true }); process.exit(0);
