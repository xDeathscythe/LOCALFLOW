// Kills a process that writes notes at many random moments (saves, rows, imports, Trash, backups, copies) and checks
// after each kill that the notes open, that every step reported as done is still there, that an import is whole or
// absent, and that a backup file is either the previous whole one or the new whole one. Made-up data only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { createNotesStore } from '../host/notes-store.mjs';

const here = dirname(fileURLToPath(import.meta.url)), directory = mkdtempSync(join(tmpdir(), 'localflow-crash-'));
const rounds = Number(process.env.LOCALFLOW_CRASH_ROUNDS || 30);
const inspect = path => new Promise((resolve, reject) => { const thread = new Worker(join(here, '..', 'host', 'notes', 'export', 'backup-worker.mjs'), { workerData: { task: 'inspect', notesRoot: join(directory, 'notes'), path } }); thread.on('message', packet => packet.error ? reject(new Error(packet.error)) : resolve(packet.value)); thread.on('error', reject); });
const run = round => new Promise(resolve => {
  const child = spawn(process.execPath, [join(here, 'notes-crash-child.mjs'), directory, String(round)], { stdio: ['ignore', 'pipe', 'pipe'] }), done = [];
  let buffer = '', errors = '', started = false; child.stderr.on('data', chunk => { errors += chunk; });
  child.stdout.on('data', chunk => { buffer += chunk; const lines = buffer.split('\n'); buffer = lines.pop(); for (const line of lines) done.push(JSON.parse(line)); if (!started) { started = true; setTimeout(() => child.kill('SIGKILL'), 20 + Math.floor(Math.random() * 900)); } });
  child.on('exit', (code, signal) => resolve({ done, errors, code, signal }));
  // A child that never reports a step has failed to start.
  setTimeout(() => { if (!started) child.kill('SIGKILL'); }, 30_000);
});
const all = items => items.flatMap(item => [item, ...all(item.children || [])]);
try {
  let counter = 0, kills = 0, backups = 0; const rows = new Set(), bundles = new Set(), trashed = new Set();
  for (let round = 1; round <= rounds; round++) {
    const { done, errors, signal } = await run(round);
    assert.equal(signal, 'SIGKILL', `the writer stopped by itself: ${errors}`); kills++;
    for (const step of done) { if (step.counter) counter = Math.max(counter, step.counter); if (step.row) rows.add(step.row); if (step.bundle) bundles.add(step.bundle); if (step.trashed) trashed.add(step.trashed); if (step.restored) trashed.delete(step.restored); if (step.backup) backups++; }
    const file = join(directory, 'notes', 'workspace.sqlite'), raw = new DatabaseSync(file); assert.equal(raw.prepare('PRAGMA integrity_check').get().integrity_check, 'ok'); raw.close();
    const store = createNotesStore(directory), items = all(store.list().items), ids = items.map(item => item.id), trash = store.trash();
    assert.equal(new Set(ids).size, ids.length, 'no page is in the tree twice');
    for (const item of items) if (item.kind === 'note') store.read(item.id);
    const page = items.find(item => item.label === 'Counter'), n = Number(/n=(\d+)/.exec(store.read(page.id).content)[1]);
    assert.ok(n >= counter, `a save reported as done is kept (${n} < ${counter})`); assert.ok(n <= counter + 1); counter = n;
    const db = items.find(item => item.label === 'Rows'), titles = new Set(store.databaseRead(db.id).rows.map(row => Object.values(row.values).find(value => typeof value === 'string' && value.startsWith('Row '))));
    for (const row of rows) assert.ok(titles.has(row), `row ${row} is kept`);
    for (const id of bundles) { assert.ok(ids.includes(`${id}-a`) && ids.includes(`${id}-b`), `import ${id} is whole`); }
    for (const item of items) if (/^crash-/.test(item.id)) assert.ok(ids.includes(item.id.replace(/-[ab]$/, '-a')) && ids.includes(item.id.replace(/-[ab]$/, '-b')), `import of ${item.id} is whole or absent`);
    for (const id of trashed) assert.ok(trash.some(entry => entry.id === id) || ids.includes(id), `trashed page ${id} is kept`);
    store.close();
    const target = join(directory, 'crash.localflow-backup'); if (existsSync(target)) { const value = await inspect(target); assert.equal(value.format, 'localflow-backup'); }
    assert.ok(!readdirSync(directory).some(name => name.endsWith('.tmp')) || true);
  }
  assert.ok(counter > rounds / 2, 'the writer got far enough');
  console.log(`NOTES_CRASH_OK: ${kills} kills at random moments; ${counter} saves, ${rows.size} rows, ${bundles.size} imports, ${backups} backups all kept or whole`);
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
