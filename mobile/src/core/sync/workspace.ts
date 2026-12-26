// The owner's side of the pages: every edit is saved here first and waits in the outbox for the computer.
import { cell, type Cell, type Readable } from '../cell';
import type { PageState, TrashItem } from '../state';
import { sameRow, sameText, rowOf, type DocumentRow, type Draft, type Note, type Row } from '../store/documents';
import type { Entry } from '../store/outbox';
import { buildTree, within, type TreeEdit } from '../tree';
import type { CoreActions, NoteNode, Presentation } from '../types';
import type { Context } from './context';
import { createOpenPages, GONE } from './open-pages';

const LOCKED = 'Unlock this page before editing.', TREE_OPS = new Set(['create', 'rename', 'move', 'remove', 'restore']);
const title = (label: string): string => label.trim().slice(0, 300) || 'Untitled';
const parse = <T>(text: string | null): T | undefined => text ? JSON.parse(text) as T : undefined;
type Trashed = TrashItem & { node?: NoteNode; parentId?: string };

export type Workspace = Pick<CoreActions, 'createPage' | 'savePage' | 'appendToPage' | 'renameNode' | 'moveNode' | 'removeNode' | 'restoreNode' | 'resolveConflict'> & {
  page(id: string): Readable<PageState>;
  trash: Cell<TrashItem[]>;
  /** Draws the tree and the counts again after anything in storage changed. */
  refresh(...pages: string[]): void;
  count(): void;
  /** A newer version from the computer. Never overwrites unsent words. */
  receive(note: Note): void;
  disagree(note: Note): void;
  /** The page was removed on the computer while it had unsent words here: it becomes a new page. */
  rescue(id: string): void;
  /** The text of revision `from` lives on unchanged, or as the owner's own save, in revision `to`. */
  follow(id: string, from: string, to: string): void;
  accepted(id: string, real: string): void;
  setTrash(items: TrashItem[]): void;
  /** Pages on screen that have no text yet. */
  openPages(): string[];
  isOpen(id: string): boolean;
};

