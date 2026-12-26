// Nothing the user wrote may get lost: conflicting saves, files that other workspaces still use, backups that hold every
// file a workspace names, and the map of linked file folders. Made-up data in temporary folders only.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { createNotesStore } from '../host/notes-store.mjs';

const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const directory = mkdtempSync(join(tmpdir(), 'localflow-data-safety-'));
const worker = data => new Promise((resolve, reject) => { const thread = new Worker(join(here, '..', 'host', 'notes', 'export', 'backup-worker.mjs'), { workerData: data }); thread.on('message', packet => { if (packet.error) reject(new Error(packet.error)); else if (!packet.progress) resolve(packet.value); }); thread.on('error', reject); });
const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
try {
  // 0. A page renamed or given an icon elsewhere while somebody writes in it: the text is saved, the new title and look stay.
  {
    const store = createNotesStore(join(directory, 'renamed')), page = store.create({ label: 'Old title', content: 'Start', document: doc('Start') });
    let open = store.read(page.id); store.rename({ id: page.id, label: 'New title' }); let saved = store.save({ ...open, content: 'Typed meanwhile', document: doc('Typed meanwhile') });
    assert.equal(saved.label, 'New title'); assert.equal(store.read(page.id).content, 'Typed meanwhile'); assert.equal(store.list().items[0].label, 'New title');
    open = saved; store.save({ ...store.read(page.id), presentation: { iconText: '🌱' } }); saved = store.save({ ...open, content: 'And more', document: doc('And more') }); assert.equal(saved.presentation.iconText, '🌱'); assert.equal(store.read(page.id).content, 'And more');
    // A new title typed here and an icon set there: both.
    open = saved; store.save({ ...store.read(page.id), presentation: { iconText: '🌻' } }); saved = store.save({ ...open, label: 'Title from here' }); assert.equal(saved.label, 'Title from here'); assert.equal(saved.presentation.iconText, '🌻');
    // Two different titles, or other text there: refused as before.
    open = saved; store.rename({ id: page.id, label: 'Title from there' }); assert.throws(() => store.save({ ...open, label: 'Another one' }), /changed elsewhere/);
    open = store.read(page.id); store.save({ ...open, content: 'Other text', document: doc('Other text') }); store.rename({ id: page.id, label: 'Again' }); assert.throws(() => store.save({ ...open, content: 'Mine', document: doc('Mine') }), /changed elsewhere/); store.close();
  }
  // 1. Two editors on one page (tab and side peek, a page window, a quick note, AI or sync): the later save is refused,
  //    and its text is kept in the page history, so that closing the peek or reloading never throws it away.
  {
    const store = createNotesStore(join(directory, 'conflict'));
    const page = store.create({ label: 'Shared page', content: 'Start', document: doc('Start') });
    const peek = store.read(page.id), tab = store.read(page.id);
    store.save({ ...tab, content: 'Written in the tab', document: doc('Written in the tab') });
    assert.throws(() => store.save({ ...peek, content: 'Written in the peek', document: doc('Written in the peek') }), /changed elsewhere/);
    // Retries while typing go on: the newest refused text is the one that is kept, once per page state it began from.
    assert.throws(() => store.save({ ...peek, content: 'Written in the peek, longer', document: doc('Written in the peek, longer') }), /changed elsewhere/);
    const kept = store.versionList({ id: page.id }).filter(version => version.name?.startsWith('Unsaved'));
    assert.equal(kept.length, 1, 'the refused draft is in the page history');
    const draft = store.versionRead({ id: page.id, revision: kept[0].revision });
    assert.equal(draft.content, 'Written in the peek, longer'); assert.deepEqual(draft.document, doc('Written in the peek, longer'));
    assert.equal(store.read(page.id).content, 'Written in the tab', 'the saved text stays');
    // It can be restored like any version.
    store.versionRestore({ id: page.id, revision: kept[0].revision }); assert.equal(store.read(page.id).content, 'Written in the peek, longer');
    // A refused save that holds nothing new keeps nothing.
    const stale = store.read(page.id); store.save({ ...stale, content: 'Newest' }); assert.throws(() => store.save({ ...stale, content: 'Newest' }), /changed elsewhere/);
    assert.equal(store.versionList({ id: page.id }).filter(version => version.name?.startsWith('Unsaved')).length, 1);
    store.close();
  }

  // 2. Two workspaces share the folder of files. A file that the other workspace still names, even only in a database
  //    version, a deleted property, its emoji or the stored copy of a synced page, is neither deleted with this workspace
  //    nor left out of the other workspace's backup.
  {
    const notesRoot = join(directory, 'shared', 'notes'), first = createNotesStore(join(directory, 'shared'), () => {}, notesRoot);
    const secondRoot = join(notesRoot, 'workspaces', 'abcdef0123456789'), second = createNotesStore(join(directory, 'shared'), () => {}, secondRoot);
    const ids = Array.from({ length: 5 }, (_, index) => String(index).repeat(32).slice(0, 32).replace(/\d/g, digit => 'abcde'[digit]));
    for (const id of ids) { mkdirSync(join(notesRoot, 'imports', id), { recursive: true }); writeFileSync(join(notesRoot, 'imports', id, 'file.png'), `picture ${id}`); }
    const url = id => `localflow-asset://${id}/file.png`;
    // The first workspace names every file on a page.
    first.create({ label: 'Uses all', content: ids.map(id => `![](${url(id)})`).join('\n') });
    // The second names them only where history and libraries keep them.
    const db = second.create({ kind: 'database', label: 'Files' }); let meta = second.databaseRead(db.id);
    second.databasePatch({ id: db.id, revision: meta.revision, properties: [...meta.properties, { id: 'f', name: 'Files', type: 'files' }] });
    const row = second.databaseAddRow({ id: db.id, label: 'Row' }); meta = second.databaseRead(db.id);
    const rowId = meta.rows[0].id; void row;
    second.databasePatch({ id: db.id, revision: meta.revision, rows: [{ id: rowId, values: { f: [{ name: 'a', url: url(ids[0]) }] } }] }); meta = second.databaseRead(db.id);
    second.databasePatch({ id: db.id, revision: meta.revision, rows: [{ id: rowId, values: { f: [{ name: 'b', url: url(ids[1]) }] } }] }); meta = second.databaseRead(db.id);
    // Deleting the property keeps its values for "restore property"; the earlier value lives on in the database history.
    second.databasePatch({ id: db.id, revision: meta.revision, properties: meta.properties.filter(property => property.id !== 'f') });
    second.emojiSave({ name: 'mine', icon: url(ids[2]) });
    const raw = second.db || null; void raw;
    first.close(); second.close();
    const { DatabaseSync } = await import('node:sqlite'), direct = new DatabaseSync(join(secondRoot, 'workspace.sqlite'));
    const emoji = direct.prepare("SELECT count(*) AS count FROM notes_emoji WHERE icon LIKE '%' || ? || '%'").get(ids[2]).count;
    if (!emoji) direct.prepare('INSERT INTO notes_emoji VALUES(?,?,?)').run('mine', url(ids[2]), new Date().toISOString());
    direct.exec('CREATE TABLE IF NOT EXISTS remote_sync_versions(id TEXT NOT NULL,hash TEXT NOT NULL,content TEXT NOT NULL,rich TEXT,PRIMARY KEY(id,hash))');
    direct.prepare('INSERT INTO remote_sync_versions VALUES(?,?,?,?)').run('page', 'h', `![](${url(ids[3])})`, null); direct.close();
    const firstDb = join(notesRoot, 'workspace.sqlite'), secondDb = join(secondRoot, 'workspace.sqlite');
    const deletable = await worker({ task: 'mine', notesRoot, database: firstDb, others: [secondDb] });
    assert.deepEqual(deletable.sort(), [ids[4]], 'only the file nobody else names may go with the first workspace');
    const target = join(directory, 'second.localflow-backup');
    const made = await worker({ task: 'write', notesRoot, path: target, database: secondDb, others: [firstDb], version: 'test' });
    assert.equal(made.counts.files, 4, 'the backup of the second workspace holds the four files it names');
  }

  // 3. The map of linked file folders is written whole or not at all, and a damaged map does not hide every picture.
  {
    const notesRoot = join(directory, 'map', 'notes'), id = 'f'.repeat(32); mkdirSync(join(notesRoot, 'imports', id), { recursive: true }); writeFileSync(join(notesRoot, 'imports', id, 'a.png'), 'png');
    writeFileSync(join(notesRoot, 'imports', 'locations.json'), '');
    const { resolveAsset } = require('../host/notes/asset-path.cjs');
    assert.equal(resolveAsset(notesRoot, `localflow-asset://${id}/a.png`), join(notesRoot, 'imports', id, 'a.png'));
    const sources = ['host/notes/export/backup-worker.mjs', 'host/sync/files.mjs'].map(file => readFileSync(join(here, '..', file), 'utf8'));
    for (const source of sources) assert.doesNotMatch(source, /writeFile(Sync)?\((locationsFile|map),/, 'locations.json is replaced in one step');
  }
  // 4. Importing the same export again brings back a page from the Trash. Sub-pages the user wrote there stay in the
  //    Trash, and a page that came back is never restored a second time beside itself.
  {
    const store = createNotesStore(join(directory, 'reimport')), parent = 'imp-parent', child = 'imp-child';
    const once = (job, items, pages) => { store.importStage({ job, pages }); return store.importCommit({ job, items, sourceId: `export-${job}` }); };
    const items = [{ id: parent, kind: 'note', label: 'Imported', children: [{ id: child, kind: 'note', label: 'Imported child' }] }], pages = [{ id: parent, content: 'From Notion' }, { id: child, content: 'Child from Notion' }];
    once('a', items, pages);
    const mine = store.create({ label: 'My own notes', parentId: parent, content: 'Written here, not in Notion' });
    store.remove(parent);
    once('b', items, pages);
    const trash = store.trashList({}).map(entry => entry.id);
    assert.ok(trash.includes(mine.id) || store.list().items.some(function has(item) { return item.id === mine.id || (item.children || []).some(has); }), 'the own sub-page is still there');
    assert.equal(store.trashPreview({ id: mine.id }).content, 'Written here, not in Notion'); store.restore(mine.id); assert.equal(store.read(mine.id).content, 'Written here, not in Notion');
    // A page in the Trash whose sub-page came back by itself: restoring it does not put that sub-page there twice.
    store.remove(parent); once('c', [{ id: child, kind: 'note', label: 'Imported child' }], [{ id: child, content: 'Child again' }]);
    store.restore(parent);
    const count = (list, id) => list.reduce((sum, item) => sum + (item.id === id ? 1 : 0) + count(item.children || [], id), 0);
    assert.equal(count(store.list().items, child), 1, 'each page is in the tree once');
    store.close();
    const again = createNotesStore(join(directory, 'reimport')); assert.equal(count(again.list().items, child), 1); again.close();
  }
  // 5. A backup restored into another profile holds the same content in every table and every file, byte for byte.
  {
    const { DatabaseSync } = await import('node:sqlite'), { createHash } = await import('node:crypto');
    const from = join(directory, 'backup-from'), to = join(directory, 'backup-to'), store = createNotesStore(from), asset = '1'.repeat(32);
    mkdirSync(join(from, 'notes', 'imports', asset), { recursive: true }); writeFileSync(join(from, 'notes', 'imports', asset, 'scan.pdf'), Buffer.from([0, 1, 2, 255, 13, 10]));
    const page = store.create({ label: 'Ünïcode 🌍 page', content: `Text ![](localflow-asset://${asset}/scan.pdf)`, document: doc('Rich text') });
    store.save({ ...store.read(page.id), content: 'Second', document: doc('Second') }); store.versionName({ id: page.id, revision: store.read(page.id).revision, name: 'Kept' });
    store.commentsSave({ pageId: page.id, thread: { id: 'thread-1', kind: 'page', comments: [{ id: 'comment-1', text: 'A comment', by: 'Me', createdAt: new Date().toISOString() }] } });
    const db = store.create({ kind: 'database', label: 'Table' }); store.databaseAddRow({ id: db.id, label: 'Row' }); store.emojiSave({ name: 'own', icon: `localflow-asset://${asset}/scan.pdf` });
    const gone = store.create({ label: 'In the Trash', content: 'bin' }); store.remove(gone.id); store.workspaceSave({ favorites: [page.id], settings: { user: { name: 'Tester' } } });
    store.close();
    const file = join(directory, 'full.localflow-backup'); await worker({ task: 'write', notesRoot: join(from, 'notes'), path: file, version: 'test' });
    createNotesStore(to).close(); const { database } = await worker({ task: 'unpack', notesRoot: join(to, 'notes'), path: file });
    const target = createNotesStore(to); target.backupRestore({ path: database }); target.close(); rmSync(database, { force: true });
    const derived = /^(sqlite_|search_|page_links|page_reminders|attachment_|import_staging|remote_sync_|database_search)/, tables = path => { const raw = new DatabaseSync(path, { readOnly: true }); try { return Object.fromEntries(raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND sql NOT LIKE 'CREATE VIRTUAL%'").all().map(row => row.name).filter(name => !derived.test(name)).sort().map(name => [name, raw.prepare(`SELECT * FROM "${name}"`).all().map(row => JSON.stringify(row)).sort()])); } finally { raw.close(); } };
    const before = tables(join(from, 'notes', 'workspace.sqlite')), after = tables(join(to, 'notes', 'workspace.sqlite'));
    for (const name of Object.keys(before)) assert.deepEqual(after[name], before[name], `table ${name} is restored exactly`);
    const sum = folder => Object.fromEntries(readdirSync(folder, { recursive: true }).filter(name => !name.endsWith('locations.json') && existsSync(join(folder, name)) && !require('node:fs').statSync(join(folder, name)).isDirectory()).map(name => [name.replace(/\\/g, '/'), createHash('sha256').update(readFileSync(join(folder, name))).digest('hex')]));
    assert.deepEqual(sum(join(to, 'notes', 'imports')), sum(join(from, 'notes', 'imports')), 'every file comes back byte for byte');
  }
  console.log('NOTES_DATA_SAFETY_OK: refused drafts stay in the history, shared files stay, backups are whole');
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
void existsSync; void readdirSync;
