import type { NoteNode } from '@/core';

export type TreeRow = { node: NoteNode; depth: number; open: boolean };
/** The rows of the tree that are on show, top to bottom. */
export function treeRows(items: NoteNode[], expanded: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (nodes: NoteNode[], depth: number) => { for (const node of nodes) { const open = expanded.has(node.id) && node.children.length > 0; rows.push({ node, depth, open }); if (open) walk(node.children, depth + 1); } };
  walk(items, 0);
  return rows;
}

/** Every page, parents before children, with the names above it. `without` leaves out one branch. */
export function flatPages(items: NoteNode[], without?: string): { node: NoteNode; path: string }[] {
  const pages: { node: NoteNode; path: string }[] = [];
  const walk = (nodes: NoteNode[], path: string) => { for (const node of nodes) { if (node.id === without) continue; pages.push({ node, path }); walk(node.children, path ? `${path} / ${node.label}` : node.label); } };
  walk(items, '');
  return pages;
}
