import { cell, type Cell, type Readable } from '../cell';
import type { Context } from '../sync/context';
import { fold, quote, searchQuery } from '../text';
import { pathOf, type Tree } from '../tree';
import type { NoteNode, SearchHit } from '../types';

const LIMIT = 50, PAUSE = 350;
type Found = { hits: SearchHit[]; searching: boolean };

export function createSearch({ db, link }: Pick<Context, 'db' | 'link'>, tree: Cell<Tree>): (query: string) => Readable<Found> {
  const names = new WeakMap<NoteNode, string>();
  const nameOf = (node: NoteNode): string => { const known = names.get(node) ?? fold(node.label); names.set(node, known); return known; };
  const newest = (a: NoteNode, b: NoteNode): number => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
  const hit = (node: NoteNode, text: string): SearchHit => ({ id: node.id, kind: node.kind, label: node.label, quote: text, path: pathOf(tree.get().byId, node.id), updatedAt: node.updatedAt });

  /** Names first, then pages with every word somewhere in their text. */
  function local(query: string): SearchHit[] {
    const words = fold(query).split(/\s+/).filter(Boolean), { byId } = tree.get(), match = searchQuery(query);
    if (!words.length) return [];
    const named = [...byId.values()].filter(node => words.every(word => nameOf(node).includes(word))).sort((a, b) => Number(nameOf(b).startsWith(words[0])) - Number(nameOf(a).startsWith(words[0])) || newest(a, b)).slice(0, LIMIT);
    const rows = match ? db.all<{ id: string }>('SELECT d.id FROM search s JOIN documents d ON d.n=s.rowid WHERE search MATCH ? ORDER BY s.rank LIMIT ?', match, LIMIT) : [];
    const inside = rows.flatMap(({ id }) => byId.get(id) ?? []).filter(node => !named.includes(node));
    return [...named, ...inside].slice(0, LIMIT).map(node => {
      const row = db.get<{ content: string }>('SELECT substr(content,1,200000) AS content FROM drafts WHERE id=?1 UNION ALL SELECT substr(content,1,200000) FROM documents WHERE id=?1 LIMIT 1', node.id);
      return hit(node, quote(row?.content ?? '', query));
    });
  }

  return query => {
    const hits = local(query), online = link.state.get().phase === 'online' && hits.length < LIMIT && fold(query).trim().length > 1;
    const state = cell<Found>({ hits, searching: online }, () => {
      if (!online) return;
      const stop = new AbortController(), timer = setTimeout(() => void (async () => {
        try {
          const { value } = await link.call<{ results: { id: string; label: string; quote: string; updatedAt?: string }[] }>('notes.search', { query, limit: LIMIT }, { signal: stop.signal });
          const known = new Set(hits.map(item => item.id)), more = value.results.flatMap(item => { const node = tree.get().byId.get(item.id); return node && !known.has(node.id) ? [hit(node, item.quote)] : []; });
          state.set({ hits: [...hits, ...more], searching: false });
        } catch { state.patch({ searching: false }); }
      })(), PAUSE);
      return () => { clearTimeout(timer); stop.abort(); };
    });
    return state;
  };
}
