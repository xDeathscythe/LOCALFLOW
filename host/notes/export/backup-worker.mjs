// Writes or unpacks a backup file outside the app's threads. A backup is a ZIP: manifest.json, workspace.sqlite (a clean
// copy of the database at one moment) and the files of the pages.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { createZip, openZip } from '../zip.mjs';

// `database` is the file of one workspace, `others` those of the workspaces beside it. The folder of files is common.
const { task, notesRoot, path, files = true, version, database = join(notesRoot, 'workspace.sqlite'), others = [], ids = [] } = workerData, temporary = mkdtempSync(join(tmpdir(), 'localflow-backup-'));
const readMap = file => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) || {} : {}; } catch { return {}; } };
const walk = (folder, prefix = '') => existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(join(folder, entry.name), `${prefix}${entry.name}/`) : entry.isFile() ? [`${prefix}${entry.name}`] : []) : [];
const progress = (phase, done, total) => parentPort.postMessage({ progress: { phase, done, total } });
/** Folders of files that the content of one workspace names. */
function named(file) {
  const found = new Set(); if (!existsSync(file)) return found; const db = new DatabaseSync(file, { readOnly: true });
  try { db.exec('PRAGMA busy_timeout=5000'); const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name)); for (const [table, columns] of Object.entries({ documents: ['content', 'rich'], versions: ['snapshot'], page_checkpoints: ['snapshot'], pages: ['metadata'], databases: ['metadata'], database_rows: ['payload'], comment_threads: ['payload'], workspace_meta: ['value'], notes_workspace: ['value'], database_versions: ['metadata', 'rows'], database_deleted: ['payload', 'data'], notes_emoji: ['icon'], page_reactions: ['emoji'], remote_sync_versions: ['content', 'rich'], remote_sync_state: ['data'], remote_sync_inbox: ['data'], import_staging: ['payload'] })) if (tables.has(table)) for (const column of columns.filter(name => db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name=?`).get(name))) for (const row of db.prepare(`SELECT "${column}" AS text FROM "${table}" WHERE instr("${column}",'localflow-asset://')>0`).iterate()) for (const match of row.text.matchAll(/localflow-asset:\/\/([a-f0-9]{32})/g)) found.add(match[1]); } finally { db.close(); }
  return found;
}
/** Every folder of files except those that belong only to other workspaces. */
function folders() {
  const locationsFile = join(notesRoot, 'imports', 'locations.json'), locations = readMap(locationsFile), roots = new Map((existsSync(join(notesRoot, 'imports')) ? readdirSync(join(notesRoot, 'imports'), { withFileTypes: true }) : []).filter(entry => entry.isDirectory() && /^[a-f0-9]{32}$/.test(entry.name)).map(entry => [entry.name, join(notesRoot, 'imports', entry.name)]));
  for (const [id, folder] of Object.entries(locations)) if (/^[a-f0-9]{32}$/.test(id) && existsSync(folder)) roots.set(id, folder);
  if (others.length) { const own = named(database); for (const other of others) for (const id of named(other)) if (!own.has(id)) roots.delete(id); } return roots;
}
function sizes() {
  let count = 0, bytes = 0; for (const [, folder] of folders()) for (const name of walk(folder)) { try { bytes += statSync(join(folder, ...name.split('/'))).size; count++; } catch { /* Gone meanwhile. */ } }
  return { files: count, fileBytes: bytes, databaseBytes: [database, `${database}-wal`].reduce((sum, file) => sum + (existsSync(file) ? statSync(file).size : 0), 0) };
}
/** Files only this workspace uses. Folders the user chose outside LocalFlow are never among them. */
const mine = () => { const theirs = new Set(others.flatMap(other => [...named(other)])); return [...named(database)].filter(id => !theirs.has(id) && existsSync(join(notesRoot, 'imports', id))); };
const forget = () => { for (const id of ids) if (/^[a-f0-9]{32}$/.test(id)) rmSync(join(notesRoot, 'imports', id), { recursive: true, force: true }); return ids.length; };
async function write() {
  progress('Copying the database', 0, 1); const copy = join(temporary, 'workspace.sqlite'), db = new DatabaseSync(database, { readOnly: true });
  try { db.prepare('VACUUM INTO ?').run(copy); } finally { db.close(); }
  const small = new DatabaseSync(copy); let counts; try { counts = { pages: small.prepare("SELECT count(*) AS count FROM pages WHERE json_extract(metadata,'$.kind')='note'").get().count, databases: small.prepare('SELECT count(*) AS count FROM databases').get().count, rows: small.prepare('SELECT count(*) AS count FROM database_rows').get().count }; } finally { small.close(); }
  const list = files ? [...folders()].flatMap(([id, folder]) => walk(folder).map(name => [`files/${id}/${name}`, join(folder, ...name.split('/'))])) : [], part = `${path}.part`, zip = createZip(part); let done = 0;
  try {
    await zip.add('manifest.json', JSON.stringify({ format: 'localflow-backup', version: 1, app: version, createdAt: new Date().toISOString(), counts: { ...counts, files: list.length } }, null, 2)); await zip.addFile('workspace.sqlite', copy);
    for (const [name, file] of list) { await zip.addFile(name, file); if (++done % 20 === 0 || done === list.length) progress('Copying files', done, list.length); }
    const { bytes } = await zip.close(); rmSync(path, { force: true }); renameSync(part, path); return { path, bytes, counts: { ...counts, files: list.length } };
  } catch (error) { zip.abort(); throw error; }
}
function manifest(zip) { const entry = zip.entries.find(entry => entry.name === 'manifest.json'), value = entry && JSON.parse(zip.read(entry).toString('utf8')); if (value?.format !== 'localflow-backup' || !zip.entries.some(entry => entry.name === 'workspace.sqlite')) throw new Error('This is not a LocalFlow backup.'); if (value.version > 1) throw new Error('This backup was made by a newer LocalFlow. Update LocalFlow first.'); return value; }
const openBackup = () => { try { return openZip(path); } catch (error) { if (error.code) throw error; throw new Error('This is not a LocalFlow backup.'); } };
function inspect() { const zip = openBackup(); try { return { path, bytes: statSync(path).size, ...manifest(zip) }; } finally { zip.close(); } }
async function unpack() {
  const zip = openBackup(); try {
    manifest(zip); const target = join(notesRoot, `restore-${process.pid}-${Date.now()}.sqlite`); await zip.save(zip.entries.find(entry => entry.name === 'workspace.sqlite'), target);
    const list = zip.entries.filter(entry => /^files\/[a-f0-9]{32}\/./.test(entry.name)), locationsFile = join(notesRoot, 'imports', 'locations.json'), locations = readMap(locationsFile); let done = 0, changed = false;
    for (const entry of list) { const [, id, ...rest] = entry.name.split('/'); if (locations[id] && !existsSync(locations[id])) { delete locations[id]; changed = true; } const file = join(locations[id] || join(notesRoot, 'imports', id), ...rest); if (!existsSync(file) || statSync(file).size !== entry.size) await zip.save(entry, file); if (++done % 20 === 0 || done === list.length) progress('Restoring files', done, list.length); }
    if (changed) { mkdirSync(join(notesRoot, 'imports'), { recursive: true }); writeFileSync(`${locationsFile}.tmp`, JSON.stringify(locations)); renameSync(`${locationsFile}.tmp`, locationsFile); } return { database: target };
  } finally { zip.close(); }
}
Promise.resolve().then(() => ({ write, inspect, unpack, sizes, mine, forget })[task]()).then(value => parentPort.postMessage({ value }), error => parentPort.postMessage({ error: error.message, code: error.code, path: error.path })).finally(() => rmSync(temporary, { recursive: true, force: true }));
