// The host's check whether a page may be framed: answer headers of both kinds, the parent origins of the two systems
// (tauri://localhost on macOS, http://tauri.localhost on Windows), oEmbed frames, gists and pages that cannot be read.
//   node tests/embed-check.test.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), { createEmbedCheck, frameRefusal } = require('../host/notes/embed-check.cjs');

const mac = new URL('tauri://localhost'), windows = new URL('http://tauri.localhost'), url = 'https://site.example/page';
const refusal = (headers, parent) => frameRefusal(headers, url, parent);
for (const parent of [mac, windows]) {
  assert.equal(refusal({}, parent), '', 'No headers: any app may frame it.');
  assert.match(refusal({ 'x-frame-options': 'DENY' }, parent), /forbids/); assert.match(refusal({ 'x-frame-options': 'sameorigin' }, parent), /own pages/);
  assert.equal(refusal({ 'x-frame-options': 'ALLOW-FROM https://a.example' }, parent), '', 'Browsers ignore ALLOW-FROM.');
  assert.match(refusal({ 'content-security-policy': "default-src 'self'; frame-ancestors 'none'" }, parent), /forbids/);
  assert.match(refusal({ 'content-security-policy': "frame-ancestors 'self'" }, parent), /own pages/);
  assert.match(refusal({ 'content-security-policy': 'frame-ancestors https://partner.example' }, parent), /names/);
  assert.equal(refusal({ 'content-security-policy': "frame-ancestors 'none'", 'x-frame-options': 'DENY' }, new URL('https://site.example')) !== '', true);
  assert.equal(refusal({ 'content-security-policy': "script-src 'self'", 'x-frame-options': 'DENY' }, parent) !== '', true, 'Without frame-ancestors X-Frame-Options counts.');
  assert.equal(refusal({ 'content-security-policy': 'frame-ancestors *', 'x-frame-options': 'DENY' }, windows), '', 'frame-ancestors wins over X-Frame-Options.');
}
// "*" matches network schemes only: the custom scheme of the macOS window is not one of them.
assert.match(refusal({ 'content-security-policy': 'frame-ancestors *' }, mac), /names/);
assert.equal(refusal({ 'content-security-policy': 'frame-ancestors tauri:' }, mac), '');
assert.equal(refusal({ 'content-security-policy': 'frame-ancestors http://tauri.localhost' }, windows), '');
assert.match(refusal({ 'content-security-policy': 'frame-ancestors *.localhost' }, windows), /names/, 'A host without scheme takes the scheme of the page (https), which the Windows window has not.');
assert.equal(refusal({ 'content-security-policy': 'frame-ancestors http://*.localhost' }, windows), '');
assert.match(refusal({ 'content-security-policy': 'frame-ancestors http://tauri.localhost:8080' }, windows), /names/, 'Ports must match.');
assert.match(refusal({ 'content-security-policy': "frame-ancestors *, frame-ancestors 'self'" }, windows), /own pages/, 'Every policy must allow it.');

process.env.LOCALFLOW_LINK_PREVIEW_TEST = '1';
const server = http.createServer((request, response) => {
  const html = body => response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<html><head><title>T</title>${body || ''}</head><body>x</body></html>`);
  switch (request.url) {
    case '/open': return html();
    case '/moved': return response.writeHead(301, { Location: '/open' }).end();
    case '/deny': response.setHeader('X-Frame-Options', 'DENY'); return html();
    case '/self': response.setHeader('Content-Security-Policy', "frame-ancestors 'self'"); return html();
    case '/video': response.setHeader('X-Frame-Options', 'DENY'); return html(`<link rel="alternate" type="application/json+oembed" href="/oembed?x=1">`);
    case '/oembed?x=1': return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ type: 'video', provider_name: 'Tube', title: 'A film', width: 640, height: 360, html: `<iframe src="http://127.0.0.1:${port}/player/1" width="640" height="360"></iframe>` }));
    case '/player/1': return html();
    case '/file': return response.writeHead(200, { 'Content-Type': 'application/zip' }).end('PK');
    case '/gists/0123456789abcdef0123': assert.equal(request.headers['user-agent'], 'LocalFlow'); return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ description: 'Hello gist', html_url: 'https://gist.github.com/ana/0123456789abcdef0123', files: { 'a.py': { filename: 'a.py', language: 'Python', content: 'print(1)\n' } } }));
    default: response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port, base = `http://127.0.0.1:${port}`;
process.env.LOCALFLOW_GIST_API = base;
const { embedCheck } = createEmbedCheck(), parent = 'http://127.0.0.1:1';
try {
  assert.deepEqual(await embedCheck({ url: base + '/open', parent }), { frame: true, src: base + '/open', provider: '127.0.0.1', title: '' });
  assert.equal((await embedCheck({ url: base + '/moved', parent })).src, base + '/open', 'The frame loads the address after redirects.');
  assert.match((await embedCheck({ url: base + '/deny', parent })).reason, /forbids/);
  assert.match((await embedCheck({ url: base + '/self', parent })).reason, /own pages/);
  const video = await embedCheck({ url: base + '/video', parent });
  assert.deepEqual(video, { frame: true, src: base + '/player/1', provider: 'Tube', title: 'A film', oembed: true, ratio: 640 / 360 }, 'The oEmbed frame is used although the page itself forbids frames.');
  assert.match((await embedCheck({ url: base + '/file', parent })).reason, /file \(application\/zip\)/);
  const missing = await embedCheck({ url: base + '/none', parent }); assert.equal(missing.frame, false); assert.equal(missing.retry, true); assert.match(missing.reason, /404/);
  assert.deepEqual(await embedCheck({ url: base + '/none', parent, force: true }), { frame: true, src: base + '/none', provider: '127.0.0.1', forced: true }, 'A page that could not be read may be tried once.');
  const gist = await embedCheck({ url: 'https://gist.github.com/ana/0123456789abcdef0123', parent });
  assert.deepEqual(gist, { frame: false, provider: 'GitHub Gist', title: 'Hello gist', link: 'https://gist.github.com/ana/0123456789abcdef0123', code: [{ name: 'a.py', language: 'Python', content: 'print(1)\n', truncated: false }] });
  delete process.env.LOCALFLOW_LINK_PREVIEW_TEST;
  assert.match((await embedCheck({ url: 'http://example.com/', parent })).reason, /Only https/);
  assert.match((await embedCheck({ url: base + '/open', parent: 'tauri://localhost' })).reason, /http|network/i, 'Without the test switch the own network stays closed.');
  console.log('EMBED_CHECK_OK: headers for both systems, redirects, oEmbed frames, files, retries, gists');
} finally { server.close(); }
