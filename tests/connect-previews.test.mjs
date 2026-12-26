// Only pasted bookmarks fetch public metadata. Use loopback for all pages, icons and discovery links.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webStandIn } from './connect-standins.mjs';
const require = createRequire(import.meta.url);
const { createLinkPreview, fetchPublic } = require('../host/notes/link-preview.cjs');
const { request } = require('../host/notes/connect/net.cjs');
const directory = mkdtempSync(join(tmpdir(), 'lf-public-preview-'));
const web = await webStandIn({
  'GET /page': () => ({ type: 'text/html', text: '<meta property="og:title" content="Demo"><meta property="og:description" content="Example link">' }),
  'GET /deck': () => ({ type: 'text/html', text: '<title>Pitch</title><link rel="alternate" type="application/json+oembed" href="/embed">' }),
  'GET /embed': () => ({ json: { title: 'Garden', author_name: 'Robin' } }),
  'GET /login': () => ({ type: 'text/html', text: '<title>Sign in to your account</title>' }),
  'GET /locked': () => ({ status: 403 }),
  'GET /busy': () => ({ status: 429, headers: { 'Retry-After': new Date(Date.now() + 60_000).toUTCString() } }),
});
process.env.LOCALFLOW_LINK_PREVIEW_TEST = '1';
try {
  const previewFetch = (address, ...options) => fetchPublic(web.url + new URL(address).pathname, ...options);
  const { linkPreview } = createLinkPreview({ directory, previewFetch });
  for (const [host, site] of Object.entries({
    '1drv.ms': 'OneDrive', 'example-my.sharepoint.com': 'OneDrive', 'example.sharepoint.com': 'SharePoint',
    'pitch.com': 'Pitch', 'app.amplitude.com': 'Amplitude', 'app.hex.tech': 'Hex', 'grid.is': 'GRID',
    'lucid.app': 'Lucid', 'whimsical.com': 'Whimsical',
  })) {
    const base = 'https://' + host;
    const page = await linkPreview({ url: base + '/page' });
    assert.deepEqual([page.title, page.description, page.site], ['Demo', 'Example link', site]);
    for (const path of ['/login', '/locked']) assert.match((await linkPreview({ url: base + path })).description, /private.*signed in/);
  }
  assert.equal((await linkPreview({ url: 'https://pitch.com/deck' })).title, 'Garden');
  const count = web.seen.length;
  assert.match((await linkPreview({ url: 'https://app.clickup.com/t/abc' })).description, /Connect ClickUp/);
  assert.equal(web.seen.length, count);
  assert.ok(web.seen.every(entry => !entry.headers.authorization));
  await assert.rejects(request(web.url + '/busy', { privateOk: true, json: true }), error => error.status === 429 && error.retryAfter > Date.now());
  await assert.rejects(linkPreview({ url: 'https://grid.is/busy' }), /429/);
  await assert.rejects(linkPreview({ url: 'https://grid.is/page' }), /wait/);
  console.log('ok - public metadata, private pages, ClickUp off and Retry-After');
} finally {
  delete process.env.LOCALFLOW_LINK_PREVIEW_TEST;
  await web.close(); rmSync(directory, { recursive: true, force: true });
}
