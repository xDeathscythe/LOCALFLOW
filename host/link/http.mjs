import { sendJson } from '../account/http.mjs';
import { POINT, hkdf, open, seal } from './crypto.mjs';
import { linkError } from './errors.mjs';

const CALL = 26 * 1024 * 1024, HANDSHAKE = 4096, CALLS = 6, A_MINUTE = 30, ALL_A_MINUTE = 300;
const ZERO = Buffer.alloc(32);
async function readBody(request, limit, milliseconds) {
  const large = () => linkError('large', 'The request is too large.', 413);
  if (Number(request.headers['content-length']) > limit) throw large();
  const chunks = [], timer = setTimeout(() => request.destroy(), milliseconds);
  let size = 0;
  try { for await (const chunk of request.iterator({ destroyOnReturn: false })) { size += chunk.length; if (size > limit) throw large(); chunks.push(chunk); } }
  finally { clearTimeout(timer); }
  return Buffer.concat(chunks, size);
}
// Requests from the tunnel arrive from this computer; only then is Cloudflare's address header believed.
const addressOf = request => {
  const address = request.socket.remoteAddress || '';
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address) ? String(request.headers['cf-connecting-ip'] || address).slice(0, 64) : address;
};

export function createLinkHandler({ store, pairing, sessions, pair, session: describe, seen, perform }) {
  let minute = 0, counts = new Map(), total = 0;
  const limit = request => {
    if (Date.now() - minute >= 60_000) { minute = Date.now(); counts = new Map(); total = 0; }
    const address = addressOf(request), count = (counts.get(address) || 0) + 1;
    if (++total > ALL_A_MINUTE || count > A_MINUTE) throw Object.assign(linkError('busy', 'Too many attempts. Try again in a minute.', 429), { retry: 60 });
    counts.set(address, count);
  };
  const reply = (response, frame) => { response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': frame.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); response.end(frame); };

  async function handlePair(request, response) {
    limit(request);
    if (!pairing.active()) throw linkError('code', 'Show a new code on the computer and scan it.', 403);
    const body = await readBody(request, HANDSHAKE, 10_000);
    const { shared, key, header } = pairing.accept(store.keys().privateKey, body.subarray(0, POINT), body.subarray(POINT));
    reply(response, seal(key, await pair(Buffer.from(body.subarray(0, POINT)), header, shared), null, 'paired'));
  }
  async function handleSession(request, response) {
    limit(request);
    const device = store.device(request.headers['x-lf-device']);
    if (!device) throw linkError('unpaired', 'This phone is no longer paired with the computer.', 401);
    const body = await readBody(request, HANDSHAKE, 10_000), nonce = Buffer.from(body.subarray(0, 32)), key = hkdf(device.shared, ZERO, 'localflow/device/1');
    try { open(key, body.subarray(32), `session:${device.id}:${nonce.toString('base64url')}`); }
    catch { throw linkError('frame', 'The request could not be read.'); }
    if (store.device(device.id) !== device) throw linkError('unpaired', 'This phone is no longer paired with the computer.', 401);
    const opened = sessions.open(device, nonce);
    if (!opened) throw linkError('session', 'This session request was already used.', 401);
    seen(device, true);
    reply(response, seal(key, { ...opened, ...await describe() }, null, `session-ok:${nonce.toString('base64url')}`));
  }
  async function handleCall(request, response) {
    const expired = () => linkError('session', 'The session has ended.', 401);
    const session = sessions.get(request.headers['x-lf-session']);
    if (!session) throw expired();
    const { device, key, token } = session;
    // Counted before the body is read, so one phone can never hold more than six bodies in memory.
    if (device.active >= CALLS) throw Object.assign(linkError('busy', 'Too many requests at a time.', 429), { retry: 1 });
    device.active++;
    const closed = new AbortController(); response.once('close', () => closed.abort());
    try {
      const body = await readBody(request, CALL, 170_000);
      let message;
      try { message = open(key, body, `call:${token}`); if (typeof message.header.id !== 'string' || !/^[\w-]{8,100}$/.test(message.header.id)) throw new Error('Invalid id.'); }
      catch { throw linkError('frame', 'The request could not be read.'); }
      const { id, op, args } = message.header;
      let answer, attachment;
      if (session.used.has(id)) answer = { ok: false, error: 'This request was already used.', code: 'duplicate' };
      else {
        session.used.add(id); seen(device);
        ({ answer, attachment } = await perform(op, args, { device, payload: message.payload, signal: AbortSignal.any([session.stop.signal, closed.signal]) }));
      }
      if (session.stop.signal.aborted) throw expired();
      reply(response, seal(key, answer, attachment, `reply:${id}`));
    } finally { device.active--; }
  }

  const routes = new Map([['/link/pair', handlePair], ['/link/session', handleSession], ['/link/call', handleCall]]);
  return async function handle(request, response) {
    try {
      if (request.headers.origin !== undefined) throw linkError('origin', 'Web pages cannot use LocalFlow Link.', 403);
      const path = request.url.split('?')[0];
      if (request.method === 'GET' && path === '/link/hello') { sendJson(response, 200, { name: 'LocalFlow', link: 1, hostId: store.hostId() }); return; }
      const route = request.method === 'POST' && routes.get(path);
      if (!route) throw linkError('unknown', 'Address not found.', 404);
      await route(request, response);
    } catch (error) {
      if (response.headersSent || response.destroyed || request.destroyed && !request.complete) { response.destroy(); return; }
      const known = error.link ? error : linkError('failed', 'The computer could not complete this request.', 500);
      if (known.retry) response.setHeader('retry-after', String(known.retry));
      if (known.code === 'large') { response.setHeader('connection', 'close'); response.once('finish', () => request.destroy()); }
      sendJson(response, known.status, { error: known.message, code: known.code });
    }
  };
}
