// A second computer for tests: the real host with a made-up owner, a table of addresses instead of the tunnel.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccountBroker } from '../services/account/server.mjs';
import { createAccountService } from '../host/account/service.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { createNotesWorkspaces } from '../host/notes/workspaces.mjs';

export const owner = { id: 'user-owner', name: 'Test Owner', email: 'owner@example.invalid' };
/** The account service of the repository on this computer. origin: what the hosts call it. */
export async function openBroker(origin) {
  const directory = mkdtempSync(join(tmpdir(), 'localflow-sync-broker-')), http = await import('node:http'), probe = http.createServer(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve)); const { port } = probe.address(); await new Promise(resolve => probe.close(resolve)); const base = `http://127.0.0.1:${port}`;
  const broker = await createAccountBroker({ directory, origin: origin || base, allowLoopback: !origin, provider: { calendarEnabled: false, async authenticate() { return owner; }, async calendar() { return { items: [] }; } }, publishableKey: 'pk_test_' + Buffer.from('fixture.clerk.accounts.dev$').toString('base64') }); await new Promise(resolve => broker.server.listen(port, '127.0.0.1', resolve));
  /** What the owner does in the browser. */
  const approve = async destination => { const response = await fetch(`${base}/v1/login/complete`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer browser' }, body: JSON.stringify({ requestId: new URL(destination).searchParams.get('request') }) }); await fetch((await response.json()).redirectUri, { redirect: 'manual' }); };
  return { base, origin: origin || base, approve, async close() { broker.server.closeAllConnections?.(); await broker.close(); rmSync(directory, { recursive: true, force: true }); } };
}
export async function openComputer(name, broker, { tunnels = new Map(), home = mkdtempSync(join(tmpdir(), 'localflow-sync-computer-')), timing = { wait: 1500, settle: 60, retry: 150, longest: 1000, passive: 2500 } } = {}) {
  let vault = null, account; const notes = createNotesWorkspaces(home, () => {}, { idle: 1500 }), aiEvents = [], fetchImpl = async (url, options) => { const tunnel = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(url))?.[0]; if (!tunnel) return fetch(url, options); const target = await tunnels.get(tunnel); if (!target) throw new TypeError('fetch failed'); return fetch(String(url).replace(tunnel, `http://127.0.0.1:${target}`), options); };
  account = createAccountService({ directory: home, notes: notes.main, workspaces: notes.workspaces, openStore: (folder, changed) => createNotesService(home, changed, folder), notifyAi: event => aiEvents.push(event), fetchImpl, allowLoopback: true, defaultServiceUrl: broker.origin, syncTiming: timing, vault: { read: async () => vault, write: async value => { vault = value && structuredClone(value); } }, openBrowser: broker.approve,
    tunnelStarter: async ({ localPort, publishEndpoint, changed }) => { const address = `https://${name.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now()}.trycloudflare.com`; tunnels.set(address, localPort); void publishEndpoint(address).then(() => changed({ status: 'online', error: '' }), () => {}); return { online: () => true, close: async () => { tunnels.delete(address); } }; } });
  await account.ready; await account.call('configure', { name }); await account.call('login'); for (let count = 0; !account.state().user && count < 100; count++) await new Promise(resolve => setTimeout(resolve, 50));
  return { name, home, notes, account, aiEvents, workspaces: notes.workspaces, call: (method, value = {}) => notes.call(method, value), async close() { await account.close(); await notes.close(); rmSync(home, { recursive: true, force: true }); } };
}
