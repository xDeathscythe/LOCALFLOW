import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createAccountVault } from '../account/secure-store.mjs';
import { readJsonFile, writeJsonFile } from '../niwa/host/niwa-store.mjs';
import { createKeyPair, ecdh } from './crypto.mjs';

const text = value => value.toString('base64url'), binary = value => Buffer.from(value, 'base64url');
// Switches live in a plain file. The host key and the phones live in the operating system's protected storage.
export function createLinkStore(directory, vault = createAccountVault(directory, undefined, join(directory, 'link', 'phones.json'))) {
  const file = join(directory, 'link', 'config.json');
  let config = { enabled: false, away: false, port: 0, seen: {}, ...readJsonFile(file, {}) }, keys, hostId = '', devices = new Map(), writing = Promise.resolve();
  const persist = () => (writing = vault.write({ privateKey: text(keys.privateKey), publicKey: text(keys.publicKey), devices: [...devices.values()].map(({ id, publicKey, name, platform, pairedAt }) => ({ id, publicKey: text(publicKey), name, platform, pairedAt })) }));
  const ready = device => ({ ...device, shared: ecdh(keys.privateKey, device.publicKey), lastSeen: config.seen[device.id] || device.pairedAt, active: 0 });
  return {
    config: () => config,
    save(patch) { config = { ...config, ...patch }; writeJsonFile(file, config); },
    async load() {
      if (keys) return;
      const saved = await vault.read();
      keys = saved ? { privateKey: binary(saved.privateKey), publicKey: binary(saved.publicKey) } : createKeyPair();
      hostId = createHash('sha256').update(keys.publicKey).digest('base64url').slice(0, 22);
      devices = new Map((saved?.devices || []).map(device => [device.id, ready({ ...device, publicKey: binary(device.publicKey) })]));
      if (!saved) try { await persist(); } catch (error) { keys = undefined; throw error; }
    },
    keys: () => keys, hostId: () => hostId,
    device: id => devices.get(id), devices: () => [...devices.values()],
    add(device) { devices.set(device.id, ready(device)); return persist(); },
    flush: () => writing.catch(() => {}),
    async remove(id) { devices.delete(id); const { [id]: gone, ...seen } = config.seen; this.save({ seen }); await persist(); },
    remember(device) { this.save({ seen: { ...config.seen, [device.id]: device.lastSeen } }); },
  };
}
