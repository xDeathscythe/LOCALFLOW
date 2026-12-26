import { CompactEncrypt, compactDecrypt, importJWK, generateKeyPair, exportJWK } from 'jose';
import { publicEncryptionKey } from '../account/protocol.mjs';
export { publicEncryptionKey } from '../account/protocol.mjs';
export async function createRemoteKey() {
  const pair = await generateKeyPair('RSA-OAEP-256', { modulusLength: 2048, extractable: true });
  return { publicKey: await exportJWK(pair.publicKey), privateKey: await exportJWK(pair.privateKey) };
}
const limit = 64_000_000;
async function through(stream, bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > limit) { await reader.cancel(); throw new Error('This message is too large.'); } parts.push(value); }
  const result = new Uint8Array(size); let offset = 0; for (const part of parts) { result.set(part, offset); offset += part.length; } return result;
}
/** compress: only for a receiver that said it can read it. Small messages stay as they are. */
export async function sealRemote(value, publicKey, { compress = false } = {}) {
  let bytes = new TextEncoder().encode(JSON.stringify(value)), typ = 'localflow+json'; if (compress && bytes.length > 1024) { bytes = await through(new CompressionStream('gzip'), bytes); typ = 'localflow+gzip'; }
  return new CompactEncrypt(bytes).setProtectedHeader({ alg: 'RSA-OAEP-256', enc: 'A256GCM', typ }).encrypt(await importJWK(publicEncryptionKey(publicKey), 'RSA-OAEP-256'));
}
export async function openRemote(envelope, privateKey) {
  if (typeof envelope !== 'string' || envelope.length > 16_000_000) throw new Error('Invalid encrypted Notes envelope.');
  const result = await compactDecrypt(envelope, await importJWK(privateKey, 'RSA-OAEP-256'), { keyManagementAlgorithms: ['RSA-OAEP-256'], contentEncryptionAlgorithms: ['A256GCM'] });
  if (!['localflow+json', 'localflow+gzip'].includes(result.protectedHeader.typ)) throw new Error('Invalid Notes envelope type.');
  return JSON.parse(new TextDecoder().decode(result.protectedHeader.typ === 'localflow+gzip' ? await through(new DecompressionStream('gzip'), result.plaintext) : result.plaintext));
}
