import type { Database } from '../platform/types';
import { searchText } from '../text';
import type { NodeKind, Presentation } from '../types';

/** A page as the computer sends it. */
export type Note = { id: string; kind: NodeKind; label: string; content: string; document?: unknown; html?: string | null; presentation?: Presentation; revision: string; updatedAt?: string; [key: string]: unknown };
export type Row = { id: string; label: string; content: string; document: string | null; html: string | null; presentation: string | null };
export type DocumentRow = Row & { revision: string; updated_at: string | null; stale: number };
export type Draft = Row & { base: string; version: number; updated_at: string };

const json = (value: unknown): string | null => value === undefined || value === null ? null : JSON.stringify(value);
export const rowOf = (note: Note): Row => ({ id: note.id, label: note.label, content: note.content, document: json(note.document), html: note.html ?? null, presentation: json(note.presentation) });
export const sameText = (a: Row, b: Row): boolean => a.content === b.content && a.document === b.document && (a.html ?? null) === (b.html ?? null);
export const sameRow = (a: Row, b: Row): boolean => sameText(a, b) && a.label === b.label && a.presentation === b.presentation;

export type Documents = {
  get(id: string): DocumentRow | undefined; draft(id: string): Draft | undefined; conflict(id: string): Note | undefined;
  put(row: Row, revision: string, updatedAt?: string): void;
  /** Many pages at once, away from the JavaScript thread. */
  putMany(notes: Note[]): Promise<void>;
  remove(id: string): void;
  setDraft(draft: Draft): void; dropDraft(id: string): void;
  setConflict(id: string, note: Note | null): void;
  drafts(): Draft[];
};
export function createDocuments(db: Database): Documents {
  // The index keeps the owner's words too, so an unsent page can be found.
  const index = (id: string, label: string, content: string): void => db.run('INSERT OR REPLACE INTO search(rowid,body) SELECT n,? FROM documents WHERE id=?', searchText(`${label}\n${content}`), id);
  return {
    get: id => db.get<DocumentRow>('SELECT * FROM documents WHERE id=?', id),
    draft: id => db.get<Draft>('SELECT * FROM drafts WHERE id=?', id),
    conflict(id) { const row = db.get<{ note: string }>('SELECT note FROM conflicts WHERE id=?', id); return row && JSON.parse(row.note) as Note; },
    put({ id, label, content, document, html, presentation }, revision, updatedAt) {
      db.run(`INSERT INTO documents(id,label,content,document,html,presentation,revision,updated_at) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET label=excluded.label,content=excluded.content,document=excluded.document,html=excluded.html,presentation=excluded.presentation,revision=excluded.revision,updated_at=excluded.updated_at,stale=0`,
      id, label, content, document, html, presentation, revision, updatedAt ?? null);
      index(id, label, content);
    },
    async putMany(notes) {
      if (!notes.length) return;
      const rows = JSON.stringify(notes.map(note => ({ ...rowOf(note), revision: note.revision, updatedAt: note.updatedAt ?? null, body: searchText(`${note.label}\n${note.content}`) })));
      // Marked stale until the search index has them, so an interrupted batch is fetched again.
      await db.runAsync(`INSERT INTO documents(id,label,content,document,html,presentation,revision,updated_at,stale)
        SELECT value->>'id',value->>'label',value->>'content',value->>'document',value->>'html',value->>'presentation',value->>'revision',value->>'updatedAt',1 FROM json_each(?) WHERE true
        ON CONFLICT(id) DO UPDATE SET label=excluded.label,content=excluded.content,document=excluded.document,html=excluded.html,presentation=excluded.presentation,revision=excluded.revision,updated_at=excluded.updated_at,stale=1`, rows);
      await db.runAsync(`INSERT OR REPLACE INTO search(rowid,body) SELECT d.n,j.value->>'body' FROM json_each(?) j JOIN documents d ON d.id=j.value->>'id' WHERE d.id NOT IN (SELECT id FROM drafts)`, rows);
      await db.runAsync(`UPDATE documents SET stale=0 WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(notes.map(note => note.id)));
    },
    remove(id) { db.run('DELETE FROM search WHERE rowid=(SELECT n FROM documents WHERE id=?)', id); db.run('DELETE FROM documents WHERE id=?', id); },
    setDraft({ id, label, content, document, html, presentation, base, version, updated_at }) {
      db.run('INSERT OR REPLACE INTO drafts VALUES(?,?,?,?,?,?,?,?,?)', id, label, content, document, html, presentation, base, version, updated_at);
      index(id, label, content);
    },
    dropDraft: id => db.run('DELETE FROM drafts WHERE id=?', id),
    setConflict: (id, note) => note ? db.run('INSERT OR REPLACE INTO conflicts VALUES(?,?)', id, JSON.stringify(note)) : db.run('DELETE FROM conflicts WHERE id=?', id),
    drafts: () => db.all<Draft>('SELECT * FROM drafts'),
  };
}
