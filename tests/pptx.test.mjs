// PowerPoint files from the notes chat and from the page export, written by host/notes/export/pptx.mjs. Made-up data only.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createNotesService } from '../host/notes-service.mjs';
import { openZip } from '../host/notes/zip.mjs';
import { imageInfo, markdownToPptx, slidesOf } from '../host/notes/export/pptx.mjs';
import { exportAnswer } from '../host/notes/ai/export.mjs';
import { readAttachment } from '../host/notes/ai/files.mjs';
const require = createRequire(import.meta.url), { createExportHost } = require('../host/notes/export/export-host.cjs');

// A 3×2 PNG made here.
const crc = (() => { const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); return buffer => { let c = 0xffffffff; for (const byte of buffer) c = table[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const chunk = (type, data) => { const head = Buffer.alloc(8), tail = Buffer.alloc(4); head.writeUInt32BE(data.length); head.write(type, 4); tail.writeUInt32BE(crc(Buffer.concat([Buffer.from(type), data]))); return Buffer.concat([head, data, tail]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(3, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.alloc(2 * 10, 120))), chunk('IEND', Buffer.alloc(0))]);

const entries = file => { const zip = openZip(file), map = new Map(zip.entries.map(entry => [entry.name, zip.read(entry)])); zip.close(); return map; };
// Every part is well-formed: tags close in order, and every relationship points at a part of the file.
function checkPackage(file) {
  const parts = entries(file), names = [...parts.keys()];
  for (const name of ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml']) assert(names.includes(name), name);
  for (const [name, data] of parts) {
    if (!/\.(xml|rels)$/.test(name)) continue; const text = data.toString('utf8'), stack = [];
    for (const [, close, tag, self] of text.replace(/<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) { if (close) assert.equal(stack.pop(), tag, `${name}: ${tag}`); else if (!self) stack.push(tag); }
    assert.deepEqual(stack, [], name);
    if (name.endsWith('.rels')) for (const [, target, external] of text.matchAll(/Target="([^"]+)"( TargetMode="External")?/g)) if (!external) { const base = name.replace(/_rels\/[^/]*\.rels$/, ''), path = new URL(target, `file:///${base}`).pathname.slice(1); assert(names.includes(path), `${name} → ${path}`); }
  }
  const types = parts.get('[Content_Types].xml').toString(); for (const name of names.filter(item => /slides\/slide\d+\.xml$/.test(item))) assert(types.includes(`/${name}"`), name);
  return parts;
}
const slideTexts = parts => [...parts.keys()].filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => Number(a.match(/\d+/g).pop()) - Number(b.match(/\d+/g).pop())).map(name => [...parts.get(name).toString().matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(match => match[1]).join(' '));

const directory = mkdtempSync(join(tmpdir(), 'localflow-pptx-')), profile = join(directory, 'profile'); mkdirSync(profile);
const notes = createNotesService(profile, () => {});
try {
  assert.deepEqual(imageInfo(png), { type: 'png', width: 3, height: 2 }); assert.equal(imageInfo(Buffer.from('not a picture at all, no')), null);
  // The chat: headings start slides, a long list continues on a second slide, tables and links are kept.
  const answer = `Intro line before any heading.\n\n## Plan & goals\n\n- First <point>\n- **Bold** and [a link](https://example.com/a?b=1&c=2)\n  - nested\n1. one\n2. two\n\n## Numbers\n\n| Name | Count |\n| --- | --- |\n| Apples | 3 |\n| Pears | 4 |\n\n## Long\n\n${Array.from({ length: 30 }, (_, index) => `- Item ${index + 1}`).join('\n')}\n\n---\n\n\`\`\`\nconst x = 1;\n\`\`\``;
  const slides = await slidesOf(answer, { title: 'Answer' });
  assert.equal(slides[0].title, 'Answer', 'text before the first heading stands under the title'); assert(!slides.some(slide => slide.cover), 'no cover when the text starts without a heading');
  assert.deepEqual(slides.map(slide => slide.title).slice(1, 5), ['Plan & goals', 'Numbers', 'Long', 'Long (2)']);
  const file = join(directory, 'answer.pptx'); writeFileSync(file, await markdownToPptx('Answer', answer)); const parts = checkPackage(file), texts = slideTexts(parts);
  assert.equal(texts.length, slides.length); assert.match(texts[1], /First \s*&lt;point&gt;/); assert.match(texts[2], /Apples 3 Pears 4/); assert.match(texts.at(-1), /const x = 1;/);
  assert.match(parts.get('ppt/slides/_rels/slide2.xml.rels').toString(), /Target="https:\/\/example.com\/a\?b=1&amp;c=2" TargetMode="External"/);
  assert(!/vbaProject|oleObject|TargetMode="External"[^>]*Type="[^"]*oleObject/.test([...parts.keys()].join(' ')), 'nothing that runs');
  // The file reads back with the reader the chat uses for attachments.
  const back = await readAttachment(file); assert.match(back.text, /## Slide 2\n.*Plan &amp;|## Slide 2\nPlan & goals/s);
  // A text with two sections gets a cover.
  assert.equal((await slidesOf('# One\n\ntext\n\n# Two\n\nmore', { title: 'Deck' }))[0].cover, true); assert.equal((await slidesOf('', { title: 'Empty' })).length, 1);
  // aiExport writes the file at the place the save dialog gives.
  const chosen = join(directory, 'chosen.pptx'); assert.equal(await exportAnswer({ directory: profile, native: async () => chosen, title: 'Deck', markdown: answer, format: 'pptx' }), chosen); checkPackage(chosen);

  // Page export: a page with a picture, a database with rows, a sub-page.
  const hash = 'ab'.repeat(16), assets = join(profile, 'notes', 'imports', hash); mkdirSync(assets, { recursive: true }); writeFileSync(join(assets, 'pic.png'), png);
  const page = await notes.create({ label: 'Trip plan', content: `Packing list.\n\n## Day one\n\n![Map](localflow-asset://${hash}/pic.png)\n\nWalk.\n\n## Day two\n\n- Museum` });
  const table = await notes.create({ kind: 'database', label: 'Costs', parentId: page.id }); await notes.databaseAddRow({ id: table.id, label: 'Train' }); await notes.databaseAddRow({ id: table.id, label: 'Hotel' });
  await notes.create({ label: 'Notes inside', parentId: page.id, content: 'Small page.' });
  let wake; const exportsHost = createExportHost({ directory: profile, native: async () => join(directory, 'trip.pptx'), notify: (_, event) => { if (['done', 'failed'].includes(event.job?.status)) wake(event.job); }, getNotes: async () => notes, runtime: { resourcesRoot: () => fileURLToPath(new URL('..', import.meta.url)) } });
  const ended = new Promise(resolve => { wake = resolve; }); assert(await exportsHost.exportStart({ format: 'pptx', title: 'Trip plan', ids: [page.id], subpages: true, files: true })); const job = await ended; assert.equal(job.status, 'done', job.error);
  const trip = checkPackage(job.result.path), tripTexts = slideTexts(trip); assert.equal(job.result.pages, 5); assert(!tripTexts.some(text => /^\s*Train/.test(text)), 'rows without text are lines of the table, not slides');
  assert.equal(tripTexts[0].trim().startsWith('Trip plan'), true); assert(tripTexts.some(text => /Day one/.test(text)) && tripTexts.some(text => /Museum/.test(text)));
  assert(tripTexts.some(text => /Costs.*Name.*Train.*Hotel|Costs.*Train.*Hotel/s.test(text)), tripTexts.join('\n')); assert(tripTexts.some(text => /Notes inside.*Small page/.test(text)));
  assert(trip.has('ppt/media/image1.png') && readFileSync(job.result.path).length > 3000, 'the picture is inside'); assert.match(trip.get('[Content_Types].xml').toString(), /Extension="png"/);
  console.log('PPTX_OK: chat answers and pages as slides, lists, tables, links, pictures, databases, sub-pages');
} finally { await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
