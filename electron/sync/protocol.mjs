// Transport primitives adapted from Niwa Code 0.3.x (host/secure-channel.mjs, host/account-ticket.mjs)
// and transfer rules adapted from T3 Code (pingdotgg/t3code, MIT). See THIRD_PARTY_NOTICES.md.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

export const SYNC_TRANSPORT = Object.freeze({
  // Niwa: frames of 1 KB or more are gzip-compressed before AES-256-GCM.
  compressionThreshold: 1024,
  // T3 shell stream: groupedWithin(512, 50 ms); Niwa batches cap decoded bytes per frame.
  batchDelayMs: 50,
  batchMaxEvents: 512,
  batchDecodedBytes: 48_000,
  // T3 RPC flow control: at most four unacknowledged chunks per stream.
  ackWindow: 4,
  // T3 keepalive: server pong after 20 s idle, client drops after 15 s without frames once pinged at 5 s.
  serverIdlePingMs: 20_000,
  clientPingMs: 5_000,
  clientSilenceMs: 15_000,
  // Niwa ticket lifetimes.
  accountTicketMs: 60_000,
  wsTicketMs: 30_000,
  requestTtlMs: 60_000,
  // Bounded payloads; larger blobs are fetched on demand.
  inlineBlobBytes: 256 * 1024,
  maxBlobBytes: 64 * 1024 * 1024,
  jsonLimit: 8 * 1024 * 1024,
});

const CHANNEL_AAD = Buffer.from('localflow-sync-v1');
const COMPRESSED_CHANNEL_AAD = Buffer.from('localflow-sync-v1:gzip');

export const token = () => randomBytes(32).toString('base64url');
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const deriveKey = secret => createHash('sha256').update(String(secret)).digest();
export const signRequest = (key, method, pathname, nonce) => createHmac('sha256', key).update(`${method.toUpperCase()}:${pathname}:${nonce}`).digest('hex');
export const requestNonce = () => `${Date.now()}.${randomBytes(12).toString('base64url')}`;
export const signaturesMatch = (left, right) => {
  const a = Buffer.from(String(left)), b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
};

export function seal(key, value) {
  const iv = randomBytes(12);
  const plaintext = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
  const compressed = plaintext.length >= SYNC_TRANSPORT.compressionThreshold;
  const payload = compressed ? gzipSync(plaintext, { level: 6 }) : plaintext;
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(compressed ? COMPRESSED_CHANNEL_AAD : CHANNEL_AAD);
  const data = Buffer.concat([cipher.update(payload), cipher.final()]);
  return { iv: iv.toString('base64url'), data: data.toString('base64url'), tag: cipher.getAuthTag().toString('base64url'), ...(compressed ? { zip: 'gzip' } : {}) };
}

export function open(key, envelope, parse = true) {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64url'));
  const compressed = envelope.zip === 'gzip';
  decipher.setAAD(compressed ? COMPRESSED_CHANNEL_AAD : CHANNEL_AAD);
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64url'));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64url')), decipher.final()]);
  const value = (compressed ? gunzipSync(plaintext, { maxOutputLength: SYNC_TRANSPORT.maxBlobBytes * 2 }) : plaintext).toString('utf8');
  return parse ? JSON.parse(value) : value;
}

// Binary payloads (uploads, large pages) over HTTP: iv | tag | ciphertext, without base64 or gzip.
const BYTES_AAD = Buffer.from('localflow-sync-v1:bytes');
export function sealBytes(key, data) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(BYTES_AAD);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}
export function openBytes(key, buffer) {
  const decipher = createDecipheriv('aes-256-gcm', key, buffer.subarray(0, 12));
  decipher.setAAD(BYTES_AAD);
  decipher.setAuthTag(buffer.subarray(12, 28));
  return Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]);
}

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const hmac = (secret, payload) => createHmac('sha256', secret).update(payload).digest('base64url');

export function issueAccountTicket(secret, { environmentId, userId, deviceId }, now = Date.now()) {
  const payload = encode({ environmentId, userId, deviceId, nonce: randomBytes(24).toString('base64url'), expiresAt: now + SYNC_TRANSPORT.accountTicketMs });
  return `${payload}.${hmac(secret, payload)}`;
}

export function verifyAccountTicket(secret, ticket, expectedEnvironmentId, now = Date.now()) {
  const [payload, signature, extra] = String(ticket).split('.');
  if (!payload || !signature || extra) throw new Error('Invalid device ticket.');
  if (!signaturesMatch(hmac(secret, payload), signature)) throw new Error('Invalid device ticket.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (claims.environmentId !== expectedEnvironmentId || !claims.userId || !claims.nonce || Number(claims.expiresAt) < now) throw new Error('Expired or invalid device ticket.');
  return claims;
}
