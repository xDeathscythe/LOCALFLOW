// Writes or unpacks a backup file outside the app's threads. A backup is a ZIP: manifest.json, workspace.sqlite (a clean
// copy of the database at one moment) and the files of the pages.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { createZip, openZip } from '../zip.mjs';

const { task, notesRoot, path, files = true, version } = workerData, temporary = mkdtempSync(join(tmpdir(), 'localflow-backup-'));
const walk = (folder, prefix = '') => existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(join(folder, entry.name), `${prefix}${entry.name}/`) : entry.isFile() ? [`${prefix}${entry.name}`] : []) : [];
const progress = (phase, done, total) => parentPort.postMessage({ progress: { phase, done, total } });
async function write() {
  progress('Copying the database', 0, 1); const copy = join(temporary, 'workspace.sqlite'), db = new DatabaseSync(join(notesRoot, 'workspace.sqlite'), { readOnly: true });
  try { db.prepare('VACUUM INTO ?').run(copy); } finally { db.close(); }
  const small = new DatabaseSync(copy); let counts; try { counts = { pages: small.prepare("SELECT count(*) AS count FROM pages WHERE json_extract(metadata,'$.kind')='note'").get().count, databases: small.prepare('SELECT count(*) AS count FROM databases').get().count, rows: small.prepare('SELECT count(*) AS count FROM database_rows').get().count }; } finally { small.close(); }
  const locationsFile = join(notesRoot, 'imports', 'locations.json'), locations = existsSync(locationsFile) ? JSON.parse(readFileSync(locationsFile, 'utf8')) : {}, roots = new Map((existsSync(join(notesRoot, 'imports')) ? readdirSync(join(notesRoot, 'imports'), { withFileTypes: true }) : []).filter(entry => entry.isDirectory() && /^[a-f0-9]{32}$/.test(entry.name)).map(entry => [entry.name, join(notesRoot, 'imports', entry.name)]));
  for (const [id, folder] of Object.entries(locations)) if (/^[a-f0-9]{32}$/.test(id) && existsSync(folder)) roots.set(id, folder);
  const list = files ? [...roots].flatMap(([id, folder]) => walk(folder).map(name => [`files/${id}/${name}`, join(folder, ...name.split('/'))])) : [], part = `${path}.part`, zip = createZip(part); let done = 0;
  try {
    await zip.add('manifest.json', JSON.stringify({ format: 'localflow-backup', version: 1, app: version, createdAt: new Date().toISOString(), counts: { ...counts, files: list.length } }, null, 2)); await zip.addFile('workspace.sqlite', copy);
    for (const [name, file] of list) { await zip.addFile(name, file); if (++done % 20 === 0 || done === list.length) progress('Copying files', done, list.length); }
    const { bytes } = await zip.close(); rmSync(path, { force: true }); renameSync(part, path); return { path, bytes, counts: { ...counts, files: list.length } };
  } catch (error) { zip.abort(); throw error; }
}
function manifest(zip) { const entry = zip.entries.find(entry => entry.name === 'manifest.json'), value = entry && JSON.parse(zip.read(entry).toString('utf8')); if (value?.format !== 'localflow-backup' || !zip.entries.some(entry => entry.name === 'workspace.sqlite')) throw new Error('This is not a LocalFlow backup.'); if (value.version > 1) throw new Error('This backup was made by a newer LocalFlow. Update LocalFlow first.'); return value; }
function inspect() { const zip = openZip(path); try { return { path, bytes: statSync(path).size, ...manifest(zip) }; } finally { zip.close(); } }
async function unpack() {
  const zip = openZip(path); try {
    manifest(zip); const target = join(notesRoot, `restore-${process.pid}-${Date.now()}.sqlite`); await zip.save(zip.entries.find(entry => entry.name === 'workspace.sqlite'), target);
    const list = zip.entries.filter(entry => /^files\/[a-f0-9]{32}\/./.test(entry.name)), locationsFile = join(notesRoot, 'imports', 'locations.json'), locations = existsSync(locationsFile) ? JSON.parse(readFileSync(locationsFile, 'utf8')) : {}; let done = 0, changed = false;
    for (const entry of list) { const [, id, ...rest] = entry.name.split('/'); if (locations[id] && !existsSync(locations[id])) { delete locations[id]; changed = true; } const file = join(locations[id] || join(notesRoot, 'imports', id), ...rest); if (!existsSync(file) || statSync(file).size !== entry.size) await zip.save(entry, file); if (++done % 20 === 0 || done === list.length) progress('Restoring files', done, list.length); }
    if (changed) { mkdirSync(join(notesRoot, 'imports'), { recursive: true }); writeFileSync(locationsFile, JSON.stringify(locations)); } return { database: target };
  } finally { zip.close(); }
}
Promise.resolve().then(() => ({ write, inspect, unpack })[task]()).then(value => parentPort.postMessage({ value }), error => parentPort.postMessage({ error: error.message })).finally(() => rmSync(temporary, { recursive: true, force: true }));
