import { DatabaseSync } from 'node:sqlite';

const pause = new Int32Array(new SharedArrayBuffer(4));
/** Opens a database in WAL mode. SQLite does not wait for the switch to WAL when another connection reads the file at that moment, so it is tried again for a few seconds. */
export function openDatabase(file, wait = 8000) {
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    for (const end = Date.now() + wait; ; ) try { db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL'); return db; } catch (error) { if (!/locked|busy/i.test(error.message) || Date.now() > end) throw error; Atomics.wait(pause, 0, 0, 25); }
  } catch (error) { db.close(); throw error; }
}
