import type { NodeKind, NoteNode, Presentation } from './types';

export type Tree = { items: NoteNode[]; ready: boolean; byId: Map<string, NoteNode> };
/** Structural edits, in the shape the outbox keeps them. `page` is the node they are about. */
export type TreeEdit =
  | { op: 'create'; page: string; value: { kind: NodeKind; label: string; parentId?: string; updatedAt: string } }
  | { op: 'rename'; page: string; value: { label: string } }
  | { op: 'look'; page: string; value: { label: string; presentation?: Presentation; updatedAt: string } }
  | { op: 'move'; page: string; value: { parentId?: string; beforeId?: string } }
  | { op: 'remove'; page: string; value: unknown }
  | { op: 'restore'; page: string; value: { node?: NoteNode; parentId?: string } };

export const emptyTree: Tree = { items: [], ready: false, byId: new Map() };

type Raw = Omit<NoteNode, 'children' | 'parentId'> & { children?: Raw[] };
const copy = (node: Raw, parentId?: string): NoteNode => ({ ...node, parentId, children: (node.children ?? []).map(child => copy(child, node.id)) });

/** Copies the computer's tree and replays the edits it has not accepted yet. */
export function buildTree(items: Raw[], edits: TreeEdit[], previous: Tree): Tree {
  const root = items.map(item => copy(item)), byId = new Map<string, NoteNode>();
  const index = (nodes: NoteNode[]): void => { for (const node of nodes) { byId.set(node.id, node); index(node.children); } };
  index(root);
  const siblings = (node: NoteNode): NoteNode[] => node.parentId ? byId.get(node.parentId)?.children ?? root : root;
  const detach = (node: NoteNode): void => { const list = siblings(node), at = list.indexOf(node); if (at >= 0) list.splice(at, 1); };
  const attach = (node: NoteNode, parentId?: string, beforeId?: string): void => {
    const parent = parentId ? byId.get(parentId) : undefined, list = parent?.children ?? root, at = beforeId ? list.findIndex(value => value.id === beforeId) : -1;
    node.parentId = parent?.id; list.splice(at < 0 ? list.length : at, 0, node);
  };
  const forget = (node: NoteNode): void => { byId.delete(node.id); node.children.forEach(forget); };
  for (const { op, page, value } of edits) {
    const node = byId.get(page);
    if (op === 'create' && !node) { const made: NoteNode = { id: page, kind: value.kind, label: value.label, updatedAt: value.updatedAt, children: [] }; byId.set(page, made); attach(made, value.parentId); }
    if (op === 'restore' && !node && value.node) { const back = copy(value.node, value.parentId); index([back]); attach(back, value.parentId); }
    if (!node) continue;
    if (op === 'rename') node.label = value.label;
    if (op === 'look') Object.assign(node, { label: value.label, updatedAt: value.updatedAt }, value.presentation && !node.presentation?.locked && !node.presentation?.archived && !node.presentation?.template && { presentation: value.presentation });
    if (op === 'move' && !within(byId, value.parentId, page)) { detach(node); attach(node, value.parentId, value.beforeId); }
    if (op === 'remove') { detach(node); forget(node); }
  }
  // Keep the full server tree for revision checks. Hidden branches never enter navigation, search or recents.
  for (const node of byId.values()) if (node.presentation?.archived || node.presentation?.template) { detach(node); forget(node); }
  const shared = share(root, previous, byId);
  return { items: shared, ready: true, byId };
}

/** Whether `id` is `ancestor` or lies inside it. */
export function within(byId: Map<string, NoteNode>, id: string | undefined, ancestor: string): boolean {
  for (let at = id; at; at = byId.get(at)?.parentId) if (at === ancestor) return true;
  return false;
}

// Unchanged branches keep their identity, so only the rows that changed draw again.
function share(nodes: NoteNode[], previous: Tree, byId: Map<string, NoteNode>, before = previous.items): NoteNode[] {
  const next = nodes.map(node => {
    const old = previous.byId.get(node.id);
    node.children = share(node.children, previous, byId, old?.children);
    const same = old && old.children === node.children && old.label === node.label && old.updatedAt === node.updatedAt && old.parentId === node.parentId && old.kind === node.kind
      && old.icon === node.icon && old.sourceUrl === node.sourceUrl && JSON.stringify(old.presentation) === JSON.stringify(node.presentation);
    if (same) byId.set(node.id, old);
    return same ? old : node;
  });
  return before && before.length === next.length && next.every((node, i) => node === before[i]) ? before : next;
}

export function pathOf(byId: Map<string, NoteNode>, id: string): string {
  const labels: string[] = [];
  for (let at = byId.get(id)?.parentId; at; at = byId.get(at)?.parentId) labels.unshift(byId.get(at)?.label ?? '');
  return labels.join(' / ');
}

export const recent = (tree: Tree, limit: number): NoteNode[] => [...tree.byId.values()].filter(node => node.kind !== 'folder')
  .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')).slice(0, limit);
