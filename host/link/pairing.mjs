import { randomBytes } from 'node:crypto';
import { ecdh, hkdf, open } from './crypto.mjs';
import { linkError } from './errors.mjs';

const LIFETIME = 10 * 60_000, FAILURES = 5;
// One code at a time. A frame that opens proves the phone saw the code, and ends it.
export function createPairing(ended) {
  let code = null;
  const active = () => code && code.expiresAt > Date.now() ? code : null;
  return {
    active,
    create() { code = { secret: randomBytes(32), expiresAt: Date.now() + LIFETIME, failures: 0 }; return code; },
    cancel() { code = null; },
    accept(privateKey, clientKey, frame) {
      const current = active();
      if (!current) throw linkError('code', 'Show a new code on the computer and scan it.', 403);
      try {
        const shared = ecdh(privateKey, clientKey), key = hkdf(shared, current.secret, 'localflow/pair/1');
        const { header } = open(key, frame, 'pair');
        code = null; return { shared, key, header };
      } catch {
        if (++current.failures >= FAILURES) { code = null; ended(); }
        throw linkError('frame', 'This code does not match. Scan the code on the computer again.');
      }
    },
  };
}
