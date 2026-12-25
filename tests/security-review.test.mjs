// Checks of the security review: private addresses, connections made by name, ZIP entries larger than stated,
// links that would run code in an exported page, and relations of a limited token. Temporary folders only.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createZip, openZip } from '../host/notes/zip.mjs';
import { pageHtml } from '../host/notes/export/render.mjs';
import { createNotesAccess } from '../host/notes/ai/access.mjs';
import { createNotesService } from '../host/notes-service.mjs';

delete process.env.LOCALFLOW_LINK_PREVIEW_TEST;
const require = createRequire(import.meta.url), { isPrivateAddress } = require('../host/notes/network-address.cjs'), { createLinkPreview } = require('../host/notes/link-preview.cjs');
const directory = mkdtempSync(join(tmpdir(), 'localflow-security-'));
try {
  // 1. Addresses: IPv4 inside IPv6 is the IPv4 address it carries.
  const cases = { '127.0.0.1': true, '10.1.2.3': true, '100.64.0.1': true, '172.16.0.1': true, '192.168.1.1': true, '169.254.169.254': true, '224.0.0.1': true, '255.255.255.255': true,
    '::1': true, '::': true, '::ffff:127.0.0.1': true, '::ffff:7f00:1': true, '::ffff:a9fe:a9fe': true, '64:ff9b::a00:1': true, '2002:c0a8:101::': true, 'fe80::1%en0': true, 'fd00::1': true, 'ff02::1': true, 'not an address': true,
    '8.8.8.8': false, '172.32.0.1': false, '100.128.0.1': false, '::ffff:808:808': false, '64:ff9b::808:808': false, '2606:4700::1111': false };
  for (const [address, expected] of Object.entries(cases)) assert.equal(isPrivateAddress(address), expected, address);

  // 2. Link previews: an address written as IPv6 and a name are both refused before anything is sent.
  let requests = 0; const server = http.createServer((_, response) => { requests++; response.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Inside</title>'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const { port } = server.address();
  const preview = createLinkPreview({ directory, native: async () => null });
  for (const url of [`http://[::ffff:127.0.0.1]:${port}/`, `http://[::ffff:7f00:1]:${port}/`, `http://localhost:${port}/`, `http://127.0.0.1:${port}/`]) await assert.rejects(preview.linkPreview({ url }), /inside this network/, url);
  assert.equal(requests, 0);
  process.env.LOCALFLOW_LINK_PREVIEW_TEST = '1'; assert.equal((await preview.linkPreview({ url: `http://localhost:${port}/` })).title, 'Inside'); delete process.env.LOCALFLOW_LINK_PREVIEW_TEST;
  server.close();

  // 3. A ZIP entry that unpacks to more than it states is stopped and leaves no file; an honest large entry still works.
  const big = Buffer.alloc(40_000_000), archive = join(directory, 'bomb.zip'), zip = createZip(archive); await zip.add('honest.bin', big); await zip.add('bomb.bin', big); await zip.close();
  const bytes = readFileSync(archive), central = bytes.lastIndexOf(Buffer.from('PK\x01\x02', 'latin1'));
  bytes.writeUInt32LE(32_000_001, central + 24); writeFileSync(archive, bytes); // the second entry now claims 32 MB
  const opened = openZip(archive);
  try {
    const [honest, bomb] = opened.entries; await opened.save(honest, join(directory, 'out', 'honest.bin')); assert.equal(statSync(join(directory, 'out', 'honest.bin')).size, big.length);
    await assert.rejects(opened.save(bomb, join(directory, 'out', 'bomb.bin')), /damaged/); assert(!existsSync(join(directory, 'out', 'bomb.bin')));
  } finally { opened.close(); }

  // 4. Exported pages keep web links and pictures, never links that run code.
  const link = href => ({ type: 'paragraph', content: [{ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }] });
  const html = pageHtml({ document: { type: 'doc', content: [link('java\tscript:alert(1)'), link('JAVASCRIPT:alert(1)'), link('data:text/html,<script>alert(1)</script>'), link('vbscript:x'), link('https://example.com/'), { type: 'image', attrs: { src: 'data:image/png;base64,AAAA' } }] } });
  assert.deepEqual([...html.matchAll(/href="([^"]*)"/g)].map(match => match[1]), ['https://example.com/'], html); assert(html.includes('href="https://example.com/"')); assert(html.includes('src="data:image/png;base64,AAAA"'));

  // 5. A token limited to one database cannot name or link rows of a database it was not given.
  const notes = createNotesService(join(directory, 'profile'), () => {});
  const open = await notes.create({ kind: 'database', label: 'Tasks' }), hidden = await notes.create({ kind: 'database', label: 'Salaries' });
  const all = createNotesAccess({ notes, write: true }); await all.addRow({ id: hidden.id, title: 'Secret row' });
  let tasks = await notes.databaseRead(open.id); await notes.databasePatch({ id: open.id, revision: tasks.revision, properties: [...tasks.properties, { id: 'rel', name: 'Linked', type: 'relation', target: hidden.id }] });
  const limited = createNotesAccess({ notes, pages: [open.id], write: true });
  await assert.rejects(limited.addRow({ id: open.id, title: 'Task', properties: { Linked: ['Secret row'] } }), /No page “Secret row”/);
  const made = await all.addRow({ id: open.id, title: 'Task 2', properties: { Linked: ['Secret row'] } }); assert(made.pageId);
  await notes.close?.();
  console.log('SECURITY_REVIEW_OK: private addresses, connect-time checks, ZIP sizes, exported links, relation scope');
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } // Windows frees the files of the closed store a moment later.
