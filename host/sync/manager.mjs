// Keeps the notes of the owner's computers the same: who is there, what each is missing, and when to look again.
// One connection between two computers serves both directions, so it is enough when one of them can be reached.
import { accountClient } from '../account/connected-notes.mjs';
import { createRemoteKey } from '../remote/envelope.mjs';
import { connectRemoteNotes } from '../remote/client.mjs';
import { checkAddresses, createDirect, homeAddresses } from './direct.mjs';
import { joinSeen } from './fields.mjs';
import { createFileStore } from './files.mjs';

const PROTOCOL = 1, fail = (message, status = 409, code) => { throw Object.assign(new Error(message), { status, code }); }, plain = error => /fetch failed|aborted|timeout|ECONN|ENOTFOUND|EHOST/i.test(`${error.message} ${error.cause?.code || ''}`) ? 'The connection was interrupted.' : error.message;
/** account: { signedIn(), self(), hosts(), token(), origin(), request(path, body), online(), direct: { read, save } }. */
export function createSyncManager({ directory, notes, account, changed = () => {}, fetchImpl = fetch, allowLoopback = false, timing = {} }) {
  const time = { wait: 25_000, settle: 1200, retry: 3000, longest: 60_000, passive: 45_000, ...timing }, files = createFileStore({ directory }), direct = createDirect(account.direct), peers = new Map(), inbound = new Map(), waiters = new Set(), resting = new Set(); let state = null, closed = false, seq = 0, soon = null, networkPort = 0, lease = null, problem = '';
  const call = (method, value) => notes.call(method, value), emit = () => { if (!closed) changed(); };
  const refresh = async () => { state = await call('syncState', {}); if (state.seq !== seq) { seq = state.seq; for (const wake of [...waiters]) wake(); } return state; };
  const active = () => !closed && state?.on && !state.paused && account.signedIn();
  /** Resolves when something changed here, when `other` settles, or after the time. */
  const pause = (ms, other, list = waiters) => new Promise(resolve => { const timer = setTimeout(done, Math.max(0, ms)); function done() { clearTimeout(timer); list.delete(done); resolve(); } list.add(done); other?.then(done, done); });
  /** After an error only the owner or the account can end the pause early, not every letter somebody types. */
  const rest = ms => pause(ms, null, resting), wakeAll = () => { for (const wake of [...waiters, ...resting]) wake(); };

  // ---------- asking another computer ----------
  async function open(peer) {
    const good = peer.link && peer.link.session.expiresAt > Date.now() + 45_000 ? peer.link : null, host = account.hosts().find(entry => entry.id === peer.id), pair = direct.get(peer.id), self = account.self(); if (good && peer.way === 'home') return good; let last;
    // The home network is faster than the tunnel: as soon as both know their addresses, the connection moves there.
    if (state.lan && pair?.secret && pair.port) for (const address of pair.addresses || []) { if (peer.badAddress?.get(address) > Date.now()) continue; try { const keys = await createRemoteKey(); peer.link = await connectRemoteNotes({ endpoint: `http://${address}:${pair.port}`, direct: direct.hello(peer.id, self.hostId, keys.publicKey), clientKey: keys.privateKey, hostKey: host?.encryptionKey || pair.hostKey, fetchImpl, timeout: 2500 }); peer.way = 'home'; return peer.link; } catch (error) { last = error; (peer.badAddress ||= new Map()).set(address, Date.now() + 60_000); } }
    if (good) return good; peer.link = null; if (!host?.online || !host.enabled || !host.endpoint) fail(host ? 'This computer is not online.' : 'This computer is no longer signed in.', 503, 'offline'); if (!account.token()) fail('Sign in again to sync.', 401);
    peer.link = await accountClient({ origin: account.origin(), token: account.token(), fetchImpl, allowLoopback }).connect({ hostId: peer.id, permission: 'write' }).catch(error => { throw last && error.message === 'fetch failed' ? last : error; }); peer.way = 'tunnel'; return peer.link;
  }
  const ask = (peer, operation, value = {}, wait) => talk(peer, `replica-${operation}`, value, wait);
  async function talk(peer, operation, value, wait) {
    // The receipt for what was stored here travels with the next request.
    const sent = operation.startsWith('replica-') && operation !== 'replica-hello' && peer.receipt; if (sent) value = { ...value, peer: state.id, sent };
    for (let attempt = 0; ; attempt++) {
      const link = await open(peer); let result; try { result = await link.request(operation, value, wait ? { wait } : undefined); if (sent && result.status === 200 && peer.receipt === sent) peer.receipt = 0; } catch (error) { peer.link = null; if (error.status === 429 && attempt < 5) { await new Promise(resolve => setTimeout(resolve, Math.min(10_000, (error.retryAfter || 2) * 1000))); continue; } throw error; }
      if (result.status === 401 && attempt < 1) { peer.link = null; continue; } if (result.status !== 200) fail(result.value?.error || 'The other computer did not answer.', result.status); return result.value;
    }
  }
  const identity = () => ({ id: state.id, name: account.self().name, host: account.self().hostId, here: state.here, known: state.known, epoch: state.epoch, protocol: PROTOCOL });
  const network = async (host, claims, offer) => { if (!state.lan || !offer?.secret || !networkPort) return undefined; await direct.remember(host, { secret: offer.secret, ...(claims?.deviceId || offer.deviceId ? { deviceId: claims?.deviceId || offer.deviceId } : {}), addresses: checkAddresses(offer.addresses, allowLoopback), port: Number(offer.port) || 0, name: offer.name, hostKey: account.hosts().find(entry => entry.id === host)?.encryptionKey || direct.get(host)?.hostKey, confirmedAt: Date.now() }); return { secret: offer.secret, deviceId: account.self().deviceId, addresses: allowLoopback ? ['127.0.0.1'] : homeAddresses(), port: networkPort, name: account.self().name }; };
  async function greet(peer) {
    await refresh(); const before = state.id, offer = state.lan && networkPort ? { secret: direct.get(peer.id)?.secret || direct.newSecret(), deviceId: account.self().deviceId, addresses: allowLoopback ? ['127.0.0.1'] : homeAddresses(), port: networkPort, name: account.self().name } : undefined;
    let answer = await ask(peer, 'hello', { ...identity(), direct: offer }); if (answer.clone) { await call('syncRotate', {}); await refresh(); answer = await ask(peer, 'hello', { ...identity(), direct: offer }); }
    const mine = await call('syncHello', { ...answer, name: account.hosts().find(entry => entry.id === peer.id)?.name || answer.name }); if (mine.clone) fail('Both computers carry the same name in the sync. It is being changed.', 409); await refresh(); if (answer.direct && offer) await network(peer.id, null, { ...answer.direct, secret: offer.secret }); if (mine.id !== before) return greet(peer); return Object.assign(peer, { replica: answer.id, keeps: answer.here, known: answer.known, sendFrom: answer.cursor, takeFrom: mine.cursor, theirSeq: answer.seq });
  }
  async function take(peer) {
    let after = peer.takeFrom;
    for (;;) {
      if (!active()) return; const batch = await ask(peer, 'pull', { peer: state.id, known: (await refresh()).known, after }); let result = await call('syncReceive', { peer: peer.replica, batch });
      while (result.need?.length) { const { docs } = await ask(peer, 'docs', { ids: result.need.slice(0, 20) }); result = await call('syncReceiveDocs', { peer: peer.replica, docs }); }
      after = peer.takeFrom = result.cursor; peer.theirSeq = Math.max(peer.theirSeq || 0, batch.next); if (batch.e.length || batch.done) { peer.progress = batch.done ? 0 : (peer.progress || 0) + batch.e.length; emit(); } if (batch.done && !result.retry) { peer.known = joinSeen(peer.known || {}, batch.known); if (result.committed) peer.receipt = batch.next; return; }
    }
  }
  async function give(peer) {
    let after = peer.sendFrom;
    for (;;) {
      if (!active()) return; const batch = await call('syncPull', { peer: peer.replica, known: peer.known, after }); if (batch.done && !batch.e.length && !Object.entries(batch.known).some(([origin, t]) => origin !== state.id && t > (peer.known?.[origin] || 0))) { await call('syncSent', { peer: peer.replica, upto: batch.next }); return; }
      let result = await ask(peer, 'push', { peer: state.id, batch }); while (result.need?.length) { const { docs } = await call('syncDocs', { ids: result.need.slice(0, 20) }); result = await ask(peer, 'push-docs', { peer: state.id, docs }); }
      after = peer.sendFrom = result.cursor; if (batch.done && !result.retry) { if (result.committed) { peer.known = result.known || peer.known; await call('syncSent', { peer: peer.replica, upto: batch.next }); if (result.quiet && result.before <= peer.theirSeq) peer.theirSeq = Math.max(peer.theirSeq, result.seq); peer.lacksFiles = result.files; } return; }
    }
  }
  async function exchangeFiles(peer) {
    if (state.here) for (const { url } of await call('syncFiles', {})) {
      if (!active()) return; try { let offset = 0, etag; for (;;) { const chunk = await ask(peer, 'file', { url, offset, etag }); etag ||= chunk.etag; if (!offset) { const have = await files.have({ url, etag }); if (have > 0 && have < chunk.size) { offset = have; continue; } } const result = await files.write({ url, etag, size: chunk.size, offset: chunk.offset, data: chunk.data }); offset = result.offset; if (result.done) break; } await call('syncFileResult', { url }); }
      catch (error) { if (!error.status || error.status >= 500 || error.status === 401 || error.status === 429) throw error; await call('syncFileResult', { url, error: error.message }); }
    }
    if (peer.keeps) for (const { url } of (await ask(peer, 'files')).files) {
      let chunk; try { chunk = await files.read({ url, offset: 0 }); } catch { continue; } if (!active()) return; let { offset } = await ask(peer, 'file-have', { url, etag: chunk.etag });
      for (;;) { if (offset) chunk = await files.read({ url, offset, etag: chunk.etag }); const result = await ask(peer, 'file-put', { url, etag: chunk.etag, size: chunk.size, offset: chunk.offset, data: chunk.data }); offset = result.offset; if (result.done) break; }
    }
  }
  const set = (peer, status, error = '') => { if (peer.status !== status || peer.error !== error) { peer.status = status; peer.error = error; emit(); } };
  /** Who talks first when both can: the one with the smaller id. The other steps in when it hears nothing. A computer that cannot reach the other one is content with being reached. */
  const passive = peer => { const heard = inbound.get(peer.id); return heard && Date.now() - heard.at < time.passive && !peer.asked && (peer.unreachable || account.self().hostId > peer.id); };
  async function decide() {
    const others = [...peers.values()].filter(peer => peer.replica && ['online', 'syncing'].includes(statusOf(peer))), run = !others.some(peer => peer.replica < state.id); if (lease !== run) { lease = run; await call('syncLease', { run }); }
  }
  async function live(peer) {
    peer.running = true; let failures = 0;
    while (peers.get(peer.id) === peer && !closed) {
      if (!active()) { peer.link = null; set(peer, 'off'); await rest(time.longest); continue; } if (passive(peer)) { set(peer, 'online'); await decide(); await rest(time.passive / 3); continue; }
      try {
        peer.asked = false; if (!peer.link) set(peer, 'connecting'); await greet(peer); set(peer, 'syncing'); if (state.here) await take(peer); if (peer.keeps) await give(peer); await exchangeFiles(peer); failures = 0; peer.unreachable = false; peer.lastSync = Date.now(); peer.progress = 0; set(peer, 'online'); emit(); await decide();
        // Then wait: for the other computer to say that it has something, or for a change here.
        while (active() && peers.get(peer.id) === peer && !peer.asked && !passive(peer)) {
          const before = seq; peer.waiting ||= ask(peer, 'wait', { peer: state.id, seq: peer.theirSeq }, time.wait + 15_000).finally(() => { peer.waiting = null; }); let answer, error; const waiting = peer.waiting.then(value => { answer = value; }, failure => { error = failure; }); await pause(time.wait + 20_000, waiting); if (error) throw error; if (!active() || peer.asked) break;
          if (answer && state.here && answer.seq > (peer.theirSeq || 0)) { set(peer, 'syncing'); await take(peer); peer.theirSeq = Math.max(peer.theirSeq, answer.seq); } if (seq !== before && peer.keeps) await give(peer); if (answer?.files || peer.lacksFiles || state.files) { peer.lacksFiles = 0; await exchangeFiles(peer); } peer.lastSync = Date.now(); set(peer, 'online');
        }
      } catch (error) {
        peer.link = null; peer.unreachable = true; if (closed) return; failures++; const off = error.code === 'offline' || error.status === 503; set(peer, off ? 'offline' : /turned off|paused/.test(error.message) ? 'other-off' : 'error', off ? '' : plain(error)); await refresh().catch(() => {}); await decide().catch(() => {}); await rest(Math.min(time.longest, time.retry * 2 ** Math.min(failures - 1, 5)));
      }
    }
  }

  // ---------- answering another computer ----------
  async function serve(operation, value, { claims, idle, closed: gone }) {
    if (!state) await refresh(); if (!state.on) fail('Sync is turned off on this computer.', 403); if (state.paused) fail('Sync is paused on this computer.', 403); const own = name => { if (inbound.has(name)) inbound.get(name).at = Date.now(); }; if (value.sent) await call('syncSent', { peer: value.peer, upto: value.sent }); if (value.peer && inbound.size) for (const [host, entry] of inbound) if (entry.replica === value.peer) own(host);
    try {
      switch (operation) {
        case 'replica-hello': { if (typeof value.host !== 'string' || !/^[\w-]{8,100}$/.test(value.host)) fail('Invalid computer.', 400); const answer = await call('syncHello', value); if (answer.clone) return answer; await refresh(); inbound.set(value.host, { at: Date.now(), replica: value.id, keeps: value.here }); const peer = peers.get(value.host); if (peer) Object.assign(peer, { replica: value.id, keeps: value.here, status: passive(peer) ? 'online' : peer.status }); await decide(); emit(); return { ...answer, name: account.self().name, direct: await network(value.host, claims, value.direct) }; }
        case 'replica-pull': return await call('syncPull', { peer: value.peer, known: value.known, after: value.after });
        case 'replica-push': return await stored(value.peer, () => call('syncReceive', { peer: value.peer, batch: value.batch }));
        case 'replica-docs': return await call('syncDocs', { ids: value.ids });
        case 'replica-push-docs': return await stored(value.peer, () => call('syncReceiveDocs', { peer: value.peer, docs: value.docs }));
        case 'replica-wait': { await refresh(); const since = () => { const own = quiet.get(value.peer); return own && value.seq >= own.before ? Math.max(value.seq, own.seq) : value.seq; }; if (seq > since()) return { seq }; const until = Date.now() + time.wait; let over = false; gone.then(() => { over = true; }); await idle(async () => { while (!over && !closed && seq <= since() && Date.now() < until && active()) await pause(until - Date.now(), gone); }); if (!active()) fail('Sync is paused on this computer.', 403); return { seq: seq > since() ? seq : value.seq, files: state.files }; }
        case 'replica-files': return { files: state.here ? await call('syncFiles', {}) : [] };
        case 'replica-file': try { return await files.read(value); } catch (error) { return fail(error.status ? error.message : 'This computer does not have the file.', error.status || 404); }
        case 'replica-file-have': return { offset: await files.have(value) };
        case 'replica-file-put': { if (!state.here) fail('This computer does not keep notes from other computers.'); const result = await files.write(value); if (result.done) await call('syncFileResult', { url: value.url }); return result; }
        default: return fail('Unknown sync operation. Update LocalFlow on both computers.', 404);
      }
    } catch (error) { if (error.status) throw error; return fail(error.message, 409); }
  }
  /** What a computer sent itself is no news for it: its next question for news starts after that, unless the merge made something new. */
  const quiet = new Map(); async function stored(replica, work) { const result = await work(); if (!result.committed) return result; const { before } = result; heard(replica); if (!result.wrote) quiet.set(replica, { before: quiet.get(replica)?.seq === before ? quiet.get(replica).before : before, seq: result.seq }); await refresh(); return { ...result, known: state.known, files: state.files, quiet: !result.wrote }; }
  const heard = replica => { for (const peer of peers.values()) if (peer.replica === replica) { peer.lastSync = Date.now(); if (passive(peer)) set(peer, 'online'); emit(); } };

  // ---------- for the account page ----------
  const statusOf = peer => passive(peer) ? 'online' : peer.status;
  /** The account knows other computers now: start with new ones, stop with those that are gone. */
  function update() {
    if (closed) return; const self = account.self(), wanted = new Map(); if (account.signedIn()) { for (const host of account.hosts()) if (host.id !== self.hostId) wanted.set(host.id, host.name); for (const [id, pair] of Object.entries(direct.known())) if (!wanted.has(id) && state?.lan && !account.hosts().length) wanted.set(id, pair.name); }
    for (const id of [...peers.keys()]) if (!wanted.has(id)) peers.delete(id); for (const [id, name] of wanted) { const known = peers.get(id); if (known) { const was = known.online; known.name = name; known.online = Boolean(account.hosts().find(host => host.id === id)?.online); if (known.online && !was) wakeAll(); } else { const peer = { id, name, status: 'connecting', error: '', online: Boolean(account.hosts().find(host => host.id === id)?.online) }; peers.set(id, peer); void live(peer).catch(error => { problem = error.message; }); } } if (!wanted.size && state?.on) void decide().catch(() => {}); emit();
  }
  const browse = async (hostId, operation, value) => { const peer = peers.get(hostId); if (!peer) fail('This computer is no longer signed in.', 404); return talk(peer, operation, value); };
  return {
    serve, update, ready: refresh().then(() => { wakeAll(); emit(); return files.tidy(); }).catch(error => { problem = error.message; }), direct,
    on: () => Boolean(state?.on), lan: () => Boolean(state?.on && state.lan), networkOpened(port) { networkPort = port || 0; wakeAll(); },
    /** Something in the notes changed. Many small changes in a row are sent together. */
    changed() { if (soon || closed) return; soon = setTimeout(() => { soon = null; void refresh().then(emit, () => {}); }, state?.on ? time.settle : 5000); soon.unref?.(); },
    state() { if (!state) return { on: false, here: true, paused: '', lan: false, devices: [], conflicts: 0, files: 0, error: problem }; const stored = new Map(state.peers.map(peer => [peer.id, peer])); return { on: state.on, here: state.here, paused: state.paused, lan: state.lan, conflicts: state.conflicts, files: state.files, error: state.fault ? 'A change could not be prepared for the other computers. LocalFlow tries again with the next change.' : problem, devices: [...peers.values()].map(peer => { const known = stored.get(peer.replica) || state.peers.find(entry => entry.host === peer.id); return { id: peer.id, name: peer.name, online: peer.online || peer.way === 'home', status: state.on && !state.paused ? statusOf(peer) : 'off', error: peer.error, keepsNotes: peer.keeps ?? known?.here ?? null, lastSync: Math.max(peer.lastSync || 0, known?.syncedAt || 0) || null, waiting: known?.waiting ?? null, progress: peer.progress || 0, way: peer.link ? peer.way : null }; }) }; },
    async call(action, value = {}) {
      if (action === 'syncSet') { const { on, here, paused, lan } = value; await call('syncConfigure', { on, here, paused, lan }); await refresh(); if (on === false) lease = null; for (const peer of peers.values()) { peer.link = null; peer.asked = true; } wakeAll(); update(); }
      else if (action === 'syncNow') { if (state?.paused) await call('syncConfigure', { paused: '' }); await refresh(); for (const peer of peers.values()) { peer.asked = true; peer.badAddress = null; } wakeAll(); }
      else if (action === 'syncBrowse') return browse(value.hostId, 'snapshot'); else if (action === 'syncOpen') return browse(value.hostId, 'read', { id: value.id }); else if (action === 'syncDatabase') return browse(value.hostId, 'database', { id: value.id, offset: value.offset });
      else fail('Unknown sync action.', 400); emit(); return null;
    },
    async close() { closed = true; clearTimeout(soon); peers.clear(); wakeAll(); },
  };
}
