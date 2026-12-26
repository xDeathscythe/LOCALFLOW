import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, CryptoDigestAlgorithm, digestStringAsync, getRandomValues } from 'expo-crypto';
import * as Device from 'expo-device';
import { fetch } from 'expo/fetch';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseSync } from 'expo-sqlite';
import { AppState } from 'react-native';
import { setLink } from '../../../modules/localflow-keyboard';
import { microphone, room } from './microphone';
import type { Platform } from './types';

const PAIRING = 'localflow.pairing';
// The pairing stays on this phone: it does not travel in backups to another one.
const PRIVATE = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const keys = new WeakMap<Uint8Array, Promise<AESEncryptionKey>>();
const aes = (key: Uint8Array): Promise<AESEncryptionKey> => {
  const known = keys.get(key) ?? AESEncryptionKey.import(key);
  keys.set(key, known); return known;
};
const folder = (kept: boolean): Directory => {
  const place = new Directory(kept ? Paths.document : Paths.cache, 'localflow');
  if (!place.exists) place.create({ intermediates: true, idempotent: true });
  return place;
};

export const expoPlatform: Platform = {
  device: { name: Device.deviceName ?? Device.modelName ?? 'Phone', os: process.env.EXPO_OS ?? 'android' },
  random: size => getRandomValues(new Uint8Array(size)),
  sha256: text => digestStringAsync(CryptoDigestAlgorithm.SHA256, text),
  async seal(key, plaintext, additionalData) { return await (await aesEncryptAsync(plaintext, await aes(key), { additionalData })).combined() as Uint8Array; },
  async open(key, frame, additionalData) { return aesDecryptAsync(AESSealedData.fromCombined(frame), await aes(key), { additionalData, output: 'bytes' }); },
  secret: {
    get: () => SecureStore.getItemAsync(PAIRING, PRIVATE),
    set: value => value === null ? SecureStore.deleteItemAsync(PAIRING, PRIVATE) : SecureStore.setItemAsync(PAIRING, value, PRIVATE),
  },
  database() {
    const db = openDatabaseSync('localflow.db');
    db.execSync('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;');
    return {
      exec: sql => db.execSync(sql),
      run: (sql, ...values) => void db.runSync(sql, values),
      get: <T>(sql: string, ...values: (string | number | null)[]) => db.getFirstSync<T>(sql, values) ?? undefined,
      all: <T>(sql: string, ...values: (string | number | null)[]) => db.getAllSync<T>(sql, values),
      async runAsync(sql, ...values) { await db.runAsync(sql, values); },
      transaction<T>(work: () => T): T { let result: T | undefined; db.withTransactionSync(() => { result = work(); }); return result as T; },
    };
  },
  async fetch(url, { body, ...options }) {
    const reply = await fetch(url, { ...options, body: body as Uint8Array<ArrayBuffer> | undefined, credentials: 'omit' });
    return { status: reply.status, retryAfter: Number(reply.headers.get('retry-after')) || 0, bytes: () => reply.bytes() };
  },
  files: {
    path: (name, kept) => new File(folder(kept), name).uri,
    exists: uri => new File(uri).exists,
    size: uri => new File(uri).size,
    async read(uri, offset, length) { const handle = new File(uri).open(FileMode.ReadOnly); try { handle.offset = offset; return await handle.readBytes(length); } finally { handle.close(); } },
    append: (uri, data) => new File(uri).write(data, { append: true }),
    copy: (from, to) => new File(from).copy(new File(to), { overwrite: true }),
    move: (from, to) => new File(from).move(new File(to), { overwrite: true }),
    remove(uri) { const file = new File(uri); if (file.exists) file.delete(); },
  },
  microphone, room,
  onActive(listener) {
    let front = AppState.currentState !== 'background';
    AppState.addEventListener('change', state => { const now = state === 'active' || (front && state === 'inactive'); if (now !== front) { front = now; listener(now); } });
    let address = '';
    Network.addNetworkStateListener(({ type, isConnected }) => { const next = `${type}:${isConnected}`; if (next !== address && address && front && isConnected) listener(true); address = next; });
  },
  keyboard: link => void setLink(link).catch(() => undefined),
};
