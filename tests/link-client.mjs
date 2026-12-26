// A LocalFlow Link client written from docs/link-protocol.md alone. It shares no code with host/link
// and uses Web Crypto, so a mistake in the host's frames cannot hide in the tests.
const { subtle } = globalThis.crypto, utf8 = new TextEncoder();
export const b64 = bytes => Buffer.from(bytes).toString('base64url');
export const bytes = text => new Uint8Array(Buffer.from(text, 'base64url'));
const join = (...parts) => new Uint8Array(Buffer.concat(parts.map(part => Buffer.from(part))));
export const random = size => crypto.getRandomValues(new Uint8Array(size));

export async function createKeys() {
  const pair = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { d: (await subtle.exportKey('jwk', pair.privateKey)).d, publicKey: new Uint8Array(await subtle.exportKey('raw', pair.publicKey)) };
}
export async function ecdh({ d, publicKey }, other) {
  const jwk = { kty: 'EC', crv: 'P-256', d, x: b64(publicKey.subarray(1, 33)), y: b64(publicKey.subarray(33)) };
  const own = await subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const peer = await subtle.importKey('raw', other, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: peer }, own, 256));
}
export async function hkdf(ikm, salt, info) {
  const key = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8.encode(info) }, key, 256));
}
export function plaintext(header, payload = new Uint8Array()) {
  const json = utf8.encode(typeof header === 'string' ? header : JSON.stringify(header)), length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, json.length);
  return join(length, json, payload);
}
export async function seal(key, header, payload, aad, nonce = random(12)) {
  const aes = await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  return join(nonce, new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: utf8.encode(aad), tagLength: 128 }, aes, plaintext(header, payload))));
}
export async function open(key, frame, aad) {
  const aes = await subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: frame.subarray(0, 12), additionalData: utf8.encode(aad), tagLength: 128 }, aes, frame.subarray(12)));
  const end = 4 + new DataView(plain.buffer).getUint32(0);
  return { header: JSON.parse(new TextDecoder().decode(plain.subarray(4, end))), payload: plain.subarray(end) };
}

export async function post(url, body, headers = {}) {
  const response = await fetch(url, { method: 'POST', body, headers: { 'content-type': 'application/octet-stream', ...headers } });
  const data = new Uint8Array(await response.arrayBuffer());
  return { status: response.status, data, json: () => JSON.parse(new TextDecoder().decode(data)) };
}
export const readCode = text => { if (!text.startsWith('localflow://pair#')) throw new Error('Not a pairing code.'); return JSON.parse(new TextDecoder().decode(bytes(text.slice(17)))); };
const refused = response => { const { error, code } = response.json(); return Object.assign(new Error(error), { status: response.status, code }); };

export async function pair(code, { name = 'Test phone', platform = 'android', base = code.e[0], secret = bytes(code.s) } = {}) {
  const keys = await createKeys(), shared = await ecdh(keys, bytes(code.k)), key = await hkdf(shared, secret, 'localflow/pair/1');
  const response = await post(base + '/link/pair', join(keys.publicKey, await seal(key, { name, platform }, undefined, 'pair')));
  if (response.status !== 200) throw refused(response);
  return { ...(await open(key, response.data, 'paired')).header, shared, base };
}
export async function sessionRequest(device, clientNonce = random(32)) {
  const key = await hkdf(device.shared, new Uint8Array(32), 'localflow/device/1');
  return { key, clientNonce, body: join(clientNonce, await seal(key, {}, undefined, `session:${device.deviceId}:${b64(clientNonce)}`)) };
}
export async function openSession(device, request) {
  const { key, clientNonce, body } = request || await sessionRequest(device);
  const response = await post(device.base + '/link/session', body, { 'x-lf-device': device.deviceId });
  if (response.status !== 200) throw refused(response);
  const { header } = await open(key, response.data, `session-ok:${b64(clientNonce)}`);
  const sessionKey = await hkdf(device.shared, join(clientNonce, bytes(header.nonce)), 'localflow/session/1');
  const send = async (id, body) => {
    const response = await post(device.base + '/link/call', body, { 'x-lf-session': header.session });
    if (response.status !== 200) throw refused(response);
    return open(sessionKey, response.data, `reply:${id}`);
  };
  const call = async (op, args, payload, id = crypto.randomUUID()) => {
    const { header: reply, payload: data } = await send(id, await seal(sessionKey, { id, op, args }, payload, `call:${header.session}`));
    if (!reply.ok) throw Object.assign(new Error(reply.error), { code: reply.code });
    return data.length ? { value: reply.value, data } : reply.value;
  };
  return { ...header, key: sessionKey, send, call };
}
