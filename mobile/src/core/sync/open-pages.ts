// The pages that screens are looking at, put together from the computer's version, the owner's draft and a conflict.
import { cell, keyed, type Readable } from '../cell';
import type { PageState } from '../state';
import type { Page, Presentation } from '../types';
import type { Context } from './context';

export const GONE = 'This page is no longer here. It may have been moved to the trash.';
export type OpenPages = {
  page(id: string): Readable<PageState>;
  show(key: string): void;
  each(use: (key: string) => void): void;
  has(id: string): boolean;
  /** On screen, but their text is not on the phone yet. */
  missing(): string[];
  /** The document an editor just handed over, so reading it back gives the same object. */
  remember(key: string, text: string, document: unknown): void;
};

export function createOpenPages({ tree, documents, outbox, resolve }: Context, wanted: (id: string) => Promise<void>): OpenPages {
  const parsed = new Map<string, { text: string; value: unknown }>();
  const rich = (key: string, text: string | null): unknown => {
    if (!text) return undefined;
    const known = parsed.get(key); if (known?.text === text) return known.value;
    const value: unknown = JSON.parse(text); if (parsed.size > 60) parsed.clear(); parsed.set(key, { text, value }); return value;
  };
  const compose = (key: string): Page | undefined => {
    const id = resolve(key), node = tree.get().byId.get(id), saved = documents.get(id), draft = documents.draft(id), row = draft ?? saved;
    if (!node || (node.kind === 'note' && !row)) return undefined;
    const { children: _children, parentId, ...own } = node, theirs = documents.conflict(id);
    // An open screen keeps the id it asked for, also after the computer gave the page another one.
    return {
      ...own, id: key, parentId, label: row?.label ?? node.label, content: row?.content ?? '', document: rich(key, row?.document ?? null), html: row?.html ?? undefined,
      presentation: node.presentation?.locked ? node.presentation : (row?.presentation ? JSON.parse(row.presentation) as Presentation : node.presentation), revision: saved?.revision ?? '', unsent: Boolean(draft) || Boolean(outbox.open(id, 'create', 'rename')),
      conflict: theirs && { label: theirs.label, content: theirs.content, document: theirs.document ?? undefined, html: theirs.html ?? undefined, revision: theirs.revision, updatedAt: theirs.updatedAt },
    };
  };
  const equal = (a: Page | undefined, b: Page | undefined): boolean => a === b || Boolean(a && b && a.conflict?.revision === b.conflict?.revision && JSON.stringify(a.presentation) === JSON.stringify(b.presentation)
    && (['label', 'content', 'document', 'html', 'revision', 'unsent', 'updatedAt', 'icon', 'parentId'] as const).every(key => a[key] === b[key]));
  const asking = new Set<string>();
  const cells = keyed((key: string) => {
    const page = compose(key);
    return cell<PageState>(page ? { page, loading: false } : { loading: true }, () => show(key));
  });
  const load = (key: string): void => {
    const id = resolve(key); if (asking.has(id)) return;
    asking.add(id);
    void wanted(id).then(() => GONE, (error: Error) => error.message).then(error => { asking.delete(id); const state = cells.peek(key); if (state && !state.get().page) state.set({ loading: false, error }); });
  };
  const show = (key: string): void => {
    const state = cells.peek(key); if (!state) return;
    const page = compose(key), old = state.get();
    if (page) { if (!equal(page, old.page) || old.loading) state.set({ page, loading: false }); return; }
    if (!tree.get().ready) return;
    if (!tree.get().byId.has(resolve(key))) { if (old.error !== GONE) state.set({ loading: false, error: GONE }); }
    else if (old.loading || old.error === GONE) load(key);
  };

  return {
    page: cells, show,
    each: use => cells.each((_, key) => use(key)),
    has(id) { let found = false; cells.each((_, key) => { found ||= resolve(key) === id; }); return found; },
    missing() { const ids: string[] = []; cells.each((state, key) => { if (!state.get().page) ids.push(resolve(key)); }); return ids; },
    remember: (key, text, document) => void parsed.set(key, { text, value: document }),
  };
}
