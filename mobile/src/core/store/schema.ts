import type { Database } from '../platform/types';

// One entry per released version of the storage; only ever append.
const MIGRATIONS = [`
  CREATE TABLE kv(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
  -- The computer's tree as it last sent it. Local edits are replayed over it from the outbox.
  CREATE TABLE pages(id TEXT PRIMARY KEY, parent TEXT, position INTEGER NOT NULL, data TEXT NOT NULL, round INTEGER NOT NULL) WITHOUT ROWID;
  -- The computer's version of each page. The owner's unsent version is in drafts.
  CREATE TABLE documents(n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, label TEXT NOT NULL, content TEXT NOT NULL, document TEXT, html TEXT, presentation TEXT, revision TEXT NOT NULL, updated_at TEXT, stale INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE drafts(id TEXT PRIMARY KEY, label TEXT NOT NULL, content TEXT NOT NULL, document TEXT, html TEXT, presentation TEXT, base TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE conflicts(id TEXT PRIMARY KEY, note TEXT NOT NULL);
  -- sent holds the exact request, so a repeat after a lost answer is recognized by the computer.
  CREATE TABLE outbox(seq INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, page TEXT NOT NULL, value TEXT NOT NULL, sent TEXT);
  CREATE TABLE aliases(id TEXT PRIMARY KEY, real TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE recordings(id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE gardens(id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE results(key TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE VIRTUAL TABLE search USING fts5(body, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2');
`];

export function migrate(db: Database): Database {
  const { user_version: version } = db.get<{ user_version: number }>('PRAGMA user_version')!;
  if (version > MIGRATIONS.length) throw new Error('These pages were saved by a newer version of LocalFlow. Update the app.');
  MIGRATIONS.slice(version).forEach((sql, i) => db.transaction(() => { db.exec(sql); db.exec(`PRAGMA user_version=${version + i + 1}`); }));
  return db;
}

export type Values = { get<T>(key: string, otherwise: T): T; set(key: string, value: unknown): void };
export const createValues = (db: Database): Values => ({
  get<T>(key: string, otherwise: T): T { const row = db.get<{ value: string }>('SELECT value FROM kv WHERE key=?', key); return row ? JSON.parse(row.value) as T : otherwise; },
  set: (key, value) => db.run('INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value)),
});
