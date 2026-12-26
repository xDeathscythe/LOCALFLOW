// Unsaved text kept on disk until it is saved (host/notes/drafts.cjs), and its use by the page views.
import type { JSONContent } from '@tiptap/core';
import type { MarkdownNote } from './workspace';

export type DraftEntry = { id: string; revision: string; label: string; content: string; document?: JSONContent | null; at?: number };
export interface DraftFeatures {
  databaseDraftKeep(value: FieldDraft): Promise<boolean>;
  databaseDraftDrop(value: { token: string }): Promise<boolean>;
  databaseDraftRecover(): Promise<FieldRecovery>;
  draftKeep(value: DraftEntry): Promise<boolean>;
  draftDrop(value: { id: string }): Promise<boolean>;
  draftTake(value: { id: string }): Promise<DraftEntry | null>;
}

/** Hands the newest unsaved state of a page to the host a moment after each change, so that a crash or a forced quit loses nothing. */
export function draftJournal() {
  let timer: ReturnType<typeof setTimeout> | undefined, read: (() => DraftEntry | null) | null = null;
  const write = () => { timer = undefined; const entry = read?.(); read = null; if (entry) void window.localflow.notesCall('draftKeep', entry).catch(() => {}); };
  return {
    keep(next: () => DraftEntry | null) { read = next; timer ??= setTimeout(write, 200); },
    drop(id: string) { clearTimeout(timer); timer = undefined; read = null; void window.localflow.notesCall('draftDrop', { id }).catch(() => {}); },
  };
}

/** The page with the text that was not saved before the app stopped, or null. A draft of an older revision is dropped. */
export async function restoredDraft(note: MarkdownNote): Promise<MarkdownNote | null> {
  const entry = await window.localflow.notesCall('draftTake', { id: note.id }).catch(() => null);
  if (!entry) return null;
  if (entry.revision !== note.revision || (entry.content === note.content && entry.label === note.label && JSON.stringify(entry.document || null) === JSON.stringify(note.document || null))) { void window.localflow.notesCall('draftDrop', { id: note.id }).catch(() => {}); return null; }
  return { ...note, label: entry.label || note.label, content: entry.content, document: entry.document || undefined, html: undefined };
}

export type FieldTarget =
  | { kind: 'cell'; rowId: string; property: string; type: string }
  | { kind: 'view' | 'property'; id: string; field: 'name' | 'description' }
  | { kind: 'description' };
export type FieldDraft = { token: string; id: string; label: string; target?: FieldTarget; before: unknown; value: unknown };
export type FieldRecovery = { restored: number; review: FieldDraft[] };
