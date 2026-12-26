// Store side of the finished editor: page versions take inline databases back, HEIC and TIFF become pictures every web view
// shows, drawn art covers are accepted. Runs on Windows and macOS; the system converter is tested where the system has one.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createNotesStore } from '../host/notes-store.mjs';
import { convertPicture, decodeTiff, encodePng } from '../host/notes/picture-convert.mjs';
import { storeUploads } from '../host/notes/uploads.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-editor-finish-')), pause = ms => new Promise(done => setTimeout(done, ms));
// A small TIFF made here: 3×2 pixels, 8-bit RGB, one uncompressed strip.
function tiff(width = 3, height = 2) {
  const pixels = Buffer.alloc(width * height * 3); for (let index = 0; index < width * height; index++) pixels.set([index * 40, 255 - index * 40, 128], index * 3);
  const tags = [[256, 3, 1, width], [257, 3, 1, height], [258, 3, 1, 8], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 0], [277, 3, 1, 3], [278, 3, 1, height], [279, 4, 1, pixels.length]];
  const ifd = 8, data = ifd + 2 + tags.length * 12 + 4, out = Buffer.alloc(data + pixels.length); out.write('II', 0); out.writeUInt16LE(42, 2); out.writeUInt32LE(ifd, 4); out.writeUInt16LE(tags.length, ifd);
  tags.forEach(([tag, type, count, value], index) => { const at = ifd + 2 + index * 12; out.writeUInt16LE(tag, at); out.writeUInt16LE(type, at + 2); out.writeUInt32LE(count, at + 4); if (tag === 273) out.writeUInt32LE(data, at + 8); else if (type === 3) out.writeUInt16LE(value, at + 8); else out.writeUInt32LE(value, at + 8); });
  pixels.copy(out, data); return new Uint8Array(out);
}
let store;
try {
  // Pictures: the own TIFF decoder on every system, then what the system converter does.
  const image = decodeTiff(tiff()); assert.equal(image.width, 3); assert.equal(image.height, 2); assert.deepEqual([...image.pixels.slice(4, 8)], [40, 215, 128, 255]);
  const own = await convertPicture('scan.TIFF', tiff(), { system: false }); assert.equal(own.name, 'scan.png'); assert.deepEqual([...own.data.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(await convertPicture('photo.png', new Uint8Array([1])), null, 'Other pictures stay as they are.');
  const [stored] = await storeUploads(join(directory, 'notes'), [{ name: 'Scan.tif', data: tiff() }]); assert.equal(stored.name, 'Scan.png'); assert.equal(stored.mime, 'image/png');
  if (process.platform === 'darwin' || process.platform === 'win32') {
    const system = await convertPicture('scan.tiff', tiff()); assert.equal(system?.name, 'scan.png', 'The system converter reads TIFF.'); assert.deepEqual([...system.data.slice(0, 4)], [137, 80, 78, 71]);
  }
  if (process.platform === 'darwin') {
    // sips writes a HEIC picture as the phone would send it; it becomes a JPEG.
    const folder = mkdtempSync(join(directory, 'heic-')), png = join(folder, 'in.png'), heic = join(folder, 'in.heic'); (await import('node:fs')).writeFileSync(png, encodePng({ width: 16, height: 16, pixels: new Uint8Array(16 * 16 * 4).fill(200) }));
    execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', png, '--out', heic], { stdio: 'ignore' });
    const photo = await convertPicture('IMG_0001.HEIC', new Uint8Array((await import('node:fs')).readFileSync(heic))); assert.equal(photo.name, 'IMG_0001.jpg'); assert.deepEqual([...photo.data.slice(0, 3)], [0xff, 0xd8, 0xff]);
  }

  store = createNotesStore(directory);
  // Drawn art covers are accepted like the other drawn covers.
  const look = store.create({ label: 'Look', content: '' }); assert.equal(store.save({ ...look, presentation: { cover: 'art:harbor' } }).presentation.cover, 'art:harbor');
  assert.throws(() => store.save({ ...store.read(look.id), presentation: { cover: 'art:../x' } }), /Invalid page image/);

  // Versions: restoring a page version can take its inline databases back to that time.
  let page = store.create({ label: 'Plan', content: 'Plan' }); const database = store.create({ kind: 'database', label: 'Tasks', parentId: page.id });
  store.databaseAddRow({ id: database.id, label: 'First' }); await pause(15);
  const embed = { type: 'databaseEmbed', attrs: { id: database.id, label: 'Tasks' } };
  page = store.save({ ...store.read(page.id), content: 'Plan', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Plan' }] }, embed] } }); const old = page.revision; await pause(15);
  store.databaseAddRow({ id: database.id, label: 'Second' }); await pause(15);
  page = store.save({ ...store.read(page.id), content: 'Plan changed', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Plan changed' }] }, embed] } });
  const listed = store.versionDatabases({ id: page.id, revision: old }); assert.deepEqual(listed.map(entry => [entry.label, entry.changed]), [['Tasks', true]]);
  const titles = () => { const read = store.databaseRead(database.id), title = read.properties.find(property => property.type === 'title').id; return read.rows.map(row => row.values[title]).sort(); };
  assert.deepEqual(titles(), ['First', 'Second']);
  store.versionRestore({ id: page.id, revision: old }); assert.deepEqual(titles(), ['First', 'Second'], 'Without the choice the database stays.');
  const back = store.versionList({ id: page.id }).find(version => version.revision === old); assert(back, 'The old version is still listed.');
  store.versionRestore({ id: page.id, revision: old, databases: true }); assert.equal(store.read(page.id).content, 'Plan'); assert.deepEqual(titles(), ['First'], 'The inline database is back at the time of the version.');
  console.log('EDITOR_FINISH_OK: inline databases restored with a version, HEIC and TIFF converted, art covers');
} finally { store?.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
