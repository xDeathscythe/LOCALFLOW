import { decodeJwt } from 'jose';
import { openRemote, sealRemote } from './envelope.mjs';

// Uses Web Crypto and accepts a native HTTP transport for mobile WebViews.
/** `ticket` comes from the account service; `direct` opens a session with a computer in the same network that knows this one. */
export async function connectRemoteNotes({ endpoint, ticket, direct, clientKey, hostKey, fetchImpl = fetch, timeout = 30_000 }) {
  const post = async (path, value, wait = 30_000) => {
    const response = await fetchImpl(endpoint + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value), redirect: 'error', signal: AbortSignal.timeout(wait) });
    const body = await response.json();
    if (!body.envelope) throw Object.assign(new Error(body.error || 'Encrypted response is required.'), { status: response.status, retryAfter: Number(response.headers?.get?.('retry-after')) || 0 });
    return openRemote(body.envelope, clientKey);
  };
  const nonce = direct?.nonce || crypto.randomUUID();
  const opened = ticket ? await post('/v1/session', { ticket, envelope: await sealRemote({ nonce, ticketId: decodeJwt(ticket).jti }, hostKey) }, timeout) : await post('/v1/session/direct', { envelope: await sealRemote(direct, hostKey) }, timeout);
  if (opened.requestId !== nonce) throw new Error('The host did not confirm its encryption key.');
  if (opened.status !== 200) throw Object.assign(new Error(opened.value.error), { status: opened.status });
  const session = opened.value;
  return { session, async request(operation, value = {}, { wait = 30_000 } = {}) {
    const id = crypto.randomUUID(), message = { id, token: session.token, operation, value, expiresAt: Date.now() + 60_000, ...(session.compression ? { compression: true } : {}) };
    const result = await post('/v1/notes/request', { envelope: await sealRemote(message, hostKey, { compress: session.compression }) }, wait);
    if (result.requestId !== id) throw new Error('Encrypted response does not match its request.');
    return result;
  } };
}
