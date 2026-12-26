import type { Database, Platform } from '../platform/types';
import type { Values } from '../store/schema';
import type { NodeKind, Presentation } from '../types';

/** A node as the computer keeps it. Key order matters: the computer's tree revision is a digest of this JSON. */
export type ServerNode = { id: string; kind: NodeKind; label: string; updatedAt?: string; presentation?: Presentation; children?: ServerNode[]; [key: string]: unknown };
const CONTENT = new Set(['content', 'document', 'html', 'revision', 'path']);

export type ServerTree = ReturnType<typeof createServerTree>;
export function createServerTree(db: Database, values: Values, sha256: Platform['sha256']) {
  let items: ServerNode[] = [], byId = new Map<string, { node: ServerNode; parent?: string }>(), revision = values.get('treeRevision', '');
  const index = (nodes: ServerNode[], parent?: string): void => { for (const node of nodes) { byId.set(node.id, { node, parent }); index(node.children ?? [], node.id); } };
  const own = (node: ServerNode): string => JSON.stringify(node, (key, value: unknown) => key === 'children' ? [] : value);
  const setRevision = (next: string): void => { revision = next; values.set('treeRevision', next); };

  const rows = new Map<string | null, ServerNode[]>();
  for (const { parent, data } of db.all<{ parent: string | null; data: string }>('SELECT parent,data FROM pages ORDER BY position')) { const list = rows.get(parent) ?? []; list.push(JSON.parse(data) as ServerNode); rows.set(parent, list); }
  const grow = (parent: string | null): ServerNode[] => (rows.get(parent) ?? []).map(node => { const children = grow(node.id); return node.children || children.length ? Object.assign(node, { children }) : node; });
  items = grow(null); index(items);

  return {
    items: () => items,
    get: (id: string) => byId.get(id)?.node,
    parent: (id: string) => byId.get(id)?.parent,
    has: (id: string) => byId.has(id),
    notes: () => [...byId.values()].filter(({ node }) => node.kind === 'note').map(({ node }) => node),
    revision: () => revision,
    setRevision,
    async replace(next: ServerNode[], nextRevision: string): Promise<void> {
      items = next; byId = new Map(); index(items); revision = nextRevision;
      const flat: { id: string; parent: string | null; position: number; data: string }[] = [], walk = (nodes: ServerNode[], parent: string | null): void => nodes.forEach((node, position) => { flat.push({ id: node.id, parent, position, data: own(node) }); walk(node.children ?? [], node.id); });
      walk(items, null);
      // The revision is written last: a tree that was only half written does not match it and is fetched again.
      const round = values.get('treeRound', 0) + 1; values.set('treeRound', round); values.set('treeRevision', '');
      await db.runAsync(`INSERT OR REPLACE INTO pages(id,parent,position,data,round) SELECT value->>'id',value->>'parent',value->>'position',value->>'data',? FROM json_each(?)`, round, JSON.stringify(flat));
      await db.runAsync('DELETE FROM pages WHERE round<?', round);
      if (revision === nextRevision) values.set('treeRevision', nextRevision);
    },
    /** Takes over what a page says about its own node, or adds a new node at the end of its parent. */
    adopt(note: { id: string; [key: string]: unknown }, parent?: string): void {
      const known = byId.get(note.id), siblings = parent && !known ? byId.get(parent)!.node.children ??= [] : items;
      const node = Object.fromEntries(Object.entries(note).filter(([key]) => !CONTENT.has(key)).map(([key, value]) => key === 'children' ? [key, known?.node.children ?? value] : [key, value])) as ServerNode;
      if (known && own(node) === own(known.node)) return;
      if (known) { for (const key of Object.keys(known.node)) delete known.node[key]; Object.assign(known.node, node); }
      else { siblings.push(node); index([node], parent); }
      db.run('INSERT INTO pages(id,parent,position,data,round) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data', note.id, parent ?? null, siblings.length, own(byId.get(note.id)!.node), values.get('treeRound', 0));
    },
    matches: async (other: string) => other === await sha256(JSON.stringify(items)),
  };
}
