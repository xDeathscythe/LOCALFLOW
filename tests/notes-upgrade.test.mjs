// Notes of version 0.3.23 open unchanged: the database is brought into its earlier form (without the new tables,
// triggers and fields), opened again and compared.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createNotesStore } from '../host/notes-store.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-upgrade-')), earlier = new Set(['workspace_meta', 'pages', 'documents', 'versions', 'databases', 'database_rows', 'database_sizes', 'database_search', 'remote_sync_changes', 'remote_sync_operations']);
try {
  let store = createNotesStore(join(directory, 'made')); const page = store.create({ label: 'Старе белешке', content: 'Text with **words**', html: '<p>Text with <strong>words</strong></p>' }), folder = store.create({ kind: 'folder', label: 'Folder' }), inside = store.create({ label: 'Inside', parentId: folder.id, content: `see localflow-note://${page.id}` }), db = store.create({ kind: 'database', label: 'Table' });
  store.databaseAddRow({ id: db.id, label: 'Row one' }); store.save({ ...store.read(page.id), content: 'Second text', html: undefined, document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Second text' }] }] } }); const gone = store.create({ label: 'Deleted' }); store.remove(gone.id); store.close();
  mkdirSync(join(directory, 'old', 'notes'), { recursive: true }); const file = join(directory, 'old', 'notes', 'workspace.sqlite'); copyFileSync(join(directory, 'made', 'notes', 'workspace.sqlite'), file); const raw = new DatabaseSync(file);
  for (const { name } of raw.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND (name LIKE 'search_%' OR name LIKE 'remote_sync_note_%')").all()) raw.exec(`DROP TRIGGER "${name}"`); raw.exec('DROP TABLE search_text'); for (const { name } of raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) if (!earlier.has(name)) raw.exec(`DROP TABLE IF EXISTS "${name}"`);
  raw.exec("UPDATE pages SET metadata=json_remove(metadata,'$.createdAt')"); const pages = raw.prepare('SELECT * FROM pages ORDER BY id').all(), documents = raw.prepare('SELECT * FROM documents ORDER BY id').all(), rows = raw.prepare('SELECT * FROM database_rows').all(); raw.close();
  store = createNotesStore(join(directory, 'old')); assert.deepEqual(store.read(page.id).document.content[0].content[0].text, 'Second text'); assert.equal(store.history(page.id).length, 1); assert.equal(store.trashList({})[0].label, 'Deleted'); assert.equal(store.databaseRead(db.id).rows.length, 1);
  assert.deepEqual(store.search({ query: 'белешке' }).results.map(result => result.id), [page.id]); assert.deepEqual(store.backlinks({ id: page.id }).map(link => link.id), [inside.id]); assert.equal(store.workspaceRead().sections.length, 3); assert.equal(store.pageInfo({ id: page.id }).createdAt, undefined); store.pagesRestore({ ids: [gone.id] }); store.pagesRemove({ ids: [gone.id] }); store.close();
  // Opening it wrote nothing into the pages themselves.
  const after = new DatabaseSync(file); assert.deepEqual(after.prepare('SELECT * FROM documents ORDER BY id').all(), documents); assert.deepEqual(after.prepare('SELECT * FROM pages ORDER BY id').all(), pages); assert.deepEqual(after.prepare('SELECT * FROM database_rows').all(), rows); after.close();
  console.log('NOTES_UPGRADE_OK: a 0.3.23 database opens unchanged and gets its search, links and workspace data');
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
