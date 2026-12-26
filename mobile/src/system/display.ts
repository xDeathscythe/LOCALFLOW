import type { NoteNode } from '@/core';
import { flatPages } from '@/pages/tree-rows';

export type DisplayOptions = { widgetPage?: string; systemSearch?: boolean; showLocked?: boolean };

export function display(items: NoteNode[], favorites: string[], recent: NoteNode[], options: DisplayOptions, paired: boolean) {
  // Only the visible tree is eligible. Never serialize a node, its descendants or a page body.
  const pages = paired ? flatPages(items).flatMap(({ node }) => node.kind === 'folder' ? [] : [{ id: node.id, label: node.label || 'Untitled' }]) : [];
  const byId = new Map(pages.map(page => [page.id, page]));
  const rows = (ids: string[]) => ids.flatMap(id => byId.get(id) ?? []).slice(0, 3);
  const groups = {
    page: rows([options.widgetPage || recent[0]?.id || '']),
    favorites: rows(favorites),
    recent: rows(recent.map(node => node.id)),
  };
  return { snapshot: JSON.stringify({ groups, showLocked: Boolean(options.showLocked) }), pages: options.systemSearch === false ? [] : pages };
}

export function uniquePage(items: NoteNode[], name: string, append: boolean) {
  const matches = flatPages(items).filter(({ node }) => node.kind !== 'folder' && (!append || node.kind === 'note')
    && node.label.trim().toLowerCase() === name.trim().toLowerCase());
  return matches.length === 1 ? matches[0].node : undefined;
}
