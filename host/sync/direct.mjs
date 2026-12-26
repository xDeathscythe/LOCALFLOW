// Two computers that met through the account also find each other in the home network without a tunnel. They share a secret
// that was exchanged inside the encrypted session; messages are encrypted for the same keys as always.
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { hostname, networkInterfaces } from 'node:os';

const DAY = 86_400_000, refuse = message => { throw Object.assign(new Error(message), { status: 401 }); };
const proofOf = (secret, { to, from, nonce, expiresAt, clientKey }) => createHmac('sha256', Buffer.from(secret, 'base64url')).update(JSON.stringify(['localflow-direct', to, from, nonce, expiresAt, clientKey?.n, clientKey?.e])).digest('base64url');
const privateAddress = address => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(address);
/** Where this computer can be reached at home. The name works where the network gives out new addresses. */
export function homeAddresses() {
  const list = Object.values(networkInterfaces()).flat().filter(entry => entry && !entry.internal && (entry.family === 'IPv4' || entry.family === 4) && privateAddress(entry.address)).map(entry => entry.address), name = hostname().replace(/\.local$/i, '');
  return [...new Set([...list, ...(/^[a-z\d-]{1,63}$/i.test(name) ? [`${name}.local`] : [])])].slice(0, 12);
}
export const checkAddresses = (value, allowLoopback = false) => (Array.isArray(value) ? value : []).filter(address => typeof address === 'string' && (privateAddress(address) && /^\d{1,3}(\.\d{1,3}){3}$/.test(address) || /^[a-z\d-]{1,63}\.local$/i.test(address) || (allowLoopback && address === '127.0.0.1'))).slice(0, 12);

/** read and save keep the known computers beside the account credentials, in the protected store of the system. */
export function createDirect({ read, save, now = Date.now }) {
  const used = new Map();
  return {
    known: () => read(), get: host => read()[host] || null,
    async remember(host, value) { const all = read(), next = { ...all[host], ...value }; if (JSON.stringify(all[host]) !== JSON.stringify(next)) await save({ ...all, [host]: next }); return next; },
    async forget(host) { const { [host]: gone, ...rest } = read(); if (gone) await save(rest); },
    newSecret: () => randomBytes(32).toString('base64url'),
    /** What opens a session with `to`. */
    hello(to, from, clientKey) { const secret = read()[to]?.secret; if (!secret) throw new Error('These computers have not met yet.'); const value = { to, from, nonce: randomUUID(), expiresAt: now() + 60_000, clientKey }; return { ...value, proof: proofOf(secret, value) }; },
    async accept(value, self) {
      const pair = typeof value?.from === 'string' ? read()[value.from] : null; if (!pair?.secret || !pair.deviceId || value.to !== self || typeof value.nonce !== 'string' || !/^[\w-]{30,100}$/.test(value.nonce) || !Number.isSafeInteger(value.expiresAt) || value.expiresAt < now() || value.expiresAt > now() + 90_000 || typeof value.proof !== 'string') return null;
      const expected = Buffer.from(proofOf(pair.secret, value)), given = Buffer.from(value.proof); if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
      for (const [nonce, expiry] of used) if (expiry < now()) used.delete(nonce); if (used.has(value.nonce)) return null; used.set(value.nonce, value.expiresAt);
      return { clientKey: value.clientKey, deviceId: pair.deviceId, host: value.from, scope: ['notes:read', 'notes:write'] };
    },
    /** The account service is asked every time. Only while it cannot be reached, a computer it confirmed within the last day may go on. */
    async authorize(claims, ask) {
      const pair = read()[claims.host]; if (!pair || pair.deviceId !== claims.deviceId) refuse('This computer has to connect through the account first.');
      try { await ask(); } catch (error) { if (error.status && error.status < 500) { await this.forget(claims.host); throw error; } if (now() - (pair.confirmedAt || 0) > DAY) refuse('The account service has not confirmed this computer for a day.'); return; }
      if (now() - (pair.confirmedAt || 0) > 600_000) await this.remember(claims.host, { confirmedAt: now() });
    },
  };
}
