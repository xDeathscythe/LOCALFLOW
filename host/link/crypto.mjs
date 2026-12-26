import { createCipheriv, createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';

// docs/link-protocol.md: P-256, HKDF-SHA256, AES-256-GCM.
export const POINT = 65, NONCE = 12, TAG = 16;
export function createKeyPair() {
  const pair = createECDH('prime256v1'); pair.generateKeys();
  return { publicKey: pair.getPublicKey(), privateKey: pair.getPrivateKey() };
}
export function ecdh(privateKey, publicKey) {
  if (publicKey.length !== POINT || publicKey[0] !== 4) throw new Error('An uncompressed P-256 public key is required.');
  const pair = createECDH('prime256v1'); pair.setPrivateKey(privateKey);
  return pair.computeSecret(publicKey); // Refuses points that are not on the curve.
}
export const hkdf = (secret, salt, info) => Buffer.from(hkdfSync('sha256', secret, salt, info, 32));
export function seal(key, header, payload, aad) {
  const json = Buffer.from(JSON.stringify(header)), length = Buffer.alloc(4), nonce = randomBytes(NONCE);
  length.writeUInt32BE(json.length);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG }).setAAD(Buffer.from(aad));
  return Buffer.concat([nonce, cipher.update(length), cipher.update(json), payload ? cipher.update(payload) : Buffer.alloc(0), cipher.final(), cipher.getAuthTag()]);
}
export function open(key, frame, aad) {
  if (frame.length < NONCE + 4 + TAG) throw new Error('The frame is too short.');
  const decipher = createDecipheriv('aes-256-gcm', key, frame.subarray(0, NONCE), { authTagLength: TAG }).setAAD(Buffer.from(aad)).setAuthTag(frame.subarray(-TAG));
  const plaintext = Buffer.concat([decipher.update(frame.subarray(NONCE, -TAG)), decipher.final()]);
  const end = 4 + plaintext.readUInt32BE(0);
  if (end > plaintext.length) throw new Error('The frame header is incomplete.');
  const header = JSON.parse(plaintext.toString('utf8', 4, end));
  if (!header || typeof header !== 'object' || Array.isArray(header)) throw new Error('The frame header must be an object.');
  return { header, payload: plaintext.subarray(end) };
}
