// Sends the outbox in order. Every request can be repeated: the computer remembers operation ids.
import { sendAttachments } from '../assets';
import { isOffline, LinkError } from '../link/errors';
import type { TrashItem } from '../state';
import { rowOf, type Note } from '../store/documents';
import type { Entry, Sent } from '../store/outbox';
import type { NoteNode } from '../types';
import type { Context } from './context';
import type { ServerNode } from './server-tree';
import type { Workspace } from './workspace';

type Applied = { conflict?: boolean; current?: Note; value?: Note & { items?: ServerNode[] }; cursor: number; treeRevision: string };
export type Known = Map<string, number>;

export function createPush(ctx: Context, workspace: Workspace, { snapshot, known }: { snapshot(): Promise<void>; known: Known }): () => Promise<void> {
  const { db, documents, outbox, server, link } = ctx;
  const text = (value: string | null): unknown => value ? JSON.parse(value) : undefined;

  /** What to send for an entry, or null when its page or place is gone. */
  const request = ({ op, page, value }: Entry): Omit<Sent, 'operationId'> | null => {
    const draft = documents.draft(page), parentId = typeof value.parentId === 'string' ? value.parentId : undefined;
    if (op === 'create') {
      const place = parentId && server.has(parentId) ? { parentId } : {};
      return value.kind === 'note' && draft
        ? { value: { kind: 'note', label: draft.label, ...place, content: draft.content, document: text(draft.document), html: draft.html ?? undefined }, version: draft.version }
        : { value: { kind: value.kind, label: value.label, ...place } };
    }
    if (op === 'save') return draft ? { value: { id: page, label: draft.label, content: draft.content, document: text(draft.document), html: draft.html ?? undefined, presentation: text(draft.presentation), revision: draft.base }, version: draft.version } : null;
    if (op === 'restore') return { value: page };
    if (!server.has(page)) return null;
    if (op === 'remove') return { value: page };
    if (op === 'rename') return { value: { id: page, label: value.label } };
    if (parentId && !server.has(parentId)) return null;
    const near = value.beforeId as string | undefined;
    return { value: { id: page, parentId, beforeId: near && server.has(near) && server.parent(near) === parentId ? near : undefined } };
  };

  const accept = ({ seq, op, page, value: asked }: Entry, sent: Sent, { value, cursor, treeRevision }: Applied): void => db.transaction(() => {
    outbox.remove(seq);
    if (op === 'create' && value) {
      const draft = documents.draft(page), parent = (sent.value as { parentId?: string }).parentId;
      workspace.accepted(page, value.id); server.adopt(value, parent);
      if (value.kind === 'note' && draft) {
        documents.put(rowOf(value), value.revision, value.updatedAt);
        // Edited since, or it has a look, which a new page cannot carry.
        if (draft.version !== sent.version || draft.presentation) { documents.setDraft({ ...documents.draft(value.id)!, base: value.revision }); if (!outbox.open(value.id, 'save')) outbox.add('save', value.id, { schema: asked.schema }); }
        else documents.dropDraft(value.id);
      }
      known.set(value.id, cursor); workspace.follow(value.id, '', value.revision);
    }
    if (op === 'save' && value) {
      const draft = documents.draft(page);
      documents.put(rowOf(value), value.revision, value.updatedAt); server.adopt(value);
      if (draft && draft.version !== sent.version) documents.setDraft({ ...draft, base: value.revision }); else documents.dropDraft(page);
      known.set(page, cursor); workspace.follow(page, String((sent.value as Note).revision), value.revision);
    }
    if (op === 'remove') {
      // Unsent words of a page the owner threw away must not bring it back.
      const drop = (node?: NoteNode): void => { if (!node) return; documents.dropDraft(node.id); documents.setConflict(node.id, null); node.children.forEach(drop); };
      drop(asked.node as NoteNode | undefined);
    }
    const trash = ctx.values.get<TrashItem[]>('trash', []);
    if (op === 'remove') workspace.setTrash([{ ...asked as unknown as TrashItem, id: page }, ...trash]);
    if (op === 'restore') workspace.setTrash(trash.filter(item => item.id !== page));
    server.setRevision(treeRevision);
  });

  /** The computer refused this edit for good. The words stay on the phone in every case. */
  async function refuse({ seq, op, page, value }: Entry): Promise<boolean> {
    if (op === 'save') {
      const { value: { notes } } = await link.call<{ notes: Note[] }>('notes.readMany', { ids: [page] }), [current] = notes, draft = documents.draft(page);
      if (!current) workspace.rescue(page);
      else if (draft && current.revision !== draft.base) workspace.receive(current);
      else workspace.disagree(current);
      return true;
    }
    if (op === 'create') {
      if (!value.parentId) return false;
      db.transaction(() => { outbox.change(seq, { ...value, parentId: undefined }); outbox.send(seq, null); });
      return true;
    }
    outbox.remove(seq); await snapshot();
    return true;
  }

  async function append(entry: Entry): Promise<void> {
    const { value: { notes } } = documents.get(entry.page) ? { value: { notes: [] } } : await link.call<{ notes: Note[] }>('notes.readMany', { ids: [entry.page] });
    notes.forEach(note => workspace.receive(note));
    const label = ctx.tree.get().byId.get(entry.page)?.label;
    if (documents.get(entry.page) && !ctx.tree.get().byId.get(entry.page)?.presentation?.locked) await workspace.appendToPage(entry.page, String(entry.value.markdown));
    else await workspace.createPage({ label, content: String(entry.value.markdown) });
    db.transaction(() => outbox.remove(entry.seq));
  }

  return async function push(): Promise<void> {
    const failures = new Map<number, number>(), skipped = new Set<number>();
    for (;;) {
      const entry = outbox.all().find(item => item.op !== 'garden' && !skipped.has(item.seq));
      if (!entry) return;
      if (entry.op === 'append') { await append(entry); continue; }
      let { sent } = entry;
      if (!sent) {
        const made = request(entry);
        if (!made) { outbox.remove(entry.seq); workspace.refresh(entry.page); continue; }
        // Resolve the captured draft, not a later edit made during upload.
        // Preserve the exact request for idempotent retries after a lost reply.
        if (entry.op === 'create' || entry.op === 'save') made.value = await sendAttachments(ctx, made.value);
        sent = { ...made, operationId: ctx.newId('op') }; outbox.send(entry.seq, sent);
      }
      let result: Applied;
      const count = (failures.get(entry.seq) ?? 0) + 1;
      try { ({ value: result } = await link.call<Applied>('notes.apply', { operationId: sent.operationId, operation: entry.op, schema: entry.value.schema, value: sent.value, treeRevision: server.revision() }, { timeout: 60_000 })); }
      catch (error) {
        if (isOffline(error)) throw error;
        failures.set(entry.seq, count);
        // A passing fault on the computer looks the same as a refusal, so ask twice more.
        if (count < 3) { await new Promise(done => setTimeout(done, 400 * count)); continue; }
        if (!await refuse(entry)) skipped.add(entry.seq);
        workspace.refresh(entry.page); continue;
      }
      if (!result.conflict) {
        accept(entry, sent, result);
        if (result.value?.items) await server.replace(result.value.items, result.treeRevision);
        workspace.refresh(entry.page, result.value?.id ?? entry.page); continue;
      }
      // Not recorded there, so the entry may change and gets a new id.
      failures.set(entry.seq, count); if (count > 6) throw new LinkError('busy', 'The pages on the computer are changing right now. Trying again soon.');
      outbox.send(entry.seq, null);
      if (entry.op === 'save' && result.current) { workspace.receive(result.current); workspace.refresh(entry.page); }
      else await snapshot();
    }
  };
}
