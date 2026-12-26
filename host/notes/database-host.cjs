// Works off what databases cannot do inside the notes worker: the clock for repeating templates, schedules and sprints, and webhooks.
// Effects for the interface (notices, confetti, mail, pages to open) go out as the host event 'notes-effects'.
const dns = require('node:dns').promises, http = require('node:http'), https = require('node:https'), net = require('node:net');

const blocked = new net.BlockList();
for (const [address, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(address, bits, 'ipv4');
for (const [address, bits] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]]) blocked.addSubnet(address, bits, 'ipv6');
/** Addresses of this computer, the home network and other places a web address must not lead to by surprise. */
function privateAddress(address) {
  const mapped = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([\da-f]{1,4}):([\da-f]{1,4}))$/i.exec(address);
  if (mapped) return privateAddress(mapped[1] || [parseInt(mapped[2], 16) >> 8, parseInt(mapped[2], 16) & 255, parseInt(mapped[3], 16) >> 8, parseInt(mapped[3], 16) & 255].join('.'));
  const family = net.isIP(address); return !family || blocked.check(address, family === 6 ? 'ipv6' : 'ipv4');
}
/** Sends one webhook. `typed` means the address stands in the action exactly as the user wrote it: only then a private one is allowed. */
async function sendWebhook({ url, headers = [], body, typed = false }, { lookup = dns.lookup, timeout = 15000 } = {}) {
  const target = new URL(url), host = target.hostname.replace(/^\[|\]$/g, ''); if (!['http:', 'https:'].includes(target.protocol)) throw new Error('A webhook needs an http or https address.');
  const named = net.isIP(host) !== 0 || /(^|\.)localhost\.?$/i.test(host), addresses = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await lookup(host, { all: true, verbatim: true }).catch(() => { throw new Error(`${host} was not found.`); });
  if (!(typed && named) && addresses.some(entry => privateAddress(entry.address))) throw new Error(`${host} leads to a private network address. Enter the address itself if you want that.`);
  const data = Buffer.from(JSON.stringify(body)), entry = addresses[0];
  // Connect to the address that was checked, not to a second answer of the name server.
  const pinned = (_, options, callback) => options?.all ? callback(null, [entry]) : callback(null, entry.address, entry.family);
  const own = Object.fromEntries(headers.filter(header => !/^(host|content-length|connection|transfer-encoding)$/i.test(header.name)).map(header => [header.name, header.value]));
  if (!Object.keys(own).some(name => name.toLowerCase() === 'content-type')) own['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    let timer; const done = (settle, value) => { clearTimeout(timer); settle(value); };
    const request = (target.protocol === 'https:' ? https : http).request(target, { method: 'POST', lookup: pinned, agent: false, headers: { ...own, 'User-Agent': 'LocalFlow', 'Content-Length': data.length } }, response => {
      response.resume(); const status = response.statusCode;
      if (status >= 200 && status < 300) done(resolve, status); else done(reject, new Error(status >= 300 && status < 400 ? `The webhook address moved to ${String(response.headers.location || 'another address').slice(0, 200)}.` : `The webhook answered with status ${status}.`));
    });
    timer = setTimeout(() => request.destroy(new Error('The webhook did not answer in time.')), timeout);
    request.on('error', error => done(reject, error)); request.end(data);
  });
}

/** `deliver` sends the Slack messages and mails of automations and buttons (host/notes/connect/connect-host.cjs). */
function createDatabaseHost({ getNotes, notify, report }, { interval = 30000, send = sendWebhook, deliver = () => Promise.reject(new Error('Connections are not available.')) } = {}) {
  let timer, stopped = false, running = null, again = false, failed = '';
  const show = (value, effects) => { if (effects.length) notify('notes-effects', { ...(value.databaseId ? { databaseId: value.databaseId } : {}), ...(value.automation ? { automation: value.automation } : {}), effects }); };
  async function work() {
    const notes = await getNotes(), { effects } = await notes.call('databaseTick', {}), groups = new Map(), hooks = [];
    for (const entry of effects) { if (['webhook', 'slack', 'mail-send'].includes(entry.effect.type)) { hooks.push(entry.effect); continue; } const key = `${entry.databaseId}\n${entry.automation}`; if (!groups.has(key)) groups.set(key, { ...entry, list: [] }); groups.get(key).list.push(entry.effect); }
    for (const group of groups.values()) show(group, group.list);
    // One after the other per address keeps the order the user expects; different addresses do not wait.
    const queues = new Map(); for (const hook of hooks) { const origin = hook.type === 'webhook' ? new URL(hook.url).origin : hook.type; if (!queues.has(origin)) queues.set(origin, []); queues.get(origin).push(hook); }
    void Promise.all([...queues.values()].map(async list => { for (const hook of list) try { if (hook.type === 'webhook') await send(hook); else await deliver(hook); } catch (error) { const what = hook.type === 'slack' ? 'Slack' : hook.type === 'mail-send' ? 'Mail' : 'Webhook', message = `${what}: ${error.message}`; show({ databaseId: hook.databaseId, automation: hook.name }, [{ type: 'notify', message: `${hook.name || what}: ${error.message}` }, ...(hook.type === 'mail-send' && hook.draft ? [{ type: 'mail', url: hook.draft }] : [])]); if (hook.automationId && !stopped) await notes.call('databaseEffectFailed', { databaseId: hook.databaseId, automationId: hook.automationId, error: message }).catch(() => {}); } }));
  }
  /** Runs now; calls during a run make one more run after it. */
  function tick() {
    if (stopped) return Promise.resolve(); if (running) { again = true; return running; }
    running = work().catch(error => { if (!stopped && error.message !== failed && !/closed|closing/i.test(error.message)) { failed = error.message; report?.(error); } }).finally(() => { running = null; if (again) { again = false; void tick(); } }); return running;
  }
  if (interval) { timer = setInterval(() => void tick(), interval); timer.unref?.(); }
  let soon; return { tick, /** After a change effects may be waiting. */ changed() { if (stopped || soon) return; soon = setTimeout(() => { soon = null; void tick(); }, 50); soon.unref?.(); }, close() { stopped = true; clearInterval(timer); clearTimeout(soon); } };
}
/** The module for host-features.cjs. */
function createDatabaseModule(context) { const host = createDatabaseHost(context, { deliver: hook => context.host.connectDeliver(hook) }); context.onNotesChanged(() => host.changed()); context.onClose(() => host.close()); return { databaseTickNow: () => host.tick() }; }
module.exports = { createDatabaseHost, createDatabaseModule, sendWebhook, privateAddress };
