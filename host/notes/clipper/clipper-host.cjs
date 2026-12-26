// The local door for the web clipper extension: 127.0.0.1 only, opened once a browser is paired, one browser at a time.
// A page in the browser cannot use it: every request needs the origin of the extension and the secret of the pairing.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomBytes, timingSafeEqual, createHash } = require('node:crypto');
const { fetchPublic } = require('../link-preview.cjs');

const origins = /^(chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[0-9a-f-]{36})$/, LIMIT = 40_000_000;
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const problem = (status, message) => Object.assign(new Error(message), { status });
exports.createClipperHost = ({ directory, notify, getNotes }) => {
  const file = path.join(directory, 'notes', 'web-clipper.json'), root = path.join(directory, 'notes'); let saved = {}, server = null, pairing = null, error, lastSeenAt, busy = false, tries = 0;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* Not paired yet. */ }
  if (!origins.test(saved.origin) || typeof saved.token !== 'string' || saved.token.length < 40) saved = { port: saved.port };
  const persist = () => { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(`${file}.tmp`, JSON.stringify(saved), { mode: 0o600 }); fs.renameSync(`${file}.tmp`, file); };
  const body = request => new Promise((resolve, reject) => { const chunks = []; let size = 0; request.on('data', chunk => { size += chunk.length; if (size > LIMIT) { reject(problem(413, 'This page is too large to clip.')); request.destroy(); } else chunks.push(chunk); }); request.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(problem(400, 'Invalid request.')); } }); request.on('error', reject); });
  const saveImage = async source => {
    const { storeUploads } = await import('../uploads.mjs'); let type, data; const inline = /^data:(image\/[\w+.-]+);base64,(.+)$/is.exec(source);
    if (inline) { type = inline[1].toLowerCase(); data = Buffer.from(inline[2], 'base64'); } else { const reply = await fetchPublic(source, 'image/*', 12_000_000); if (!reply.complete) return null; ({ type, data } = reply); }
    const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg' }[type]; if (!extension || !data.length) return null;
    return (await storeUploads(root, [{ name: `${createHash('sha256').update(data).digest('hex').slice(0, 12)}.${extension}`, data: new Uint8Array(data) }]))[0].url;
  };
  const routes = {
    async '/v1/targets'({ query = '' }) {
      const notes = await getNotes(), workspace = await notes.call('workspaceRead', {}), pick = result => ({ id: result.id, title: result.title, kind: result.kind, path: result.path.map(entry => entry.label).join(' / '), icon: result.iconText && !result.iconText.startsWith('i:') ? result.iconText : '' });
      const { results } = await notes.call('search', { query: String(query).slice(0, 200), filters: { title: true }, sort: query ? 'best' : 'edited', limit: 30 }), list = results.map(pick); if (saved.target && !query && !list.some(entry => entry.id === saved.target)) { const known = (await notes.call('exportTitles', { ids: [saved.target] }))[saved.target]; if (known) list.unshift({ id: saved.target, title: known, kind: 'note', path: '', icon: '' }); }
      return { targets: list, last: saved.target || null, workspace: workspace.settings.name || 'LocalFlow' };
    },
    async '/v1/clip'(value) {
      if (busy) throw problem(429, 'Another page is still being saved.'); busy = true;
      try {
        const { readClip } = await import('./clip.mjs'), clip = await readClip(value, saveImage), notes = await getNotes(); let target = typeof value.target === 'string' && /^[\w-]{1,100}$/.test(value.target) ? value.target : null, tree = (await notes.list()).items; const find = (id, items) => { for (const item of items) { if (item.id === id) return item; const inner = find(id, item.children || []); if (inner) return inner; } return null; };
        if (value.target === 'new-links') { const made = await notes.create({ kind: 'database', label: 'Web clips' }), db = await notes.databaseRead(made.id); await notes.databasePatch({ id: made.id, revision: db.revision, properties: [...db.properties, { id: 'url', name: 'URL', type: 'url' }, { id: 'saved', name: 'Saved', type: 'date' }, { id: 'tags', name: 'Tags', type: 'multi_select', options: [] }] }); target = made.id; tree = (await notes.list()).items; }
        const parent = target && find(target, tree); if (target && !parent) throw problem(404, 'The chosen page no longer exists. Choose another place.');
        const page = await notes.create({ label: clip.title, parentId: target || undefined, content: clip.content, html: clip.html });
        if (parent?.kind === 'database') { let db = await notes.databaseRead(target), url = db.properties.find(property => property.type === 'url'); if (!url) { const name = db.properties.some(property => property.name === 'URL') ? 'Link' : 'URL'; await notes.databasePatch({ id: target, revision: db.revision, properties: [...db.properties, url = { id: `url-${Date.now().toString(36)}`, name, type: 'url' }] }); db = await notes.databaseRead(target); } const day = db.properties.find(property => property.type === 'date' && /saved|added|date|created/i.test(property.name)), now = new Date(), pad = number => String(number).padStart(2, '0'); await notes.databasePatch({ id: target, revision: db.revision, rows: [{ id: page.id, values: { [url.id]: clip.url, ...(day ? { [day.id]: { start: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, end: null } } : {}) } }] }); }
        saved.target = target; persist(); notify('notes-event', { type: 'clip', id: page.id, title: clip.title }); return { id: page.id, title: clip.title, target, images: clip.images, failed: clip.failed };
      } finally { busy = false; }
    },
  };
  const listen = () => new Promise((resolve, reject) => {
    if (server?.listening) return resolve(); server = http.createServer(async (request, response) => {
      const reply = (status, value) => { if (!response.writableEnded) { response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); response.end(JSON.stringify(value)); } };
      try {
        const { origin, host } = request.headers, port = server.address()?.port; if (request.socket.remoteAddress !== '127.0.0.1' || host !== `127.0.0.1:${port}` || !origins.test(origin || '')) return reply(403, { error: 'Untrusted local origin.' });
        const pair = request.url === '/v1/pair'; if ((!pair && !Object.hasOwn(routes, request.url)) || (!pair && origin !== saved.origin) || (pair && !(pairing?.expiresAt > Date.now()))) return reply(403, { error: pair ? 'Create a new connection code in LocalFlow.' : 'This browser is not connected to LocalFlow.' });
        response.setHeader('Access-Control-Allow-Origin', origin); response.setHeader('Vary', 'Origin');
        if (request.method === 'OPTIONS') { response.setHeader('Access-Control-Allow-Methods', 'POST'); response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization'); response.setHeader('Access-Control-Allow-Private-Network', 'true'); response.writeHead(204); return response.end(); }
        if (request.method !== 'POST' || !String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) return reply(415, { error: 'JSON required.' });
        if (!pair && !same(request.headers.authorization, `Bearer ${saved.token}`)) return reply(401, { error: 'Connect the clipper again.' });
        const value = await body(request);
        if (pair) { if (!same(value.secret, pairing.secret)) { if (++tries > 5) pairing = null; return reply(403, { error: 'Invalid connection code.' }); } saved = { ...saved, port, origin, token: randomBytes(32).toString('base64url') }; pairing = null; persist(); lastSeenAt = Date.now(); notify('notes-event', { type: 'clipper' }); return reply(200, { token: saved.token }); }
        lastSeenAt = Date.now(); reply(200, await routes[request.url](value));
      } catch (failure) { reply(failure.status || 500, { error: failure.message || 'LocalFlow could not save this page.' }); }
    });
    server.requestTimeout = 60_000; server.unref(); const start = port => { server.once('error', failure => { if (port && failure.code === 'EADDRINUSE' && !saved.token) { saved.port = undefined; start(0); } else { error = failure.code === 'EADDRINUSE' ? 'Another program uses the port of the clipper. Restart LocalFlow or connect the clipper again.' : failure.message; reject(failure); } }); server.listen(port, '127.0.0.1', () => { server.removeAllListeners('error'); server.on('error', failure => { error = failure.message; }); error = undefined; if (saved.port !== server.address().port) { saved.port = server.address().port; persist(); } resolve(); }); }; start(saved.port || 0);
  });
  if (saved.token) listen().catch(() => {}); const status = () => ({ listening: Boolean(server?.listening), paired: Boolean(saved.token), error, lastSeenAt });
  return {
    async clipperStatus() { return status(); },
    async clipperPair() { await listen(); tries = 0; pairing = { secret: randomBytes(32).toString('base64url'), expiresAt: Date.now() + 300_000 }; return { code: `localflow-clip:${Buffer.from(JSON.stringify({ version: 1, port: server.address().port, secret: pairing.secret })).toString('base64url')}`, expiresAt: pairing.expiresAt }; },
    async clipperDisconnect() { pairing = null; saved = { port: saved.port }; persist(); if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); server = null; } return status(); },
  };
};
