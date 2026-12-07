// Outbound connections to the account's other computers. Each connection pairs with a one-minute
// account ticket (Niwa Code), then subscribes from this device's cursors and applies batches in order (T3 Code).
import { WebSocket } from 'ws';
import { SYNC_TRANSPORT, deriveKey, issueAccountTicket, open, openBytes, requestNonce, seal, signRequest } from './protocol.mjs';

export async function signedFetch(endpoint, session, pathname, options = {}) {
  const method = options.method || 'GET', nonce = requestNonce(), key = deriveKey(session.sessionToken);
  const response = await fetch(`${endpoint}${pathname}`, {
    ...options, method, signal: AbortSignal.timeout(options.timeout || 30_000),
    headers: { ...(options.headers || {}), 'x-localflow-session': session.sessionId, 'x-localflow-nonce': nonce, 'x-localflow-proof': signRequest(key, method, pathname, nonce) },
  });
  if (response.status === 401) { const error = new Error('Unauthorized'); error.unauthorized = true; throw error; }
  return response;
}

export function createSyncPeers({ link, notes, onChange = () => {} }) {
  const peers = new Map();
  let userId = '', known = [];
  const self = () => link.status();
  const wanted = environment => {
    const me = self();
    return me.enabled && environment.id !== me.environmentId && Boolean(environment.endpoint && environment.secret) && (me.syncHere || environment.syncHere);
  };
  const publish = () => onChange([...peers.values()].map(({ environment, state, error, lastSyncAt, received }) => ({ id: environment.id, name: environment.name, syncHere: Boolean(environment.syncHere), state, error, lastSyncAt, received })));
  const setState = (peer, state, error = '') => { peer.state = state; peer.error = error; publish(); };

  async function pair(peer) {
    const { environment } = peer, me = self();
    const ticket = issueAccountTicket(environment.secret, { environmentId: environment.id, userId, deviceId: me.environmentId });
    const response = await fetch(`${environment.endpoint}/api/account/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket }), signal: AbortSignal.timeout(20_000) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Pairing failed (${response.status}).`);
    return body;
  }

  async function connect(peer) {
    clearTimeout(peer.timer);
    if (peer.closed) return;
    setState(peer, 'connecting');
    try {
      peer.session ||= await pair(peer);
      let ticketResponse;
      try { ticketResponse = await signedFetch(peer.environment.endpoint, peer.session, '/api/ws-ticket', { method: 'POST' }); }
      catch (error) { if (!error.unauthorized) throw error; peer.session = await pair(peer); ticketResponse = await signedFetch(peer.environment.endpoint, peer.session, '/api/ws-ticket', { method: 'POST' }); }
      const { ticket } = await ticketResponse.json();
      const key = deriveKey(peer.session.sessionToken);
      const socket = new WebSocket(`${peer.environment.endpoint.replace(/^http/, 'ws')}/api/ws?ticket=${encodeURIComponent(ticket)}`, { perMessageDeflate: false, maxPayload: SYNC_TRANSPORT.jsonLimit });
      peer.socket = socket;
      let from = {}, complete = [], queue = Promise.resolve(), lastFrame = Date.now();
      const send = frame => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(seal(key, frame))); };
      const watchdog = setInterval(() => {
        if (Date.now() - lastFrame > SYNC_TRANSPORT.clientSilenceMs + SYNC_TRANSPORT.serverIdlePingMs) socket.terminate();
      }, SYNC_TRANSPORT.clientPingMs);
      socket.on('ping', () => { lastFrame = Date.now(); });
      socket.on('open', async () => {
        peer.attempts = 0;
        from = await (await notes()).syncCursors({ completeOnly: self().syncHere });
        send({ jsonrpc: '2.0', id: 1, method: 'sync.subscribe', params: { cursors: from, role: self().syncHere ? 'replica' : 'partial' } });
      });
      socket.on('message', data => {
        lastFrame = Date.now();
        let frame;
        try { frame = open(key, JSON.parse(data.toString())); } catch { return socket.close(1008, 'Invalid encrypted frame'); }
        // Apply frames strictly in order; the next batch waits until this one is stored and acknowledged.
        queue = queue.then(async () => {
          if (frame.id === 1) {
            if (frame.error) { setState(peer, 'idle', frame.error.message); return socket.close(1000); }
            complete = frame.result.complete; setState(peer, 'syncing');
          } else if (frame.method === 'sync.batch') {
            let result = await (await notes()).syncReceive({ ...frame.params, complete, from });
            if (result.missing.length) {
              for (const hash of result.missing) {
                const response = await signedFetch(peer.environment.endpoint, peer.session, `/api/sync/blob/${hash}`, { timeout: 120_000 });
                if (!response.ok) continue;
                await (await notes()).syncStoreBlob(hash, openBytes(key, Buffer.from(await response.arrayBuffer())));
              }
              result = await (await notes()).syncMaterialize();
            }
            peer.received += frame.params.events.length;
            peer.lastSyncAt = new Date().toISOString();
            send({ jsonrpc: '2.0', method: 'sync.ack', params: { lastPos: frame.params.lastPos } });
            if (result.missing.length) setState(peer, 'syncing', 'Waiting for files from this computer.'); else publish();
          } else if (frame.method === 'sync.synchronized') {
            peer.lastSyncAt = new Date().toISOString(); setState(peer, 'online');
          } else if (frame.method === 'sync.error') {
            setState(peer, 'error', frame.params?.message || 'Sync failed.');
          }
        }).catch(error => { setState(peer, 'error', error.message); socket.close(1011); });
      });
      socket.on('close', () => { clearInterval(watchdog); if (peer.socket === socket) peer.socket = null; retry(peer); });
      socket.on('error', error => { peer.error = error.message; });
    } catch (error) {
      if (error.unauthorized) peer.session = null;
      setState(peer, 'offline', error.message);
      retry(peer);
    }
  }
  // Back off from 1 s to one minute while a computer is off.
  const retry = peer => {
    if (peer.closed) return;
    if (peer.state !== 'idle') setState(peer, 'offline', peer.error);
    clearTimeout(peer.timer);
    peer.timer = setTimeout(() => connect(peer), Math.min(60_000, 1000 * 2 ** Math.min(6, peer.attempts++)));
  };
  const drop = id => { const peer = peers.get(id); if (!peer) return; peer.closed = true; clearTimeout(peer.timer); peer.socket?.terminate(); peers.delete(id); };

  return {
    // The signed-in account page reports the account's computers; reconnect only what changed.
    setEnvironments(environments, owner) {
      if (owner !== userId) { for (const id of [...peers.keys()]) drop(id); userId = owner; }
      known = environments;
      const next = new Map(environments.filter(wanted).map(environment => [environment.id, environment]));
      for (const id of [...peers.keys()]) if (!next.has(id)) drop(id);
      for (const [id, environment] of next) {
        const peer = peers.get(id);
        if (!peer) { const created = { environment, state: 'connecting', error: '', attempts: 0, received: 0, lastSyncAt: null, session: null }; peers.set(id, created); void connect(created); }
        else if (peer.environment.endpoint !== environment.endpoint || peer.environment.secret !== environment.secret || peer.environment.syncHere !== environment.syncHere) {
          const changedHost = peer.environment.endpoint !== environment.endpoint || peer.environment.secret !== environment.secret;
          peer.environment = environment;
          if (changedHost) peer.session = null;
          peer.socket ? peer.socket.terminate() : void connect(peer);
        }
      }
      publish();
    },
    // "Sync notes here" changed: resubscribe everywhere with the new role and cursors.
    restart() {
      const existing = new Set(peers.keys());
      this.setEnvironments(known, userId);
      for (const [id, peer] of peers) if (existing.has(id)) peer.socket ? peer.socket.terminate() : void connect(peer);
    },
    list: () => [...peers.values()],
    close() { for (const id of [...peers.keys()]) drop(id); },
  };
}
