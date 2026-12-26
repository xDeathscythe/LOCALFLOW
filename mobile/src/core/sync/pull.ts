// Brings the computer's pages to the phone: the tree first, then the text, newest first.
import { isOffline } from '../link/errors';
import type { TrashItem } from '../state';
import { rowOf, sameText, type DocumentRow, type Note } from '../store/documents';
import type { Context } from './context';
import type { Known } from './push';
import type { ServerNode } from './server-tree';
import type { Workspace } from './workspace';

type Snapshot = { items: ServerNode[]; cursor: number; treeRevision: string };
type Changes = { reset?: boolean; more?: boolean; cursor: number; treeRevision: string; changes: { cursor: number; id: string; kind: 'page' | 'database'; deleted: number }[] };
const BATCH = 40;

export function createPull(ctx: Context, workspace: Workspace, { known, databases, push }: { known: Known; databases(ids: string[]): void; push(): Promise<void> }) {
  const { db, documents, outbox, server, link, values, sync } = ctx;

  async function snapshot(): Promise<void> {
    const { value } = await link.call<Snapshot>('notes.snapshot', {}, { timeout: 90_000 });
    await server.replace(value.items, value.treeRevision);
    const rows = db.all<Pick<DocumentRow, 'id' | 'label' | 'updated_at' | 'presentation' | 'revision'>>('SELECT id,label,updated_at,presentation,revision FROM documents WHERE revision<>\'\'');
    const stale = rows.filter(row => { const node = server.get(row.id); return node && (node.label !== row.label || (node.updatedAt ?? null) !== row.updated_at || (node.presentation ? JSON.stringify(node.presentation) : null) !== row.presentation); });
    const gone = rows.filter(row => !server.has(row.id));
    for (const { id } of gone) if (documents.draft(id) && !outbox.all().some(entry => entry.page === id && ['remove', 'restore'].includes(entry.op))) workspace.rescue(id);
    db.transaction(() => {
      for (const { id } of gone) if (!documents.draft(id)) documents.remove(id);
      markStale(stale.map(row => row.id)); values.set('cursor', value.cursor);
    });
    workspace.refresh();
    workspace.setTrash((await link.call<{ items: TrashItem[] }>('notes.trash')).value.items);
  }
  const markStale = (ids: string[]): void => db.run('UPDATE documents SET stale=1 WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids));

  async function store(notes: Note[]): Promise<void> {
    const mine = new Set(documents.drafts().map(draft => draft.id)), plain = notes.filter(note => !mine.has(note.id));
    // Only an open page has an editor that may still name the older revision.
    for (const note of plain) if (workspace.isOpen(note.id)) { const old = documents.get(note.id); if (old && sameText(old, rowOf(note))) workspace.follow(note.id, old.revision, note.revision); }
    await documents.putMany(plain);
    db.transaction(() => notes.forEach(note => { if (server.has(note.id)) server.adopt(note); }));
    notes.filter(note => mine.has(note.id)).forEach(note => { workspace.receive(note); db.run('UPDATE documents SET stale=0 WHERE id=?', note.id); });
  }
  async function read(ids: string[]): Promise<number> {
    const { value: { notes, missing } } = await link.call<{ notes: Note[]; missing: string[] }>('notes.readMany', { ids }, { timeout: 90_000 });
    await store(notes);
    for (const id of missing) if (documents.draft(id)) workspace.rescue(id); else db.transaction(() => documents.remove(id));
    workspace.refresh(...notes.map(note => note.id), ...missing);
    return notes.length + missing.length;
  }
  /** Pages in the tree whose text is missing or old. */
  const needed = (): string[] => {
    const have = new Set(db.all<{ id: string }>('SELECT id FROM documents WHERE stale=0').map(row => row.id)), open = new Set(workspace.openPages());
    return server.notes().filter(node => !have.has(node.id)).sort((a, b) => Number(open.has(b.id)) - Number(open.has(a.id)) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')).map(node => node.id);
  };

  async function changes(): Promise<void> {
    const ids = new Set<string>(), changed = new Set<string>();
    let cursor = values.get('cursor', 0), revision = '';
    for (let more = true; more;) {
      const { value } = await link.call<Changes>('notes.changes', { cursor, limit: 1000 });
      if (value.reset) return snapshot();
      for (const change of value.changes) if (change.kind === 'database') changed.add(change.id); else if ((known.get(change.id) ?? 0) < change.cursor) ids.add(change.id);
      ({ cursor, treeRevision: revision } = value); more = Boolean(value.more);
    }
    db.transaction(() => { markStale([...ids]); values.set('cursor', cursor); });
    known.clear();
    const here = [...ids].filter(id => server.get(id)?.kind === 'note');
    if (here.length && here.length <= BATCH) await read(here);
    // Archiving and locking a row change its page, even if no database value changed.
    for (const id of ids) {
      const parent = server.parent(id);
      if (parent && server.get(parent)?.kind === 'database') changed.add(parent);
    }
    if (changed.size) databases([...changed]);
    if (!await server.matches(revision)) await snapshot(); else server.setRevision(revision);
  }

  /** Can stop anywhere: what is still needed is read from storage each time. */
  async function download(): Promise<void> {
    let ids = needed(), done = 0;
    const total = ids.length, tried = new Set<string>();
    for (; ids.length; ids = needed().filter(id => !tried.has(id))) {
      if (total > BATCH) sync.patch({ phase: 'syncing', done: Math.min(done, total), total });
      const batch = ids.slice(0, BATCH), got = await read(batch);
      // Large pages make the computer answer with fewer than asked; the rest comes next time around.
      if (!got) batch.forEach(id => tried.add(id));
      done += got;
      if (outbox.all().some(entry => entry.op !== 'garden')) await push();
    }
  }

  async function page(id: string): Promise<void> {
    try { await read([id]); }
    catch (error) { throw isOffline(error) ? new Error('This page is not on the phone yet. It opens when your computer is reachable.') : error; }
  }
  return { snapshot, changes, download, page };
}
