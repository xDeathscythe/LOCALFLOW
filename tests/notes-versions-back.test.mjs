// Notes written by the code of earlier releases open unchanged: 0.1.118 (index.json and the pages folder), 0.3.18 and
// 0.3.23 (workspace.sqlite). tests/fixtures/notes-before/<version> was made by the code of that release with made-up data,
// expected.json is what that release itself read back. When the repository has the 0.3.23 commit, its code also opens
// the notes again after this version used them, which is what going back to 0.3.23 does.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url)), fixtures = join(here, 'fixtures', 'notes-before'), directory = mkdtempSync(join(tmpdir(), 'localflow-versions-'));
const current = join(here, '..', 'host', 'notes-store.mjs'), cleanups = [];
/** Everything a store reads, in a form that every version has. */
async function dump(module, folder) {
  const { createNotesStore } = await import(pathToFileURL(module).href), store = createNotesStore(folder);
  try {
    const out = { tree: [], pages: {}, databases: {}, trash: store.trash(), history: {} }, strip = ({ id, kind, label, children = [] }) => ({ id, kind, label, children: children.map(strip) });
    const list = store.list().items; out.tree = list.map(strip);
    const visit = items => items.forEach(item => {
      if (item.kind === 'note') { const { content, document, html, label } = store.read(item.id); out.pages[item.id] = { label, content, document: document ?? null, html: html ?? null }; out.history[item.id] = store.history(item.id).map(version => version.preview); }
      if (item.kind === 'database') { const value = store.databaseRead(item.id); out.databases[item.id] = { properties: value.properties.map(property => [property.id, property.name, property.type]), rows: value.rows.map(row => ({ id: row.id, values: row.values })) }; }
      visit(item.children || []);
    });
    visit(list); return out;
  } finally { store.close?.(); }
}
const files = folder => Object.fromEntries(readdirSync(folder, { recursive: true }).filter(name => statSync(join(folder, name)).isFile()).map(name => [name, createHash('sha256').update(readFileSync(join(folder, name))).digest('hex')]));
try {
  for (const version of readdirSync(fixtures).sort()) {
    const folder = join(directory, version); cpSync(join(fixtures, version), folder, { recursive: true });
    const expected = JSON.parse(readFileSync(join(folder, 'expected.json'), 'utf8')), legacy = existsSync(join(folder, 'notes', 'index.json')), before = legacy ? files(join(folder, 'notes', 'pages')) : null;
    assert.deepEqual(await dump(current, folder), expected, `notes of ${version} open unchanged`);
    // Opening twice changes nothing, and the files of the old form stay as they were as a recovery copy.
    assert.deepEqual(await dump(current, folder), expected);
    if (legacy) assert.deepEqual(files(join(folder, 'notes', 'pages')), before, 'the old page files are not touched');
  }
  // Back to 0.3.23: its own code reads everything after this version saved, archived, locked and named versions.
  const release = 'b49b0f9';
  let available = true; try { execFileSync('git', ['cat-file', '-e', `${release}^{commit}`], { cwd: here, stdio: 'ignore' }); } catch { available = false; }
  if (available) {
    // Inside node_modules/.cache, so that the old code finds the packages it imports without a link.
    const old = join(here, '..', 'node_modules', '.cache', `localflow-release-0.3.23-${process.pid}`); rmSync(old, { recursive: true, force: true }); mkdirSync(old, { recursive: true }); cleanups.push(() => rmSync(old, { recursive: true, force: true })); execFileSync('git', ['archive', '--format=tar', '-o', join(directory, 'old.tar'), release, 'host'], { cwd: join(here, '..') }); execFileSync('tar', ['-xf', join(directory, 'old.tar')], { cwd: old });
    const folder = join(directory, 'back'); cpSync(join(fixtures, '0.3.23'), folder, { recursive: true });
    const { createNotesStore } = await import(pathToFileURL(current).href), store = createNotesStore(folder), page = store.list().items.find(item => item.kind === 'note');
    store.save({ ...store.read(page.id), content: 'Saved by the new version' }); const archived = store.create({ label: 'Archived', content: 'kept' }); store.pageArchive({ id: archived.id, archived: true });
    const locked = store.create({ label: 'Locked', content: 'fixed' }); store.pageLock({ id: locked.id, locked: true }); store.versionName({ id: page.id, revision: store.read(page.id).revision, name: 'Named' }); store.close();
    const seen = await dump(join(old, 'host', 'notes-store.mjs'), folder);
    assert.equal(seen.pages[page.id].content, 'Saved by the new version'); assert.equal(seen.pages[archived.id].content, 'kept'); assert.equal(seen.pages[locked.id].content, 'fixed');
    for (const [id, value] of Object.entries(expected0323(fixtures).pages)) if (id !== page.id) assert.deepEqual(seen.pages[id], value, 'every other page reads the same in 0.3.23');
    console.log('NOTES_VERSIONS_BACK_OK: 0.1.118, 0.3.18 and 0.3.23 notes open unchanged; 0.3.23 reads them again after this version');
  } else console.log('NOTES_VERSIONS_BACK_OK: 0.1.118, 0.3.18 and 0.3.23 notes open unchanged (the 0.3.23 commit is not in this checkout, so going back was not run)');
} finally { for (const clean of cleanups) clean(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
function expected0323(folder) { return JSON.parse(readFileSync(join(folder, '0.3.23', 'expected.json'), 'utf8')); }
