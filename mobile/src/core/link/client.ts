import { cell, type Cell } from '../cell';
import { createLimit } from '../limit';
import type { Platform } from '../platform/types';
import type { LinkState } from '../types';
import { addresses, readCode } from './code';
import { LinkError, isOffline, offline } from './errors';
import { createKeys, decode, ecdh, encode, hkdf, join, open, seal } from './frames';
import { clearText, findComputer, isAway, request } from './request';

export type Pairing = { deviceId: string; hostId: string; hostKey: string; privateKey: string; name: string; endpoints: string[]; last?: string };
type Session = { token: string; key: Uint8Array; base: string; until: number };
export type CallOptions = { hostId?: string; payload?: Uint8Array; timeout?: number; signal?: AbortSignal };
export type Called<T> = { value: T; data: Uint8Array };
export type Link = {
  state: Cell<LinkState>;
  restore(): Promise<void>;
  pair(code: string): Promise<{ computer: string }>;
  unpair(): Promise<void>;
  reconnect(): void;
  /** Resolves when a session is open, rejects with `offline` when the computer does not answer. */
  ready(): Promise<unknown>;
  call<T>(op: string, args?: object, options?: CallOptions): Promise<Called<T>>;
  onOnline(listener: () => void): void;
  onPairing(listener: (pairing: Pairing | null) => void): void;
  pairing(): Pairing | null;
  close(): void;
};

