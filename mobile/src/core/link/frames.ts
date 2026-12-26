// docs/link-protocol.md: P-256, HKDF-SHA256, AES-256-GCM.
import { p256 } from '@noble/curves/nist.js';
import { hkdf as derive } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import type { Platform } from '../platform/types';

const utf8 = new TextEncoder(), ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function encode(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const value = bytes[i] << 16 | (bytes[i + 1] ?? 0) << 8 | (bytes[i + 2] ?? 0);
    text += ALPHABET[value >> 18] + ALPHABET[value >> 12 & 63] + (i + 1 < bytes.length ? ALPHABET[value >> 6 & 63] : '') + (i + 2 < bytes.length ? ALPHABET[value & 63] : '');
  }
  return text;
}
export function decode(text: string): Uint8Array {
  const bytes = new Uint8Array(Math.floor(text.length * 3 / 4));
  let bits = 0, value = 0, at = 0;
  for (const letter of text) {
    const code = ALPHABET.indexOf(letter); if (code < 0) throw new Error('Not a base64url value.');
    value = value << 6 | code; bits += 6;
    if (bits >= 8) { bits -= 8; bytes[at++] = value >> bits & 255; value &= (1 << bits) - 1; }
  }
  return bytes;
}
export function join(...parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0; for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

export function createKeys(random: Platform['random']): { privateKey: Uint8Array; publicKey: Uint8Array } {
  const privateKey = p256.utils.randomSecretKey(random(48));
  return { privateKey, publicKey: p256.getPublicKey(privateKey, false) };
}
/** The X coordinate of the shared point. Slow on a phone, so callers keep the result. */
export const ecdh = (privateKey: Uint8Array, publicKey: Uint8Array): Uint8Array => p256.getSharedSecret(privateKey, publicKey, true).slice(1);
export const hkdf = (secret: Uint8Array, salt: Uint8Array, info: string): Uint8Array => derive(sha256, secret, salt, utf8.encode(info), 32);

export type Frame = { header: Record<string, unknown>; payload: Uint8Array };
export function seal(platform: Platform, key: Uint8Array, header: object, aad: string, payload: Uint8Array = new Uint8Array()): Promise<Uint8Array> {
  const json = utf8.encode(JSON.stringify(header)), length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, json.length);
  return platform.seal(key, join(length, json, payload), utf8.encode(aad));
}
export async function open(platform: Platform, key: Uint8Array, frame: Uint8Array, aad: string): Promise<Frame> {
  const plain = await platform.open(key, frame, utf8.encode(aad));
  const end = 4 + new DataView(plain.buffer, plain.byteOffset, plain.length).getUint32(0);
  if (end > plain.length) throw new Error('The frame header is incomplete.');
  const header: unknown = JSON.parse(new TextDecoder().decode(plain.subarray(4, end)));
  if (!header || typeof header !== 'object') throw new Error('The frame header must be an object.');
  return { header: header as Record<string, unknown>, payload: plain.subarray(end) };
}
