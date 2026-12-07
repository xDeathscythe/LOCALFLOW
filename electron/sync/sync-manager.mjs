// Account sync for this computer: loopback host, Cloudflare tunnel, account link and peer connections.
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { createAccountLink } from './account-link.mjs';
import { createSyncHost } from './sync-host.mjs';
import { createSyncPeers } from './sync-peers.mjs';
import { cloudflaredExecutable, publicTunnelHealthy, startCloudflareTunnel } from './tunnel.mjs';

export function createSyncManager({ dataDir, resourcesRoot, uiRoot, version, notes, onStatus = () => {}, onPublish = () => {}, tunnel: useTunnel = true }) {
  mkdirSync(dataDir, { recursive: true });
  const link = createAccountLink(dataDir);
  let peerList = [], host = null, localUrl = '', tunnel = null, health = null, running = false, error = '', unsubscribe = null, starting = null;
  const peers = createSyncPeers({ link, notes, onChange: list => { peerList = list; emit(); } });
  const status = () => ({ ...link.status(), localUrl, running, error, peers: peerList });
  const emit = () => onStatus(status());

  async function startHost() {
    if (host) return localUrl;
    host = createSyncHost({ dataDir, link, notes, uiRoot, version, onActivity: () => {} });
    const port = await host.listen(link.device().port);
    if (port !== link.device().port) link.setDevice({ port });
    localUrl = `http://127.0.0.1:${port}`;
    return localUrl;
  }

  async function publicEndpoint() {
    if (process.env.LOCALFLOW_PUBLIC_URL) return process.env.LOCALFLOW_PUBLIC_URL.replace(/\/$/, '');
    if (!useTunnel) return localUrl;
    const id = link.device().deviceId;
    if (tunnel && (tunnel.child.exitCode !== null || tunnel.child.killed || !await publicTunnelHealthy(tunnel.endpoint, id))) { tunnel.child.kill(); tunnel = null; }
    tunnel ||= await startCloudflareTunnel(localUrl, { command: cloudflaredExecutable(resourcesRoot) });
    return tunnel.endpoint;
  }

  // Tunnel addresses change when cloudflared restarts; recheck every 30 s and republish (Niwa Code).
  async function refreshEndpoint() {
    try {
      const endpoint = await publicEndpoint();
      if (endpoint !== link.status().endpoint) { link.update({ endpoint, error: '' }); onPublish(link.environment()); }
      error = '';
    } catch (failure) { error = `Remote access is unavailable: ${failure.message}`; }
    emit();
  }

  async function startSync() {
    if (running) return;
    if (starting) return starting;
    starting = (async () => {
      await startHost();
      const service = await notes();
      await service.syncStart({ file: join(dataDir, 'notes-sync.sqlite'), deviceId: link.device().deviceId });
      unsubscribe = service.onSync(message => { if ('syncAppended' in message) host.appended(); if (message.syncError) { error = message.syncError; emit(); } });
      running = true;
      await refreshEndpoint();
      health = setInterval(refreshEndpoint, 30_000);
    })().finally(() => { starting = null; });
    return starting;
  }

  async function stopSync() {
    clearInterval(health); health = null;
    peers.close(); peerList = [];
    tunnel?.child.kill(); tunnel = null;
    unsubscribe?.(); unsubscribe = null;
    if (running) await (await notes()).syncStop();
    running = false;
  }

  return {
    link, status,
    async start() { await startHost(); if (link.linked()) await startSync(); emit(); return status(); },
    accountUrl: async () => `${await startHost()}/account.html`,
    // Calls from the signed-in account page (Clerk lives there).
    async signedIn({ userId, account }) {
      link.link({ ownerUserId: userId, account });
      await startSync();
      emit();
      return link.environment();
    },
    environment: () => link.environment(),
    setEnvironments(environments, userId) {
      if (!link.linked() || userId !== link.status().ownerUserId) return;
      peers.setEnvironments(environments.filter(environment => environment?.id !== link.device().deviceId), userId);
    },
    async signedOut() { await stopSync(); link.unlink(); emit(); return status(); },
    async setOptions({ name, syncHere }) {
      if (name !== undefined) link.setDevice({ name });
      if (syncHere !== undefined) link.update({ syncHere: Boolean(syncHere) });
      peers.restart();
      onPublish(link.environment());
      emit();
      return status();
    },
    async close() { await stopSync(); await host?.close(); host = null; },
  };
}
