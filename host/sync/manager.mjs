// Keeps the notes of the owner's computers the same: who is there, what each is missing, and when to look again.
// One connection between two computers serves both directions, so it is enough when one of them can be reached.
import { join } from 'node:path';
import { accountClient } from '../account/connected-notes.mjs';
import { createRemoteKey } from '../remote/envelope.mjs';
import { connectRemoteNotes } from '../remote/client.mjs';
import { createAiSync } from './ai.mjs';
import { checkAddresses, createDirect, homeAddresses } from './direct.mjs';
import { joinSeen } from './fields.mjs';
import { createFileStore } from './files.mjs';

const PROTOCOL = 1, MAIN = 'main', AI = 'ai', fail = (message, status = 409, code) => { throw Object.assign(new Error(message), { status, code }); }, plain = error => /fetch failed|aborted|timeout|ECONN|ENOTFOUND|EHOST/i.test(`${error.message} ${error.cause?.code || ''}`) ? 'The connection was interrupted.' : error.message;
/** account: { signedIn(), self(), hosts(), token(), origin(), direct: { read, save } }. `workspaces` is the list of host/notes/workspaces.mjs;
 *  every workspace and the AI entries sync on their own, with their own numbers and their own knowledge, over one connection. */
export function createSyncManager({ directory, notes, workspaces = null, openStore = null, account, changed = () => {}, notifyAi = () => {}, fetchImpl = fetch, allowLoopback = false, timing = {} }) {
  const time = { wait: 25_000, settle: 1200, retry: 3000, longest: 60_000, passive: 45_000, ...timing }, files = createFileStore({ directory }), direct = createDirect(account.direct), peers = new Map(), inbound = new Map(), waiters = new Set(), resting = new Set(), spaces = new Map(); let closed = false, networkPort = 0, problem = '', aiStore = null;
  const emit = () => { if (!closed) changed(); };
  const space = id => { let held = spaces.get(id); if (!held) spaces.set(id, held = { id, state: null, seq: 0, soon: null, lease: null, quiet: new Map(), call: id === MAIN ? (method, value) => notes.call(method, value) : id === AI ? (method, value) => aiStore.call(method, value) : (method, value) => workspaces.within(id, store => store.call(method, value)) }); return held; }, main = space(MAIN);
  const refresh = async (at = main) => { const next = await at.call('syncState', {}); at.state = next; if (next.seq !== at.seq) { at.seq = next.seq; for (const wake of [...waiters]) wake(); } return next; };
  const active = (at = main) => Boolean(!closed && main.state?.on && !main.state.paused && account.signedIn() && at.state?.on && !at.state.paused);
  /** Resolves when something changed here, when `other` settles, or after the time. */
  const pause = (ms, other, list = waiters) => new Promise(resolve => { const timer = setTimeout(done, Math.max(0, ms)); function done() { clearTimeout(timer); list.delete(done); resolve(); } list.add(done); other?.then(done, done); });
  /** After an error only the owner or the account can end the pause early, not every letter somebody types. */
  const rest = ms => pause(ms, null, resting), wakeAll = () => { for (const wake of [...waiters, ...resting]) wake(); };
  const ai = createAiSync({ directory, call: (method, value) => space(AI).call(method, value), computer: () => ({ id: account.self().hostId, name: account.self().name }), notify: notifyAi });

  // ---------- workspaces ----------
  /** Every workspace that is not in the Trash, and the AI entries when their switch is on. New ones follow the settings of the first. */
  let preparing = Promise.resolve(); const prepare = () => { const run = preparing.then(prepareNow, prepareNow); preparing = run.catch(() => {}); return run; };
  async function prepareNow() {
    if (closed) return;
    const { on, here } = await refresh(), wanted = [MAIN, ...(workspaces?.live() || []).map(item => item.id).filter(id => id !== MAIN), ...(main.state.ai && openStore ? [AI] : [])]; if (wanted.includes(AI)) aiStore ||= openStore(join(directory, 'notes', 'ai', 'sync'), change => change.ids?.includes('ai') && void ai.take()?.catch(() => {}));
    for (const id of [...spaces.keys()]) if (!wanted.includes(id)) { spaces.delete(id); for (const peer of peers.values()) peer.at.delete(id); if (id === AI) { ai.close(); const store = aiStore; aiStore = null; await store?.call('syncConfigure', { on: false }).catch(() => {}); await store?.close(); } }
    for (const id of wanted) { if (id === MAIN) continue; const at = space(id); if (!at.state) await refresh(at); if (at.state.on !== on || at.state.here !== here) { await at.call('syncConfigure', { on, here }); await refresh(at); } if (id === AI) { if (on) await ai.start(); else ai.close(); } }
  }
  const offer = () => { const looks = new Map((workspaces?.live() || []).map(item => [item.id, item])); return [...spaces.values()].filter(at => active(at)).map(({ id }) => ({ id, ...(id === MAIN || id === AI ? {} : looks.get(id)) })); };
  /** Workspaces of the other computer that are not here yet are made here, empty, and fill with the sync. */
  async function adopt(list) { if (!workspaces || !main.state.here) return; let added = false; for (const item of (Array.isArray(list) ? list : []).slice(0, 40)) if (item?.id !== MAIN && item?.id !== AI && !spaces.has(item?.id) && await workspaces.adopt(String(item.id), item)) added = true; if (added) await prepare(); }

  // ---------- asking another computer ----------
  async function open(peer) {
    const good = peer.link && peer.link.session.expiresAt > Date.now() + 45_000 ? peer.link : null, host = account.hosts().find(entry => entry.id === peer.id), pair = direct.get(peer.id), self = account.self(); if (good && peer.way === 'home') return good; let last;
    // The home network is faster than the tunnel: as soon as both know their addresses, the connection moves there.
    if (main.state.lan && pair?.secret && pair.port) for (const address of pair.addresses || []) { if (peer.badAddress?.get(address) > Date.now()) continue; try { const keys = await createRemoteKey(); peer.link = await connectRemoteNotes({ endpoint: `http://${address}:${pair.port}`, direct: direct.hello(peer.id, self.hostId, keys.publicKey), clientKey: keys.privateKey, hostKey: host?.encryptionKey || pair.hostKey, fetchImpl, timeout: 2500 }); peer.way = 'home'; return peer.link; } catch (error) { last = error; (peer.badAddress ||= new Map()).set(address, Date.now() + 60_000); } }
    if (good) return good; peer.link = null; if (!host?.online || !host.enabled || !host.endpoint) fail(host ? 'This computer is not online.' : 'This computer is no longer signed in.', 503, 'offline'); if (!account.token()) fail('Sign in again to sync.', 401);
    peer.link = await accountClient({ origin: account.origin(), token: account.token(), fetchImpl, allowLoopback }).connect({ hostId: peer.id, permission: 'write' }).catch(error => { throw last && error.message === 'fetch failed' ? last : error; }); peer.way = 'tunnel'; return peer.link;
  }
  const ask = (peer, at, operation, value = {}) => talk(peer, `replica-${operation}`, { ...value, space: at.id });
  async function talk(peer, operation, value, wait) {
    // The receipt for what was stored here travels with the next request.
    const link = peer.at.get(value.space), sent = operation !== 'replica-hello' && operation !== 'replica-browse' && link?.receipt; if (sent) value = { ...value, peer: space(value.space).state.id, sent };
    for (let attempt = 0; ; attempt++) {
      const connection = await open(peer); let result; try { result = await connection.request(operation, value, wait ? { wait } : undefined); if (sent && result.status === 200 && link.receipt === sent) link.receipt = 0; } catch (error) { peer.link = null; if (error.status === 429 && attempt < 5) { await new Promise(resolve => setTimeout(resolve, Math.min(10_000, (error.retryAfter || 2) * 1000))); continue; } throw error; }
      if (result.status === 401 && attempt < 1) { peer.link = null; continue; } if (result.status !== 200) fail(result.value?.error || 'The other computer did not answer.', result.status); return result.value;
    }
  }
  const identity = at => ({ id: at.state.id, name: account.self().name, host: account.self().hostId, here: main.state.here, known: at.state.known, epoch: at.state.epoch, protocol: PROTOCOL });
  const network = async (host, claims, offered) => { if (!main.state.lan || !offered?.secret || !networkPort) return undefined; await direct.remember(host, { secret: offered.secret, ...(claims?.deviceId || offered.deviceId ? { deviceId: claims?.deviceId || offered.deviceId } : {}), addresses: checkAddresses(offered.addresses, allowLoopback), port: Number(offered.port) || 0, name: offered.name, hostKey: account.hosts().find(entry => entry.id === host)?.encryptionKey || direct.get(host)?.hostKey, confirmedAt: Date.now() }); return { secret: offered.secret, deviceId: account.self().deviceId, addresses: allowLoopback ? ['127.0.0.1'] : homeAddresses(), port: networkPort, name: account.self().name }; };
  /** Which workspaces both have. */
  async function agree(peer) { await prepare(); const { spaces: theirs } = await talk(peer, 'replica-spaces', { space: MAIN, spaces: offer() }); await adopt(theirs); const both = new Set(theirs.map(item => item.id)); peer.offered = offer().map(item => item.id).join(); peer.shared = offer().map(item => item.id).filter(id => both.has(id)); for (const id of [...peer.at.keys()]) if (!peer.shared.includes(id)) peer.at.delete(id); }
  async function greet(peer, at) {
    await refresh(at); const { state } = at, before = state.id, first = at === main, mineToo = first && main.state.lan && networkPort ? { secret: direct.get(peer.id)?.secret || direct.newSecret(), deviceId: account.self().deviceId, addresses: allowLoopback ? ['127.0.0.1'] : homeAddresses(), port: networkPort, name: account.self().name } : undefined;
    let answer = await ask(peer, at, 'hello', { ...identity(at), direct: mineToo }); if (answer.clone) { await at.call('syncRotate', {}); await refresh(at); answer = await ask(peer, at, 'hello', { ...identity(at), direct: mineToo }); }
    const mine = await at.call('syncHello', { ...answer, name: account.hosts().find(entry => entry.id === peer.id)?.name || answer.name }); if (mine.clone) fail('Both computers carry the same name in the sync. It is being changed.', 409); await refresh(at); if (answer.direct && mineToo) await network(peer.id, null, { ...answer.direct, secret: mineToo.secret }); if (mine.id !== before) return greet(peer, at);
    if (first) peer.keeps = answer.here; const link = peer.at.get(at.id) || {}; peer.at.set(at.id, Object.assign(link, { replica: answer.id, known: answer.known, sendFrom: answer.cursor, takeFrom: mine.cursor, theirSeq: answer.seq })); return link;
  }
  async function take(peer, at) {
    const link = peer.at.get(at.id); let after = link.takeFrom;
    for (;;) {
      if (!active(at)) return;
      const { known } = await refresh(at);
      if (!active(at)) return;
      const batch = await ask(peer, at, 'pull', { peer: at.state.id, known, after });
      // A request already on the wire can return edits made after the user paused.
      // Leave the cursor unchanged so Sync now can request them again.
      if (!active(at)) return;
      let result = await at.call('syncReceive', { peer: link.replica, batch });
      while (result.need?.length) {
        if (!active(at)) return;
        const { docs } = await ask(peer, at, 'docs', { ids: result.need.slice(0, 20) });
        if (!active(at)) return;
        result = await at.call('syncReceiveDocs', { peer: link.replica, docs });
      }
      after = link.takeFrom = result.cursor; link.theirSeq = Math.max(link.theirSeq || 0, batch.next); if (batch.e.length || batch.done) { peer.progress = batch.done ? 0 : (peer.progress || 0) + batch.e.length; emit(); } if (batch.done && !result.retry) { link.known = joinSeen(link.known || {}, batch.known); if (result.committed) link.receipt = batch.next; if (result.changed && at !== main && at.id !== AI) await workspaces.synced(at.id); return; }
    }
  }
  async function give(peer, at) {
    const link = peer.at.get(at.id); let after = link.sendFrom; link.gave = at.seq;
    for (;;) {
      if (!active(at)) return; const batch = await at.call('syncPull', { peer: link.replica, known: link.known, after }); if (batch.done && !batch.e.length && !Object.entries(batch.known).some(([origin, t]) => origin !== at.state.id && t > (link.known?.[origin] || 0))) { await at.call('syncSent', { peer: link.replica, upto: batch.next }); return; }
      let result = await ask(peer, at, 'push', { peer: at.state.id, batch }); while (result.need?.length) { const { docs } = await at.call('syncDocs', { ids: result.need.slice(0, 20) }); result = await ask(peer, at, 'push-docs', { peer: at.state.id, docs }); }
      after = link.sendFrom = result.cursor; if (batch.done && !result.retry) { if (result.committed) { link.known = result.known || link.known; await at.call('syncSent', { peer: link.replica, upto: batch.next }); if (result.quiet && result.before <= link.theirSeq) link.theirSeq = Math.max(link.theirSeq, result.seq); link.lacksFiles = result.files; } return; }
    }
  }
  async function exchangeFiles(peer, at) {
    if (main.state.here) for (const { url } of await at.call('syncFiles', {})) {
      if (!active(at)) return; try { let offset = 0, etag; for (;;) { const chunk = await ask(peer, at, 'file', { url, offset, etag }); etag ||= chunk.etag; if (!offset) { const have = await files.have({ url, etag }); if (have > 0 && have < chunk.size) { offset = have; continue; } } const result = await files.write({ url, etag, size: chunk.size, offset: chunk.offset, data: chunk.data }); offset = result.offset; if (result.done) break; } await at.call('syncFileResult', { url }); }
      catch (error) { if (!error.status || error.status >= 500 || error.status === 401 || error.status === 429) throw error; await at.call('syncFileResult', { url, error: error.message }); }
    }
    if (peer.keeps) for (const { url } of (await ask(peer, at, 'files')).files) {
      let chunk; try { chunk = await files.read({ url, offset: 0 }); } catch { continue; } if (!active(at)) return; let { offset } = await ask(peer, at, 'file-have', { url, etag: chunk.etag });
      for (;;) { if (offset) chunk = await files.read({ url, offset, etag: chunk.etag }); const result = await ask(peer, at, 'file-put', { url, etag: chunk.etag, size: chunk.size, offset: chunk.offset, data: chunk.data }); offset = result.offset; if (result.done) break; }
    }
  }
  const set = (peer, status, error = '') => { if (peer.status !== status || peer.error !== error) { peer.status = status; peer.error = error; emit(); } };
  /** Who talks first when both can: the one with the smaller id. The other steps in when it hears nothing. A computer that cannot reach the other one is content with being reached. */
  const passive = peer => { const heard = inbound.get(peer.id); return heard && Date.now() - heard.at < time.passive && !peer.asked && (peer.unreachable || account.self().hostId > peer.id); };
  /** In every workspace one of the connected computers runs what is due. */
  async function decide() {
    const others = [...peers.values()].filter(peer => ['online', 'syncing'].includes(statusOf(peer))); for (const at of spaces.values()) { if (!at.state?.on) continue; const run = !others.some(peer => { const id = peer.at.get(at.id)?.replica; return id && id < at.state.id; }); if (at.lease !== run) { at.lease = run; await at.call('syncLease', { run }); } }
  }
  const shared = peer => peer.shared.map(id => spaces.get(id)).filter(at => at && peer.at.has(at.id) && active(at));
  async function live(peer) {
    peer.running = true; let failures = 0;
    while (peers.get(peer.id) === peer && !closed) {
      if (!active()) { peer.link = null; set(peer, 'off'); await rest(time.longest); continue; } if (passive(peer)) { set(peer, 'online'); await decide(); await rest(time.passive / 3); continue; }
      try {
        peer.asked = false; if (!peer.link) set(peer, 'connecting'); await agree(peer); set(peer, 'syncing');
        for (const id of peer.shared) { const at = spaces.get(id); if (!at) continue; await greet(peer, at); if (main.state.here) await take(peer, at); if (peer.keeps) await give(peer, at); await exchangeFiles(peer, at); }
        failures = 0; peer.unreachable = false; peer.lastSync = Date.now(); peer.progress = 0; set(peer, 'online'); emit(); await decide();
        // Then wait: for the other computer to say that it has something, or for a change here.
        while (active() && peers.get(peer.id) === peer && !peer.asked && !passive(peer) && peer.offered === offer().map(item => item.id).join()) {
          if (!shared(peer).some(at => peer.keeps && at.seq !== peer.at.get(at.id).gave)) {
            peer.waiting ||= (() => { const asked = Object.fromEntries(shared(peer).map(at => { const { theirSeq, receipt } = peer.at.get(at.id); return [at.id, { peer: at.state.id, seq: theirSeq, ...(receipt ? { sent: receipt } : {}) }]; })); return talk(peer, 'replica-wait', { space: MAIN, spaces: asked }, time.wait + 15_000).then(value => { for (const [id, entry] of Object.entries(asked)) { const link = peer.at.get(id); if (link && entry.sent === link.receipt) link.receipt = 0; } return value; }).finally(() => { peer.waiting = null; }); })();
            let answer, error; const waiting = peer.waiting.then(value => { answer = value; }, failure => { error = failure; }); await pause(time.wait + 20_000, waiting); if (error) throw error; if (!active() || peer.asked) break; if (answer && answer.offered !== peer.shared.join() && answer.offered !== peer.answered) { peer.answered = answer.offered; break; }
            for (const at of shared(peer)) { const news = answer?.spaces[at.id], link = peer.at.get(at.id); if (!news) continue; if (main.state.here && news.seq > (link.theirSeq || 0)) { set(peer, 'syncing'); await take(peer, at); link.theirSeq = Math.max(link.theirSeq, news.seq); } if (news.files) link.lacksFiles = news.files; }
          }
          for (const at of shared(peer)) { const link = peer.at.get(at.id); if (peer.keeps && at.seq !== link.gave) await give(peer, at); if (link.lacksFiles || at.state.files) { link.lacksFiles = 0; await exchangeFiles(peer, at); } } peer.lastSync = Date.now(); set(peer, 'online');
        }
      } catch (error) {
        peer.link = null; peer.unreachable = true; if (closed) return; failures++; const off = error.code === 'offline' || error.status === 503; set(peer, off ? 'offline' : /turned off|paused/.test(error.message) ? 'other-off' : 'error', off ? '' : plain(error)); await refresh().catch(() => {}); await decide().catch(() => {}); await rest(Math.min(time.longest, time.retry * 2 ** Math.min(failures - 1, 5)));
      }
    }
  }

  // ---------- answering another computer ----------
  async function serve(operation, value, { claims, idle, closed: gone }) {
    if (!main.state) await prepare(); if (!main.state.on) fail('Sync is turned off on this computer.', 403); if (main.state.paused) fail('Sync is paused on this computer.', 403);
    const at = spaces.get(value.space || MAIN); if (!at || !active(at)) fail('This workspace is not synced on this computer now.', 404); if (value.sent) await at.call('syncSent', { peer: value.peer, upto: value.sent });
    if (value.peer) for (const entry of inbound.values()) if (entry.replicas.has(value.peer)) entry.at = Date.now();
    try {
      switch (operation) {
        case 'replica-spaces': await prepare(); await adopt(value.spaces); return { spaces: offer() };
        case 'replica-hello': {
          if (typeof value.host !== 'string' || !/^[\w-]{8,100}$/.test(value.host)) fail('Invalid computer.', 400); const answer = await at.call('syncHello', value); if (answer.clone) return answer; await refresh(at); const met = inbound.get(value.host) || { replicas: new Set() }; met.replicas.add(value.id); met.at = Date.now(); inbound.set(value.host, met);
          const peer = peers.get(value.host); if (peer) { peer.at.set(at.id, Object.assign(peer.at.get(at.id) || {}, { replica: value.id })); if (at === main) peer.keeps = value.here; if (passive(peer)) peer.status = 'online'; } await decide(); emit(); return { ...answer, here: main.state.here, name: account.self().name, ...(at === main ? { direct: await network(value.host, claims, value.direct) } : {}) };
        }
        case 'replica-pull': return await at.call('syncPull', { peer: value.peer, known: value.known, after: value.after });
        case 'replica-push': return await stored(at, value.peer, () => at.call('syncReceive', { peer: value.peer, batch: value.batch }));
        case 'replica-docs': return await at.call('syncDocs', { ids: value.ids });
        case 'replica-push-docs': return await stored(at, value.peer, () => at.call('syncReceiveDocs', { peer: value.peer, docs: value.docs }));
        case 'replica-wait': {
          const asked = Object.entries(value.spaces || {}).slice(0, 40), known = offer().map(item => item.id).join(); for (const [id, entry] of asked) { const held = spaces.get(id); if (!held) continue; if (entry.sent) { await held.call('syncSent', { peer: entry.peer, upto: entry.sent }); heard(entry.peer); } }
          const since = (held, entry) => { const own = held.quiet.get(entry.peer); return own && entry.seq >= own.before ? Math.max(entry.seq, own.seq) : entry.seq; }, news = () => asked.some(([id, entry]) => spaces.has(id) && spaces.get(id).seq > since(spaces.get(id), entry)) || offer().map(item => item.id).join() !== known;
          const until = Date.now() + time.wait; let over = false; gone.then(() => { over = true; }); if (!news()) await idle(async () => { while (!over && !closed && !news() && Date.now() < until && active()) await pause(until - Date.now(), gone); }); if (!active()) fail('Sync is paused on this computer.', 403);
          const both = new Set(asked.map(([id]) => id)), mine = offer().map(item => item.id); return { offered: mine.length === both.size && mine.every(id => both.has(id)) ? asked.map(([id]) => id).join() : mine.join(), spaces: Object.fromEntries(asked.filter(([id]) => spaces.has(id)).map(([id, entry]) => { const held = spaces.get(id); return [id, { seq: held.seq > since(held, entry) ? held.seq : entry.seq, files: held.state.files }]; })) };
        }
        case 'replica-files': return { files: main.state.here ? await at.call('syncFiles', {}) : [] };
        case 'replica-file': try { return await files.read(value); } catch (error) { return fail(error.status ? error.message : 'This computer does not have the file.', error.status || 404); }
        case 'replica-file-have': return { offset: await files.have(value) };
        case 'replica-file-put': { if (!main.state.here) fail('This computer does not keep notes from other computers.'); const result = await files.write(value); if (result.done) await at.call('syncFileResult', { url: value.url }); return result; }
        case 'replica-browse': { if (at.id === AI) fail('Nothing to read here.', 404); const read = work => at === main ? work(notes) : workspaces.within(at.id, work); if (value.what === 'list') { const { items } = await read(store => store.syncSnapshot()); return { items, workspaces: offer().filter(item => item.id !== AI).map(item => ({ id: item.id, name: item.name || workspaces?.name(item.id) || 'Notes' })) }; } if (value.what === 'page') return await read(store => store.syncRead(value.id)); if (value.what === 'database') return await read(store => store.databasePage({ id: value.id, limit: 100, offset: Math.max(0, Number(value.offset) || 0) })); return fail('Unknown request.', 400); }
        default: return fail('Unknown sync operation. Update LocalFlow on both computers.', 404);
      }
    } catch (error) { if (error.status) throw error; return fail(error.message, 409); }
  }
  /** What a computer sent itself is no news for it: its next question for news starts after that, unless the merge made something new. */
  async function stored(at, replica, work) { const result = await work(); if (!result.committed) return result; const { before } = result; heard(replica); if (!result.wrote) at.quiet.set(replica, { before: at.quiet.get(replica)?.seq === before ? at.quiet.get(replica).before : before, seq: result.seq }); await refresh(at); if (result.changed && at !== main && at.id !== AI) await workspaces.synced(at.id); return { ...result, known: at.state.known, files: at.state.files, quiet: !result.wrote }; }
  const heard = replica => { for (const peer of peers.values()) if ([...peer.at.values()].some(link => link.replica === replica)) { peer.lastSync = Date.now(); if (passive(peer)) set(peer, 'online'); emit(); } };

  // ---------- for the account page ----------
  const statusOf = peer => passive(peer) ? 'online' : peer.status;
  /** The account knows other computers now: start with new ones, stop with those that are gone. */
  function update() {
    if (closed) return; const self = account.self(), wanted = new Map(); if (account.signedIn()) { for (const host of account.hosts()) if (host.id !== self.hostId) wanted.set(host.id, host.name); for (const [id, pair] of Object.entries(direct.known())) if (!wanted.has(id) && main.state?.lan && !account.hosts().length) wanted.set(id, pair.name); }
    for (const id of [...peers.keys()]) if (!wanted.has(id)) peers.delete(id); for (const [id, name] of wanted) { const known = peers.get(id); if (known) { const was = known.online; known.name = name; known.online = Boolean(account.hosts().find(host => host.id === id)?.online); if (known.online && !was) wakeAll(); } else { const peer = { id, name, at: new Map(), shared: [], status: 'connecting', error: '', online: Boolean(account.hosts().find(host => host.id === id)?.online) }; peers.set(id, peer); void live(peer).catch(error => { problem = error.message; }); } } if (!wanted.size && main.state?.on) void decide().catch(() => {}); emit();
  }
  const browse = async (hostId, what, value = {}) => { const peer = peers.get(hostId); if (!peer) fail('This computer is no longer signed in.', 404); return talk(peer, 'replica-browse', { space: value.workspace || MAIN, what, id: value.id, offset: value.offset }); };
  /** Looks at everything again: other workspaces, other settings. */
  const again = async () => { await prepare(); for (const peer of peers.values()) peer.asked = true; wakeAll(); await decide(); };
  if (workspaces) workspaces.watch = (id, change) => { hear(id); if (change?.ids?.includes('workspace') || change?.workspace) list(); };
  let listed = null; const list = () => { listed ||= setTimeout(() => { listed = null; if (closed || !main.state?.on) return; const now = workspaces.live().map(item => item.id).sort().join(), known = [...spaces.keys()].filter(id => id !== AI).sort().join(); if (now !== known) void again().catch(error => { problem = error.message; }); }, 300); listed.unref?.(); };
  /** Something in the notes changed. Many small changes in a row are sent together. */
  function hear(id = MAIN) { const at = spaces.get(id); if (!at || at.soon || closed) return; at.soon = setTimeout(() => { at.soon = null; void refresh(at).then(emit, () => {}); }, main.state?.on ? time.settle : 5000); at.soon.unref?.(); }
  return {
    serve, update, ready: prepare().then(() => { wakeAll(); emit(); return files.tidy(); }).catch(error => { problem = error.message; }), direct,
    on: () => Boolean(main.state?.on), lan: () => Boolean(main.state?.on && main.state.lan), networkOpened(port) { networkPort = port || 0; wakeAll(); }, changed() { if (!workspaces) hear(); },
    /** The workspaces may have changed in the list only (Trash, order). */
    listChanged: () => workspaces && list(),
    state() {
      const { state } = main; if (!state) return { on: false, here: true, paused: '', lan: false, ai: false, workspaces: [], agents: [], devices: [], conflicts: 0, files: 0, error: problem }; const held = [...spaces.values()].filter(at => at.state), stopped = held.find(at => at.state.paused && at !== main), known = new Map(state.peers.map(peer => [peer.host, peer]));
      return { on: state.on, here: state.here, paused: state.paused || stopped?.state.paused || '', ...(stopped && !state.paused && stopped.id !== AI ? { pausedIn: workspaces.name(stopped.id) } : {}), lan: state.lan, ai: Boolean(state.ai), agents: ai.agents(), conflicts: held.reduce((sum, at) => sum + at.state.conflicts, 0), files: held.reduce((sum, at) => sum + at.state.files, 0),
        workspaces: workspaces ? held.filter(at => at.id !== AI).map(at => ({ id: at.id, name: workspaces.name(at.id), conflicts: at.state.conflicts, open: workspaces.active() === at.id })) : [], error: held.some(at => at.state.fault) ? 'A change could not be prepared for the other computers. LocalFlow tries again with the next change.' : problem,
        devices: [...peers.values()].map(peer => { const old = known.get(peer.id); return { id: peer.id, name: peer.name, online: peer.online || peer.way === 'home', status: state.on && !state.paused ? statusOf(peer) : 'off', error: peer.error, keepsNotes: peer.keeps ?? old?.here ?? null, lastSync: Math.max(peer.lastSync || 0, old?.syncedAt || 0) || null, waiting: old?.waiting ?? null, progress: peer.progress || 0, way: peer.link ? peer.way : null }; }) };
    },
    async call(action, value = {}) {
      if (action === 'syncSet') { const { on, here, paused, lan, ai: withAi } = value; await main.call('syncConfigure', { on, here, paused, lan, ai: withAi }); if (paused !== undefined) for (const at of spaces.values()) if (at !== main) await at.call('syncConfigure', { paused: '' }); if (on === false) for (const at of spaces.values()) at.lease = null; for (const at of spaces.values()) await refresh(at); for (const peer of peers.values()) peer.link = null; await again(); update(); }
      else if (action === 'syncNow') { for (const at of spaces.values()) { if (at.state?.paused) await at.call('syncConfigure', { paused: '' }); await refresh(at); } for (const peer of peers.values()) peer.badAddress = null; await again(); }
      else if (action === 'syncAgentHere') { ai.adopt(String(value.id)); await ai.flush(); }
      else if (action === 'syncBrowse') return browse(value.hostId, 'list', value); else if (action === 'syncOpen') return browse(value.hostId, 'page', value); else if (action === 'syncDatabase') return browse(value.hostId, 'database', value);
      else fail('Unknown sync action.', 400); emit(); return null;
    },
    async close() { closed = true; clearTimeout(listed); for (const at of spaces.values()) clearTimeout(at.soon); if (workspaces) workspaces.watch = null; ai.close(); peers.clear(); wakeAll(); await aiStore?.close(); },
  };
}
