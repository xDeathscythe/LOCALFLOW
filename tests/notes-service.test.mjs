// The worker that stores the notes: it waits for a file another reader holds for a moment, says why it failed, and
// starts again with the next request instead of leaving Notes dead until LocalFlow is restarted. Made-up data only.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createNotesService } from '../host/notes-service.mjs';

const workers = []; process.on('worker', worker => workers.push(worker));
const directory = mkdtempSync(join(tmpdir(), 'localflow-notes-service-')), wait = ms => new Promise(done => setTimeout(done, ms));
try {
  { // A new file that another connection holds while the worker opens it.
    const root = join(directory, 'held'); mkdirSync(root, { recursive: true }); const other = new DatabaseSync(join(root, 'workspace.sqlite')); other.exec('CREATE TABLE before(a)'); other.exec('BEGIN EXCLUSIVE');
    const notes = createNotesService(directory, () => {}, root), listed = notes.create({ label: 'Waited' }); await wait(700); other.exec('COMMIT'); other.close(); await listed; assert.equal((await notes.list()).items[0].label, 'Waited'); await notes.close();
  }
  { // It cannot open: the real reason is told, and once that is gone the same service works.
    const root = join(directory, 'broken'); writeFileSync(root, 'a file where the folder should be'); const notes = createNotesService(directory, () => {}, root);
    await assert.rejects(notes.list(), error => /^E[A-Z]+:/.test(error.message)); rmSync(root); const made = await notes.create({ label: 'Back again' }); assert.equal((await notes.read(made.id)).label, 'Back again');
    // Killed in the middle: the waiting request fails, the next one runs, what was stored is there.
    const lost = notes.list(), gone = assert.rejects(lost, /stopped/); await workers.at(-1).terminate(); await gone; assert.equal((await notes.list()).items[0].label, 'Back again'); await notes.close(); await assert.rejects(notes.list(), /closed/);
  }
  { // A store that fails at every start is not started without end.
    const root = join(directory, 'never'); writeFileSync(root, 'x'); const notes = createNotesService(directory, () => {}, root), started = Date.now(); for (let i = 0; i < 40; i++) await assert.rejects(notes.list()); assert(notes.starts() <= 6, `${notes.starts()} starts`); assert(Date.now() - started < 10_000); await notes.close().catch(() => {});
  }
  console.log('NOTES_SERVICE_OK: waits for a held file, tells the reason, starts again, not without end');
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