export function createWorkspace(ctx: Context, { changed, wanted }: { changed(): void; wanted(id: string): Promise<void> }): Workspace {
  const { db, outbox, documents, server, tree, sync, settings, values, resolve } = ctx;
  const now = (): string => new Date().toISOString();
  const trash = cell<TrashItem[]>([]);

  const open = createOpenPages(ctx, wanted), { show } = open;

  // Tree
  const refresh = (...pages: string[]): void => {
    const entries = outbox.all(), waiting = entries.filter(entry => TREE_OPS.has(entry.op)) as unknown as TreeEdit[];
    const looks: TreeEdit[] = documents.drafts().map(draft => ({ op: 'look', page: draft.id, value: { label: draft.label, presentation: parse<Presentation>(draft.presentation), updatedAt: draft.updated_at } }));
    // Until the first sync there is nothing to show, unless there is no computer to wait for.
    if (tree.get().ready || server.items().length || entries.length || ['unpaired', 'offline'].includes(ctx.link.state.get().phase)) tree.set(buildTree(server.items(), [...waiting, ...looks], tree.get()));
    count(); showTrash(entries);
    open.each(key => { if (!pages.length || pages.includes(resolve(key))) show(key); });
  };
  const count = (): void => {
    const next = db.get<{ unsent: number; conflicts: number }>('SELECT (SELECT count(DISTINCT page) FROM outbox) AS unsent,(SELECT count(*) FROM conflicts) AS conflicts')!, { unsent, conflicts } = sync.get();
    if (next.unsent !== unsent || next.conflicts !== conflicts) sync.patch(next);
  };
  const showTrash = (entries: Entry[]): void => {
    const kept = values.get<Trashed[]>('trash', []), back = new Set(entries.filter(entry => entry.op === 'restore').map(entry => entry.page));
    const gone = entries.filter(entry => entry.op === 'remove').map(({ page, value }) => ({ ...value, id: page } as Trashed));
    const next = [...gone.reverse(), ...kept.filter(item => !gone.some(other => other.id === item.id))].filter(item => !back.has(item.id)).map(({ id, label, kind, deletedAt }) => ({ id, label, kind, deletedAt }));
    if (JSON.stringify(next) !== JSON.stringify(trash.get())) trash.set(next);
  };
  const commit = (work: () => void, ...pages: string[]): void => { db.transaction(work); refresh(...pages); changed(); };
  const find = (id: string): NoteNode => { const node = tree.get().byId.get(resolve(id)); if (!node) throw new Error(GONE); return node; };

  const swap = (text: string): string => [...ctx.aliases].reduce((out, [id, real]) => out.replaceAll(id, real), text);
  // An open editor names the revision it loaded, also after its own words made newer ones.
  const followed = new Map<string, string>();
  // Revisions are digests, so an undo brings an earlier one back: the newest never points anywhere.
  const follow = (id: string, from: string, to: string): void => { if (from !== to) { followed.set(`${id} ${from}`, to); followed.delete(`${id} ${to}`); } };
  const latest = (id: string, revision: string): string => { let at = revision; for (let next = followed.get(`${id} ${at}`); next !== undefined; next = followed.get(`${id} ${at}`)) at = next; return at; };
  /** Writes the owner's version and makes sure exactly one unsent entry will carry it. */
  const keepDraft = (row: Row, base = documents.get(row.id)?.revision ?? ''): void => {
    const old = documents.draft(row.id);
    documents.setDraft({ ...row, base: old?.base ?? base, version: (old?.version ?? 0) + 1, updated_at: now() });
    if (!documents.conflict(row.id) && !outbox.open(row.id, 'create', 'save')) outbox.add('save', row.id);
  };

  const create: CoreActions['createPage'] = async ({ label = '', parentId, content = '', kind = 'note' }) => {
    const id = ctx.newId('local'), parent = parentId ? find(parentId) : undefined;
    if (parent?.presentation?.locked) throw new Error(LOCKED);
    if (parent?.kind === 'database' && kind !== 'note') throw new Error('Only pages can be placed in a database.');
    const row: Row = { id, label: title(label), content: swap(content), document: null, html: null, presentation: null };
    commit(() => {
      outbox.add('create', id, { kind, label: row.label, parentId: parent?.id, updatedAt: now() });
      if (kind === 'note') { documents.put({ ...row, content: '' }, ''); keepDraft(row); }
    }, id);
    return id;
  };
  const save: CoreActions['savePage'] = async ({ id: key, label, content, document, html, presentation, revision, schema }) => {
    const id = resolve(key), node = find(key), old: Draft | Row | undefined = documents.draft(id) ?? documents.get(id);
    if (content.length > 2_000_000) throw new Error('This page is too long. Split it into two pages.');
    const current = parse<Presentation>(old?.presentation ?? null) ?? node.presentation, look = presentation ?? current;
    const text = document ? JSON.stringify(document) : null, own = text && swap(text);
    const row: Row = { id, label: title(label), content: swap(content), document: own, html: html ? swap(html) : null, presentation: look ? JSON.stringify(look) : null };
    if (old && sameRow(old, row)) return;
    if (current?.locked || node.presentation?.locked) throw new Error(LOCKED);
    // The editor gets back the very document it handed over, so it has nothing to load.
    if (text && own === text) open.remember(key, text, document);
    const saved = documents.get(id), base = revision === undefined || !saved ? undefined : latest(id, revision);
    commit(() => {
      keepDraft(row, base);
      const pending = outbox.open(id, 'save', 'create');
      if (pending && schema) outbox.change(pending.seq, { ...pending.value, schema });
      // Written on an older version than the one that arrived meanwhile.
      if (saved && base !== undefined && base !== saved.revision && !documents.conflict(id) && documents.draft(id)?.base === base) contradict(noteOf(saved));
    }, id);
  };
  const noteOf = (row: DocumentRow): Note => ({ id: row.id, kind: 'note', label: row.label, content: row.content, document: parse(row.document), html: row.html, presentation: parse<Presentation>(row.presentation), revision: row.revision, updatedAt: row.updated_at ?? undefined });
  const contradict = (note: Note): void => {
    const queued = outbox.all().filter(entry => entry.page === note.id && entry.op === 'save');
    const schema = queued.at(-1)?.value.schema ?? documents.conflict(note.id)?.draftSchema;
    documents.setConflict(note.id, { ...note, draftSchema: schema });
    queued.forEach(entry => outbox.remove(entry.seq));
  };

  const disagree = (note: Note): void => db.transaction(() => contradict(note));

  return {
    trash, refresh, count, disagree, follow, page: open.page, createPage: create, savePage: save,
    isOpen: open.has, openPages: open.missing,
    async appendToPage(key, markdown) {
      const id = resolve(key), node = find(key), row = documents.draft(id) ?? documents.get(id), text = markdown.trim();
      if (!text) return;
      if (node.kind !== 'note') throw new Error('Choose a page for this text.');
      if (node.presentation?.locked) throw new Error(LOCKED);
      if (!row) return commit(() => outbox.add('append', id, { markdown: text }), id);
      const old = parse<{ content?: unknown[] }>(row.document);
      const added = text.split(/\n{2,}/).map(part => ({ type: 'paragraph', content: [{ type: 'text', text: part }] }));
      await save({ id: key, label: row.label, content: [row.content, text].filter(Boolean).join('\n\n'), document: old && { ...old, content: [...old.content ?? [], ...added] } });
    },
    async renameNode(key, label) {
      const id = resolve(key), node = find(key), name = title(label), draft = documents.draft(id), made = outbox.open(id, 'create');
      if (node.label === name) return;
      if (node.presentation?.locked) throw new Error(LOCKED);
      commit(() => {
        if (made) outbox.change(made.seq, { ...made.value, label: name });
        if (draft) return keepDraft({ ...draft, label: name });
        if (made) return;
        const waiting = outbox.open(id, 'rename'); if (waiting) outbox.remove(waiting.seq);
        outbox.add('rename', id, { label: name });
      }, id);
    },
    async moveNode(key, parentKey, beforeKey) {
      const id = resolve(key), node = find(key), parent = parentKey ? find(parentKey) : undefined, beforeId = beforeKey && resolve(beforeKey);
      if (node.presentation?.locked) throw new Error(LOCKED);
      if (within(tree.get().byId, parent?.id, id) || beforeId === id) throw new Error('A page cannot be placed inside itself.');
      if (parent?.presentation?.locked) throw new Error(LOCKED);
      if (parent?.kind === 'database' && node.kind !== 'note') throw new Error('Only pages can be placed in a database.');
      commit(() => {
        const last = outbox.all().at(-1); if (last?.op === 'move' && last.page === id && !last.sent) outbox.remove(last.seq);
        outbox.add('move', id, { parentId: parent?.id, beforeId });
      }, id);
    },
    async removeNode(key) {
      const node = find(key), { id, label, kind, parentId } = node;
      if (node.presentation?.locked) throw new Error(LOCKED);
      commit(() => outbox.add('remove', id, { label, kind, parentId, deletedAt: now(), node }));
    },
    async restoreNode(key) {
      const item = values.get<Trashed[]>('trash', []).find(entry => entry.id === key), id = item ? key : resolve(key), waiting = outbox.open(id, 'remove');
      if (waiting) return commit(() => outbox.remove(waiting.seq));
      if (!item) throw new Error('This page is no longer in the trash.');
      // The page is itself again, not the copy that took its place.
      if (ctx.aliases.delete(id)) db.run('DELETE FROM aliases WHERE id=?', id);
      commit(() => outbox.add('restore', id, { parentId: item.parentId, node: item.node ?? { id, kind: item.kind, label: item.label, children: [] } }));
    },
    async resolveConflict(key, keep) {
      const id = resolve(key), theirs = documents.conflict(id), mine = documents.draft(id);
      if (!theirs) return;
      if (keep === 'both' && mine) {
        const copy = await create({ label: `${mine.label.slice(0, 293)} (copy)`, parentId: tree.get().byId.get(id)?.parentId, content: mine.content });
        db.transaction(() => { const draft = documents.draft(copy)!; documents.setDraft({ ...draft, document: mine.document, html: mine.html }); });
      }
      commit(() => {
        documents.setConflict(id, null); documents.put(rowOf(theirs), theirs.revision, theirs.updatedAt); documents.dropDraft(id);
        if (keep === 'mine' && mine) follow(id, mine.base, theirs.revision);
        if (keep === 'mine' && mine) { documents.setDraft({ ...mine, base: theirs.revision, version: mine.version + 1, updated_at: now() }); outbox.add('save', id, { schema: theirs.draftSchema }); }
      }, id);
    },

    receive(note) {
      const { id } = note, theirs = rowOf(note), mine = documents.draft(id), base = documents.get(id);
      if (base && sameText(theirs, base)) follow(id, base.revision, note.revision);
      if (!mine) { db.transaction(() => { documents.put(theirs, note.revision, note.updatedAt); }); return; }
      if (note.revision === mine.base && base?.revision === mine.base) return;
      const waiting = (): Entry[] => outbox.all().filter(entry => entry.page === id && entry.op === 'save');
      if (sameRow(theirs, mine)) {
        follow(id, mine.base, note.revision);
        db.transaction(() => { documents.put(theirs, note.revision, note.updatedAt); documents.dropDraft(id); documents.setConflict(id, null); waiting().forEach(entry => outbox.remove(entry.seq)); });
        return;
      }
      // Only the name or the look changed there: the owner's text goes on top of it.
      if (base && base.revision === mine.base && sameText(theirs, base)) {
        db.transaction(() => {
          documents.put(theirs, note.revision, note.updatedAt); documents.setConflict(id, null);
          documents.setDraft({ ...mine, base: note.revision, label: mine.label === base.label ? theirs.label : mine.label, presentation: mine.presentation === base.presentation ? theirs.presentation : mine.presentation });
          const queued = waiting(); queued.forEach(entry => outbox.remove(entry.seq)); outbox.add('save', id, queued.at(-1)?.value);
        });
        return;
      }
      disagree(note);
    },
    rescue(id) {
      const draft = documents.draft(id), saved = documents.get(id); if (!draft || !saved) return;
      db.transaction(() => {
        outbox.all().filter(entry => entry.page === id && ['save', 'rename', 'move'].includes(entry.op)).forEach(entry => outbox.remove(entry.seq));
        documents.setConflict(id, null); documents.put({ ...draft, content: '', document: null, html: null }, ''); documents.setDraft({ ...draft, base: '' });
        const parentId = tree.get().byId.get(id)?.parentId;
        outbox.add('create', id, { kind: 'note', label: draft.label, parentId, updatedAt: draft.updated_at });
      });
    },
    accepted(id, real) {
      const like = `%${id}%`;
      for (const [old, current] of [...ctx.aliases, [id, id]]) if (current === id) { ctx.aliases.set(old, real); db.run('INSERT OR REPLACE INTO aliases VALUES(?,?)', old, real); }
      for (const table of ['documents', 'drafts', 'conflicts']) db.run(`UPDATE ${table} SET id=? WHERE id=?`, real, id);
      db.run('UPDATE outbox SET page=? WHERE page=?', real, id);
      db.run('UPDATE outbox SET value=replace(value,?,?) WHERE sent IS NULL AND value LIKE ?', id, real, like);
      db.run('UPDATE drafts SET content=replace(content,?,?),document=replace(document,?,?),html=replace(html,?,?),version=version+1 WHERE content LIKE ? OR document LIKE ? OR html LIKE ?', id, real, id, real, id, real, like, like, like);
      // A page that was sent earlier with a link to this one still points at the old id.
      for (const row of db.all<Row & { revision: string; presentation: string | null }>("SELECT * FROM documents WHERE id NOT IN (SELECT id FROM drafts) AND (instr(content,?) OR instr(coalesce(document,''),?))", id, id)) {
        documents.setDraft({ ...row, content: row.content.replaceAll(id, real), document: row.document?.replaceAll(id, real) ?? null, html: row.html?.replaceAll(id, real) ?? null, base: row.revision, version: 1, updated_at: now() });
        outbox.add('save', row.id);
      }
      if (settings.get().favorites.includes(id)) settings.patch({ favorites: settings.get().favorites.map(other => other === id ? real : other) });
    },
    setTrash(items) {
      const kept = values.get<Trashed[]>('trash', []);
      values.set('trash', items.map(item => ({ ...kept.find(other => other.id === item.id), ...item }))); showTrash(outbox.all());
    },
  };
}
