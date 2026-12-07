// Three computers on one account over real HTTP + WebSocket (loopback endpoints instead of the tunnel).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesService } from '../electron/notes-service.mjs';
import { createSyncManager } from '../electron/sync/sync-manager.mjs';

const dir = mkdtempSync(join(tmpdir(), 'localflow-sync-e2e-'));
const computers = [];
const computer = async (name, syncHere = true) => {
  const service = createNotesService(join(dir, name), () => {});
  const manager = createSyncManager({ dataDir: join(dir, name, 'sync'), resourcesRoot: dir, uiRoot: dir, version: 'test', notes: async () => service, tunnel: false });
  await manager.start();
  await manager.signedIn({ userId: 'user_test', account: { name: 'Test' } });
  if (!syncHere) await manager.setOptions({ syncHere: false });
  const result = { name, service, manager };
  computers.push(result);
  return result;
};
// The account page normally reports this list from Clerk metadata.
const announce = () => { const environments = computers.map(item => item.manager.environment()); for (const item of computers) item.manager.setEnvironments(environments, 'user_test'); };
const waitFor = async (check, label, timeout = 15_000) => {
  const started = Date.now();
  for (;;) {
    try { if (await check()) return; } catch { /* not there yet */ }
    if (Date.now() - started > timeout) throw new Error(`Timed out: ${label}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
};
const findNote = async (target, id) => { const walk = items => items.some(item => item.id === id || walk(item.children || [])); return walk((await target.service.list()).items); };

try {
  const home = await computer('home'), office = await computer('office'), laptop = await computer('laptop', false);
  announce();
  const note = await home.service.create({ label: 'Shopping', content: 'Milk' });
  await waitFor(async () => (await office.service.read(note.id)).content === 'Milk', 'office receives the new page');

  const edited = await office.service.read(note.id);
  await office.service.save({ ...edited, content: 'Milk, eggs' });
  await waitFor(async () => (await home.service.read(note.id)).content === 'Milk, eggs', 'home receives the edit');

  // The laptop does not keep notes from other computers, but its own reach both replicas.
  const idea = await laptop.service.create({ label: 'Laptop idea', content: 'Draft' });
  await waitFor(async () => (await home.service.read(idea.id)).content === 'Draft', 'home receives the laptop page');
  await waitFor(async () => (await office.service.read(idea.id)).content === 'Draft', 'office receives the laptop page');
  assert.equal(await findNote(laptop, note.id), false, 'the laptop stores no page from other computers');

  // An edit of the laptop's page on a replica returns to the laptop.
  await home.service.save({ ...(await home.service.read(idea.id)), content: 'Draft, reviewed at home' });
  await waitFor(async () => (await laptop.service.read(idea.id)).content === 'Draft, reviewed at home', 'the laptop receives edits to its own page');

  const peers = home.manager.status().peers;
  assert.deepEqual(peers.map(peer => peer.name).sort(), [laptop.manager.status().name, office.manager.status().name].sort());
  assert(peers.every(peer => peer.state === 'online' || peer.state === 'syncing'), JSON.stringify(peers));
} finally {
  for (const item of computers) { await item.manager.close(); await item.service.close(); }
  rmSync(dir, { recursive: true, force: true });
}
console.log('SYNC_E2E_THREE_COMPUTERS_OVER_HTTP_WS_OK');
