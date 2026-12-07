// Loopback sync host, reachable from the account's other devices through the Cloudflare tunnel.
// Pairing, signed requests, WebSocket tickets and sealed frames follow Niwa Code host/niwa-host.mjs;
// streaming follows T3 Code: cursor resume, batches, an ack window and a `synchronized` marker.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, relative, isAbsolute } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { readJsonFile, writeJsonFile } from '../niwa/host/niwa-store.mjs';
import { SYNC_TRANSPORT, deriveKey, open, seal, sealBytes, sha256, signRequest, signaturesMatch, token } from './protocol.mjs';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8' };
const json = (response, status, body) => { response.writeHead(status, { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' }); response.end(JSON.stringify(body)); };
// Tunnel traffic also arrives from 127.0.0.1 (cloudflared runs here), so Cloudflare's headers mark it remote.
export const isLocalRequest = request => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress)
  && !request.headers['cf-connecting-ip'] && !request.headers['cf-ray'] && !request.headers['x-forwarded-for'];
const readBody = async request => {
  const chunks = []; let size = 0;
  for await (const chunk of request) { size += chunk.length; if (size > 64 * 1024) throw new Error('Request too large.'); chunks.push(chunk); }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
};

export function createSyncHost({ dataDir, link, notes, uiRoot, version, onActivity = () => {} }) {
  const sessionFile = join(dataDir, 'sessions.json');
  const sessions = new Map((readJsonFile(sessionFile, []) || []).map(session => [session.id, session]));
  const wsTickets = new Map(), nonces = new Map(), subscribers = new Set();
  const persist = () => writeJsonFile(sessionFile, [...sessions.values()]);
  const createSession = deviceId => {
    const value = token();
    const session = { id: randomBytes(12).toString('base64url'), key: deriveKey(value).toString('hex'), deviceId, createdAt: new Date().toISOString() };
    // One session per peer device; pairing again replaces the old one.
    for (const [id, existing] of sessions) if (existing.deviceId === deviceId) sessions.delete(id);
    sessions.set(session.id, session); persist();
    return { sessionId: session.id, sessionToken: value };
  };
  const authorized = (request, pathname) => {
    const id = String(request.headers['x-localflow-session'] ?? ''), nonce = String(request.headers['x-localflow-nonce'] ?? ''), proof = String(request.headers['x-localflow-proof'] ?? '');
    const issuedAt = Number(nonce.split('.', 1)[0]), session = sessions.get(id);
    if (!session || !Number.isFinite(issuedAt) || Math.abs(Date.now() - issuedAt) > SYNC_TRANSPORT.requestTtlMs) return null;
    const replay = `${id}:${nonce}`;
    if (nonces.has(replay)) return null;
    const key = Buffer.from(session.key, 'hex');
    if (!signaturesMatch(signRequest(key, request.method, pathname, nonce), proof)) return null;
    nonces.set(replay, Date.now() + SYNC_TRANSPORT.requestTtlMs);
    for (const [seen, expiry] of nonces) if (expiry < Date.now()) nonces.delete(seen);
    return { ...session, key };
  };

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (request.method === 'GET' && url.pathname === '/api/status') return json(response, 200, { name: 'LocalFlow', version, runtime: 'ready', environmentId: link.device().deviceId });
      if (request.method === 'POST' && url.pathname === '/api/account/pair') {
        const claims = link.consumeTicket(String((await readBody(request)).ticket || ''));
        if (!claims.deviceId) throw new Error('Invalid device ticket.');
        return json(response, 200, createSession(String(claims.deviceId)));
      }
      if (request.method === 'POST' && url.pathname === '/api/ws-ticket') {
        const session = authorized(request, url.pathname);
        if (!session) return json(response, 401, { error: 'Unauthorized' });
        const value = token();
        wsTickets.set(sha256(value), { expiresAt: Date.now() + SYNC_TRANSPORT.wsTicketMs, key: session.key, deviceId: session.deviceId });
        return json(response, 200, { ticket: value });
      }
      const blob = /^\/api\/sync\/blob\/([a-f0-9]{64})$/.exec(url.pathname);
      if (request.method === 'GET' && blob) {
        const session = authorized(request, url.pathname);
        if (!session) return json(response, 401, { error: 'Unauthorized' });
        const data = await (await notes()).syncBytes(blob[1]);
        if (!data) return json(response, 404, { error: 'Not found' });
        response.writeHead(200, { 'cache-control': 'no-store', 'content-type': 'application/octet-stream' });
        return response.end(sealBytes(session.key, Buffer.from(data)));
      }
      // The account page is served only to this computer's own account window.
      if (request.method === 'GET' && (url.pathname === '/account.html' || url.pathname === '/localflow-logo.png' || url.pathname.startsWith('/assets/'))) {
        if (!isLocalRequest(request)) return json(response, 403, { error: 'Available only on this computer.' });
        const file = normalize(join(uiRoot, url.pathname)), rel = relative(uiRoot, file);
        if (!rel || rel.startsWith('..') || isAbsolute(rel)) return json(response, 404, { error: 'Not found' });
        const data = await readFile(file);
        response.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
        return response.end(data);
      }
      json(response, 404, { error: 'Not found' });
    } catch (error) {
      json(response, error.code === 'ENOENT' ? 404 : 400, { error: error.message });
    }
  });

  const sockets = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: SYNC_TRANSPORT.jsonLimit });
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, 'http://localhost'), digest = sha256(url.searchParams.get('ticket') ?? ''), ticket = wsTickets.get(digest);
    if (url.pathname !== '/api/ws' || !ticket || ticket.expiresAt < Date.now()) return socket.destroy();
    wsTickets.delete(digest);
    sockets.handleUpgrade(request, socket, head, client => serve(client, ticket));
  });

  function serve(client, ticket) {
    const send = frame => { if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(seal(ticket.key, frame))); };
    let subscription = null, reading = false, again = false, timer = null, alive = true;
    const pump = async () => {
      if (!subscription) return;
      if (reading) { again = true; return; }
      reading = true;
      try {
        do {
          again = false;
          while (subscription && subscription.inflight < SYNC_TRANSPORT.ackWindow) {
            const batch = await (await notes()).syncRead({ afterPos: subscription.afterPos, cursors: subscription.cursors, scope: subscription.scope, subscriber: ticket.deviceId });
            subscription.afterPos = batch.lastPos;
            if (batch.events.length) { subscription.inflight++; send({ jsonrpc: '2.0', method: 'sync.batch', params: batch }); onActivity({ type: 'sent', deviceId: ticket.deviceId, events: batch.events.length }); }
            if (batch.done) {
              if (!subscription.synchronized) { subscription.synchronized = true; send({ jsonrpc: '2.0', method: 'sync.synchronized', params: { lastPos: subscription.afterPos } }); }
              break;
            }
          }
        } while (again);
      } catch (error) {
        send({ jsonrpc: '2.0', method: 'sync.error', params: { message: error.message } });
      } finally { reading = false; }
    };
    // Coalesce live appends for 50 ms, like T3's grouped stream updates.
    const schedule = () => { if (!timer) timer = setTimeout(() => { timer = null; void pump(); }, SYNC_TRANSPORT.batchDelayMs); };
    const entry = { schedule, deviceId: ticket.deviceId };
    subscribers.add(entry);
    const heartbeat = setInterval(() => { if (!alive) return client.terminate(); alive = false; client.ping(); }, SYNC_TRANSPORT.serverIdlePingMs);
    client.on('pong', () => { alive = true; });
    client.on('message', async data => {
      alive = true;
      let frame;
      try { frame = open(ticket.key, JSON.parse(data.toString())); } catch { return client.close(1008, 'Invalid encrypted frame'); }
      try {
        if (frame.method === 'sync.subscribe') {
          const self = link.status(), role = frame.params?.role === 'replica' ? 'replica' : 'partial';
          // A replica serves everything it holds; other devices serve only their own stream.
          const scope = role === 'replica' ? (self.syncHere ? 'all' : 'own') : (self.syncHere ? 'owned' : null);
          if (!scope) return send({ jsonrpc: '2.0', id: frame.id, error: { message: 'This computer does not keep synced notes.' } });
          const cursors = Object.fromEntries(Object.entries(frame.params?.cursors || {}).filter(([origin, seq]) => typeof origin === 'string' && Number.isSafeInteger(seq) && seq >= 0));
          const held = Object.keys(await (await notes()).syncCursors({ completeOnly: true }));
          const complete = scope === 'owned' ? [] : scope === 'own' ? [self.environmentId] : [self.environmentId, ...held];
          subscription = { cursors, scope, afterPos: 0, inflight: 0, synchronized: false };
          send({ jsonrpc: '2.0', id: frame.id, result: { scope, complete } });
          return void pump();
        }
        if (frame.method === 'sync.ack' && subscription) {
          subscription.inflight = Math.max(0, subscription.inflight - 1);
          onActivity({ type: 'acked', deviceId: ticket.deviceId });
          return void pump();
        }
      } catch (error) {
        send({ jsonrpc: '2.0', id: frame.id, error: { message: error.message } });
      }
    });
    client.on('close', () => { subscribers.delete(entry); clearInterval(heartbeat); clearTimeout(timer); subscription = null; });
  }

  return {
    server,
    listen(port = 0) {
      return new Promise((resolve, reject) => {
        const attempt = candidate => {
          server.once('error', error => (candidate && error.code === 'EADDRINUSE' ? attempt(0) : reject(error)));
          server.listen(candidate, '127.0.0.1', () => { server.removeAllListeners('error'); resolve(server.address().port); });
        };
        attempt(port);
      });
    },
    // New local or relayed events: wake every connected subscriber.
    appended() { for (const subscriber of subscribers) subscriber.schedule(); },
    subscribers: () => [...subscribers].map(subscriber => subscriber.deviceId),
    close: () => new Promise(resolve => { for (const client of sockets.clients) client.terminate(); server.close(() => resolve()); }),
  };
}
