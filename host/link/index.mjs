import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { startTunnel } from '../remote/tunnel.mjs';
import { createEvents } from './events.mjs';
import { firewall as systemFirewall } from './firewall.mjs';
import { createLinkHandler } from './http.mjs';
import { homeEndpoints, listen } from './network.mjs';
import { createMeetingUpload } from './meetings.mjs';
import { createOperations } from './operations.mjs';
import { createPairing } from './pairing.mjs';
import { createSessions } from './sessions.mjs';
import { createLinkStore } from './store.mjs';
import { createTranscriber } from './transcribe.mjs';

const PORT = 47811, CONNECTIONS = 64, PER_ADDRESS = 24;
const plain = (value, limit) => typeof value === 'string' ? value.replace(/\p{Cc}/gu, ' ').trim().slice(0, limit) : '';

// docs/link-protocol.md. `account()` is the LocalFlow account's current state, or nothing.
export function createLinkService({ directory, ai, getMeetings, notes, transcription, garden, status, version = '', name = hostname, account = () => null, notify = () => {}, vault, tunnel: openTunnel = startTunnel, firewall = systemFirewall }) {
  const store = createLinkStore(directory, vault), pairing = createPairing(() => emit()), sessions = createSessions(), events = createEvents();
  const meetings = createMeetingUpload(directory, getMeetings);
  const transcriber = createTranscriber({ directory, transcription });
  let server = null, port = 0, phase = 'off', error = '', closed = false, home = [], wall = firewall ? 'unknown' : 'none', codeTimer;
  let tunnel = null, away = { status: 'off', address: '', error: '' }, serial = Promise.resolve();
  const inTurn = work => { const result = serial.then(work); serial = result.catch(() => {}); return result; };

  // Never holds a key, the pairing secret or a session: it goes to the page and to every listener.
  const state = () => ({ enabled: store.config().enabled, status: phase, error, name: name(), address: home[0] || '', pairingUntil: pairing.active()?.expiresAt || null, firewall: wall,
    away: { enabled: store.config().away, ...remoteAddress() }, devices: phase === 'on' ? store.devices().map(({ id, name, platform, pairedAt, lastSeen }) => ({ id, name, platform, pairedAt, lastSeen })).sort((a, b) => b.lastSeen - a.lastSeen) : [] });
  const emit = () => { if (!closed) notify(state()); };
  // With remote notes on, the account already keeps a tunnel open and knows its address; it serves the phone too.
  const shared = () => { const remote = account()?.remote; return remote?.enabled ? remote : null; };
  const remoteAddress = () => {
    const remote = store.config().away && server && shared();
    return remote ? { status: remote.status === 'online' ? 'online' : remote.status === 'error' ? 'error' : 'connecting', address: remote.status === 'online' ? remote.endpoint : '', error: remote.error, account: true } : { ...away, account: false };
  };
  const endpoints = async () => { home = await homeEndpoints(port); const { address } = remoteAddress(); return address ? [...home, address] : home; };
  const describe = async () => ({ endpoints: await endpoints(), computer: { name: name(), platform: process.platform, version } });

  const operations = createOperations({ directory, ai, notes, garden, transcriber, meetings, events,
    status: async () => ({ computer: name(), version, platform: process.platform, ...await status(), endpoints: await endpoints() }) });
  const handle = createLinkHandler({ store, pairing, sessions, session: describe, perform: operations,
    async pair(publicKey, header) {
      const device = { id: randomUUID(), publicKey, name: plain(header.name, 80) || 'Phone', platform: ['ios', 'android'].includes(header.platform) ? header.platform : '', pairedAt: Date.now() };
      // The operating system may take seconds to protect the file; the phone does not wait for it.
      store.add(device).catch(() => { error = 'This phone is connected, but its pairing could not be saved. Pair it again after LocalFlow restarts.'; emit(); });
      emit();
      return { deviceId: device.id, hostId: store.hostId(), name: name(), endpoints: await endpoints() };
    },
    seen(device, save) {
      const before = device.lastSeen; device.lastSeen = Date.now();
      if (save) store.remember(device);
      if (device.lastSeen - before > 30_000) emit();
    } });

  function createListener() {
    const next = createServer({ maxHeaderSize: 8192, headersTimeout: 10_000, requestTimeout: 180_000, keepAliveTimeout: 30_000, connectionsCheckingInterval: 5000 }, (request, response) => void handle(request, response));
    const perAddress = new Map(); next.maxConnections = CONNECTIONS;
    next.on('connection', socket => {
      const address = socket.remoteAddress, count = (perAddress.get(address) || 0) + 1;
      if (count > PER_ADDRESS && address !== '127.0.0.1') { socket.destroy(); return; }
      perAddress.set(address, count);
      socket.once('close', () => { const left = perAddress.get(address) - 1; if (left) perAddress.set(address, left); else perAddress.delete(address); });
    });
    return next;
  }
  async function start() {
    if (server || closed) return;
    phase = 'starting'; error = ''; emit();
    try {
      await store.load();
      const next = createListener(), saved = store.config().port || PORT;
      // The saved port first, more than once: phones remember it, and an earlier LocalFlow may still be closing.
      port = await listen(next, [saved, saved, saved, PORT, 0]);
      next.on('error', failure => { error = failure.message; emit(); });
      server = next; store.save({ enabled: true, port }); home = await homeEndpoints(port); phase = 'on';
    } catch (failure) { phase = 'error'; error = failure.message; }
    emit(); void checkFirewall(); await updateAway();
  }
  async function stop() {
    pairing.cancel(); clearTimeout(codeTimer); sessions.endAll();
    for (const device of store.devices()) transcriber.forget(device.id);
    const previous = server; server = null; phase = 'off'; error = '';
    await updateAway();
    if (previous) await new Promise(resolve => { previous.close(resolve); previous.closeAllConnections(); });
  }
  async function updateAway() {
    const wanted = Boolean(server) && store.config().away && !shared() && !closed;
    if (!wanted && tunnel) { const previous = tunnel; tunnel = null; away = { status: 'off', address: '', error: '' }; await previous.close(); }
    if (wanted && !tunnel) {
      away = { status: 'connecting', address: '', error: '' };
      try {
        tunnel = await openTunnel({ localPort: port, command: account()?.remote?.cloudflaredPath || undefined, publishEndpoint: async address => { away.address = address; },
          changed: ({ status, error }) => { const online = status === 'online'; away = { status: online ? 'online' : 'connecting', address: online ? away.address : '', error }; emit(); } });
      } catch (failure) { away = { status: 'error', address: '', error: failure.message }; }
    }
    emit();
  }
  async function checkFirewall() {
    if (!firewall || !server) return;
    wall = 'checking'; emit();
    try { wall = await firewall.check(port); } catch { wall = 'unknown'; }
    emit();
  }

  const actions = {
    state: async () => { if (server) home = await homeEndpoints(port); },
    enable: () => inTurn(start),
    disable: () => inTurn(async () => { store.save({ enabled: false }); await stop(); }),
    // The only answer that carries the secret. It goes to the page that draws the code.
    async code() {
      if (!server) throw new Error('Turn on Phone first.');
      const { secret, expiresAt } = pairing.create();
      clearTimeout(codeTimer); codeTimer = setTimeout(emit, expiresAt - Date.now() + 100); codeTimer.unref();
      const value = { v: 1, n: name(), h: store.hostId(), k: store.keys().publicKey.toString('base64url'), s: secret.toString('base64url'), e: await endpoints() };
      emit(); return { text: `localflow://pair#${Buffer.from(JSON.stringify(value)).toString('base64url')}`, expiresAt };
    },
    async remove({ id }) { if (!store.device(id)) return; const removed = store.remove(id); sessions.endDevice(id); transcriber.forget(id); meetings.forget(id); emit(); await removed.catch(() => { throw new Error('The phone is disconnected, but the change could not be saved. Remove it again after LocalFlow restarts.'); }); },
    away: ({ enabled }) => { if (typeof enabled !== 'boolean') throw new Error('Choose on or off.'); return inTurn(() => { store.save({ away: enabled }); return updateAway(); }); },
    firewall: () => { void checkFirewall(); }, // Takes seconds; the state says when it is done.
    async allowFirewall() { if (!firewall || !server) return; await firewall.allow(port); await checkFirewall(); },
  };
  return {
    state,
    /** Resumes the saved choice; called when the desktop is ready. */
    resume: () => store.config().enabled ? inTurn(start) : undefined,
    async call(action, value = {}) {
      if (!Object.hasOwn(actions, action)) throw new Error('Unknown phone action.');
      const result = await actions[action](value || {}); if (action === 'code') return result;
      emit(); return state();
    },
    /** Serves /link/* on the account's remote server while "Use away from home" is on. */
    handleRemote(request, response) { if (!server || !store.config().away || !request.url.startsWith('/link/')) return false; void handle(request, response); return true; },
    notice(event, value) {
      if (event === 'niwa-event' && value?.type === 'notes-changed') events.push('notes', value.ids || []);
      else if (event === 'garden-state' && value?.id) events.push('garden', [value.id]);
      else if (event === 'worker-progress' && value) transcriber.progress(value);
      else if (event === 'account-state' && server && store.config().away) void inTurn(updateAway);
    },
    async close() { closed = true; transcriber.close(); await inTurn(stop); await store.flush(); },
  };
}
