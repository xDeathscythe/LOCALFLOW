import { randomBytes } from 'node:crypto';
import { hkdf } from './crypto.mjs';

const LIFETIME = 30 * 60_000, PER_DEVICE = 8, NONCES = 5000, IDS = 20_000;
export function createSessions() {
  const sessions = new Map(), nonces = new Map();
  const end = session => { sessions.delete(session.token); session.stop.abort(); };
  return {
    open(device, clientNonce) {
      const seen = nonces.get(device.id) || new Set(), text = clientNonce.toString('base64url');
      if (seen.has(text)) return null;
      // A replay of a forgotten nonce gains nothing: the session key also depends on the host's fresh nonce.
      seen.add(text); if (seen.size > NONCES) seen.delete(seen.values().next().value);
      nonces.set(device.id, seen);
      for (const session of sessions.values()) if (session.expiresAt <= Date.now()) end(session);
      const own = [...sessions.values()].filter(session => session.device === device);
      if (own.length >= PER_DEVICE) end(own[0]);
      const nonce = randomBytes(32), token = randomBytes(32).toString('base64url');
      sessions.set(token, { token, device, key: hkdf(device.shared, Buffer.concat([clientNonce, nonce]), 'localflow/session/1'), used: new Set(), expiresAt: Date.now() + LIFETIME, stop: new AbortController() });
      return { session: token, nonce: nonce.toString('base64url'), expiresIn: LIFETIME / 1000 };
    },
    get(token) {
      const session = sessions.get(token);
      if (session && session.expiresAt > Date.now() && session.used.size < IDS) return session;
      if (session) end(session);
    },
    endDevice(id) { nonces.delete(id); for (const session of sessions.values()) if (session.device.id === id) end(session); },
    endAll() { nonces.clear(); for (const session of sessions.values()) end(session); },
  };
}