const ATTEMPTS = 3, CALLS = 4, PATIENCE = 15_000, REMOVED = 'This phone was removed on the computer. Pair it again.';
export function createLink(platform: Platform): Link {
  // Until the keychain has answered nobody knows whether this phone is paired.
  const state = cell<LinkState>({ phase: 'connecting' });
  const online: (() => void)[] = [], paired: ((pairing: Pairing | null) => void)[] = [];
  let pairing: Pairing | null = null, shared: Uint8Array | undefined, session: Session | undefined, opening: Promise<Session> | undefined;
  let active = true, failures = 0, timer: ReturnType<typeof setTimeout> | undefined, search: AbortController | undefined, route = new AbortController();

  const keep = async (next: Pairing | null): Promise<void> => {
    if (next?.hostKey !== pairing?.hostKey || next?.privateKey !== pairing?.privateKey) shared = undefined;
    pairing = next; paired.forEach(listener => listener(next));
    await platform.secret.set(next && JSON.stringify(next));
  };
  const secret = (own: Pairing): Uint8Array => shared ??= ecdh(decode(own.privateKey), decode(own.hostKey));
  const forget = async (error?: string): Promise<void> => { session = undefined; clearTimeout(timer); await keep(null); state.set({ phase: 'unpaired', error }); };

  async function openSession(own: Pairing): Promise<Session> {
    search = new AbortController();
    const base = await findComputer(platform, own.endpoints, own.hostId, own.last, search.signal);
    if (!base) throw offline();
    const nonce = platform.random(32), key = hkdf(secret(own), new Uint8Array(32), 'localflow/device/1');
    const body = join(nonce, await seal(platform, key, {}, `session:${own.deviceId}:${encode(nonce)}`));
    const answer = await request(platform, `${base}/link/session`, { method: 'POST', body, timeout: 15_000, headers: { 'content-type': 'application/octet-stream', 'x-lf-device': own.deviceId } });
    if (answer.status !== 200) {
      const { code, error } = clearText(answer.data);
      if (code === 'unpaired') { if (pairing === own) await forget(REMOVED); throw new LinkError('unpaired', REMOVED); }
      throw answer.status === 429 ? new LinkError('busy', error ?? 'The computer is busy. Try again in a minute.') : offline();
    }
    const { header } = await open(platform, key, answer.data, `session-ok:${encode(nonce)}`);
    if (pairing !== own) throw offline();
    const computer = header.computer as { name?: string } | undefined, endpoints = addresses(header.endpoints);
    const next = { ...own, name: computer?.name ?? own.name, last: base, endpoints: endpoints.length ? endpoints : own.endpoints };
    if (JSON.stringify(next) !== JSON.stringify(own)) await keep(next);
    return { token: String(header.session), base, until: Date.now() + Number(header.expiresIn) * 1000 - 60_000, key: hkdf(secret(own), join(nonce, decode(String(header.nonce))), 'localflow/session/1') };
  }

  // Requests on an address that no longer works would otherwise hang until their timeout.
  const leaveRoute = (): void => { const old = route; route = new AbortController(); old.abort(); };
  const lost = (error?: unknown): void => {
    session = undefined; leaveRoute(); if (!pairing) return;
    state.patch({ phase: 'offline', error: error instanceof LinkError && error.code !== 'offline' ? error.message : undefined });
    clearTimeout(timer);
    // 2, 4, 8 … 60 seconds. Returning to the app or a new network starts over at once.
    if (active) timer = setTimeout(() => void ready().catch(() => undefined), Math.min(60_000, 2000 * 2 ** failures++));
  };
  const ready = (): Promise<Session> => {
    if (session && session.until > Date.now()) return Promise.resolve(session);
    if (!pairing) return Promise.reject(new LinkError('unpaired', 'Pair this phone with your computer first.'));
    if (opening) return opening;
    const renewing = Boolean(session); session = undefined; clearTimeout(timer);
    if (!renewing) state.patch({ phase: 'connecting', computer: pairing.name });
    // A search that was replaced by a newer one has no say any more.
    const mine: Promise<Session> = opening = openSession(pairing).then(next => {
      if (opening !== mine) return next;
      session = next; failures = 0;
      state.set({ ...state.get(), phase: 'online', computer: pairing?.name, via: isAway(next.base) ? 'away' : 'home', error: undefined });
      if (!renewing) queueMicrotask(() => online.forEach(listener => listener()));
      return next;
    }, error => { if (opening === mine) lost(error); throw error; }).finally(() => { if (opening === mine) opening = undefined; });
    return mine;
  };
  const reconnect = (): void => { failures = 0; clearTimeout(timer); if (!pairing) return; search?.abort(); session = undefined; opening = undefined; leaveRoute(); void ready().catch(() => undefined); };
  /** Back in the app or on another network: keeps the session and only looks for the best address again. */
  async function wake(): Promise<void> {
    if (!session || !pairing) return reconnect();
    const own = pairing, base = await findComputer(platform, own.endpoints, own.hostId, session.base);
    if (pairing !== own || !session) return;
    if (!base) return reconnect();
    if (base === session.base) return;
    session = { ...session, base }; state.patch({ via: isAway(base) ? 'away' : 'home' }); leaveRoute();
  }

  // The computer takes six calls at a time from one phone; the long poll and the voice keyboard need theirs.
  const turn = createLimit(CALLS);

  async function send<T>(op: string, args: object, { hostId, payload, timeout = 30_000, signal }: CallOptions): Promise<Called<T>> {
    for (let attempt = 1; ; attempt++) {
      const own = await ready(), id = encode(platform.random(12));
      if (hostId && pairing?.hostId !== hostId) throw new LinkError('changed', 'Reconnect to the computer paired when this meeting started.');
      const body = await seal(platform, own.key, { id, op, args }, `call:${own.token}`, payload);
      let answer;
      // A slow uplink gets 25 kB a second.
      try { answer = await request(platform, `${own.base}/link/call`, { method: 'POST', body, signal, route: route.signal, timeout: timeout + body.length / 25, headers: { 'content-type': 'application/octet-stream', 'x-lf-session': own.token } }); }
      catch (error) { if (isOffline(error) && session === own) lost(); throw error; }
      if (answer.status === 200) {
        const { header, payload: data } = await open(platform, own.key, answer.data, `reply:${id}`);
        if (!header.ok) throw new LinkError(String(header.code ?? 'failed'), String(header.error ?? 'The computer could not do this.'));
        return { value: header.value as T, data };
      }
      if (attempt >= ATTEMPTS) throw answer.status === 429 ? new LinkError('busy', 'The computer is busy. Try again in a moment.') : new LinkError('failed', clearText(answer.data).error ?? 'The computer could not do this.');
      if (answer.status === 401) { if (session === own) session = { ...own, until: 0 }; }
      else await new Promise(done => setTimeout(done, Math.min(10, answer.retryAfter || 1) * 1000 * attempt));
    }
  }

  platform.onActive(now => { active = now; if (now) void wake(); else clearTimeout(timer); });
  return {
    state, ready, reconnect,
    async restore() {
      const saved = await platform.secret.get();
      if (!saved) return state.set({ phase: 'unpaired' });
      pairing = JSON.parse(saved) as Pairing; paired.forEach(listener => listener(pairing));
      state.set({ phase: 'connecting', computer: pairing.name }); void ready().catch(() => undefined);
    },
    async pair(text) {
      const code = readCode(text), end = Date.now() + PATIENCE;
      let base = await findComputer(platform, code.endpoints, code.hostId, undefined);
      // The first request makes iOS ask for the local network, and fails until the owner has answered.
      while (!base && Date.now() < end) { await new Promise(done => setTimeout(done, 1000)); base = await findComputer(platform, code.endpoints, code.hostId, undefined); }
      if (!base) throw new LinkError('offline', `${code.name} did not answer. The phone and the computer must be on the same network to pair.`);
      const keys = createKeys(platform.random), own = ecdh(keys.privateKey, decode(code.hostKey)), key = hkdf(own, code.secret, 'localflow/pair/1');
      const answer = await request(platform, `${base}/link/pair`, { method: 'POST', timeout: 20_000, headers: { 'content-type': 'application/octet-stream' }, body: join(keys.publicKey, await seal(platform, key, { name: platform.device.name, platform: platform.device.os }, 'pair')) });
      if (answer.status !== 200) throw new LinkError('code', clearText(answer.data).error ?? 'The code is no longer valid. Show a new one on the computer.');
      const { header } = await open(platform, key, answer.data, 'paired');
      session = undefined; opening = undefined;
      await keep({ deviceId: String(header.deviceId), hostId: code.hostId, hostKey: code.hostKey, privateKey: encode(keys.privateKey), name: String(header.name ?? code.name), endpoints: addresses(header.endpoints).length ? addresses(header.endpoints) : code.endpoints, last: base });
      shared = own;
      await ready().catch(() => undefined); // Paired already; connecting goes on by itself.
      return { computer: pairing?.name ?? code.name };
    },
    unpair: () => forget(),
    call: (op, args = {}, options = {}) => op === 'events' ? send(op, args, options) : turn(() => send(op, args, options)),
    onOnline: listener => void online.push(listener),
    onPairing: listener => void paired.push(listener),
    pairing: () => pairing,
    close() { active = false; pairing = null; session = undefined; clearTimeout(timer); search?.abort(); leaveRoute(); },
  };
}
