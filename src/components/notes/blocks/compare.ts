import type { JSONContent } from '@tiptap/core';

// Two states of a page as one document: what came is marked as added, what went as removed. Unchanged text stays plain.
type Mark = 'insertion' | 'deletion';
const words = (text: string) => text.match(/\p{L}[\p{L}\p{M}\p{N}'’-]*|\p{N}+|\s+|[^\s]/gu) || [];
const plain = (node: JSONContent): string => node.text ?? (node.content || []).map(plain).join(node.content?.[0]?.type === 'text' ? '' : ' ');
/** Longest common subsequence; long lists are first cut at their equal ends. */
export function align<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): [number, number][] {
  let start = 0, end = 0; while (start < a.length && start < b.length && same(a[start], b[start])) start++; while (end < a.length - start && end < b.length - start && same(a[a.length - 1 - end], b[b.length - 1 - end])) end++;
  const pairs: [number, number][] = Array.from({ length: start }, (_, index) => [index, index]), n = a.length - start - end, m = b.length - start - end;
  if (n && m && n * m < 4_000_000) {
    const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) table[i][j] = same(a[start + i], b[start + j]) ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) if (same(a[start + i], b[start + j])) { pairs.push([start + i, start + j]); i++; j++; } else if (table[i + 1][j] >= table[i][j + 1]) i++; else j++;
  }
  for (let index = end; index > 0; index--) pairs.push([a.length - index, b.length - index]); return pairs;
}
const atoms: Record<string, string> = { image: 'Picture', attachment: 'File', bookmark: 'Bookmark', embed: 'Embed', htmlBlock: 'Interactive block', horizontalRule: 'Divider', blockMath: 'Equation', databaseEmbed: 'Database', syncedBlock: 'Synced block', pageLink: 'Page link', tableOfContents: 'Table of contents', buttonBlock: 'Button', breadcrumb: 'Breadcrumb' };
const isText = (node: JSONContent) => ['paragraph', 'heading', 'detailsSummary'].includes(node.type || '');
/** The whole block with one mark; blocks without text are named instead. */
function whole(node: JSONContent, type: Mark): JSONContent {
  if (node.type === 'text') return { ...node, marks: [...(node.marks || []).filter(mark => !['insertion', 'deletion', 'comment'].includes(mark.type)), { type, attrs: { id: 'version' } }] };
  if (node.type === 'codeBlock') return { type: 'paragraph', content: node.content?.length ? [whole({ type: 'text', text: plain(node) }, type)] : [] };
  if (atoms[node.type || '']) return { type: 'paragraph', content: [whole({ type: 'text', text: `${atoms[node.type!]}${node.attrs?.title || node.attrs?.alt || node.attrs?.label || node.attrs?.latex ? `: ${node.attrs.title || node.attrs.alt || node.attrs.label || node.attrs.latex}` : ''}` }, type)] };
  return { ...node, ...(node.content ? { content: node.content.map(child => whole(child, type)) } : {}) };
}
type Piece = { text?: string; node?: JSONContent; marks?: JSONContent['marks'] };
const pieces = (content: JSONContent[] = []): Piece[] => content.flatMap((node): Piece[] => node.type === 'text' ? words(node.text || '').map(text => ({ text, marks: node.marks })) : [{ node }]);
const join = (list: { piece: Piece; mark?: Mark }[]) => { const content: JSONContent[] = []; for (const { piece, mark } of list) { const node: JSONContent = piece.node || { type: 'text', text: piece.text, ...(piece.marks?.length ? { marks: piece.marks } : {}) }, next = mark ? whole(node, mark) : node, last = content.at(-1); if (next.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks || []) === JSON.stringify(next.marks || [])) last.text += next.text!; else content.push({ ...next }); } return content; };
function inline(before: JSONContent[] = [], after: JSONContent[] = []) {
  const a = pieces(before), b = pieces(after), pairs = align(a, b, (x, y) => x.text !== undefined ? x.text === y.text : JSON.stringify(x.node) === JSON.stringify(y.node)), list: { piece: Piece; mark?: Mark }[] = []; let i = 0, j = 0;
  for (const [x, y] of [...pairs, [a.length, b.length] as [number, number]]) { while (i < x) list.push({ piece: a[i++], mark: 'deletion' }); while (j < y) list.push({ piece: b[j++], mark: 'insertion' }); if (y < b.length) list.push({ piece: b[y] }); i = x + 1; j = y + 1; } return join(list);
}
const similar = (a: JSONContent, b: JSONContent) => { if (a.type !== b.type || atoms[a.type || '']) return false; const x = words(plain(a)).filter(word => word.trim()), y = words(plain(b)).filter(word => word.trim()); if (!x.length || !y.length) return !x.length && !y.length; const set = new Set(x); return y.filter(word => set.has(word)).length / Math.max(x.length, y.length) > .35; };
const bare = (node: JSONContent): unknown => { const { blockId, comments, open, ...attrs } = node.attrs || {}; void blockId; void comments; void open; return { t: node.type, x: node.text, a: Object.fromEntries(Object.entries(attrs).filter(([, value]) => value !== null && value !== 'default')), m: node.marks?.filter(mark => mark.type !== 'comment'), c: node.content?.map(bare) }; };
export function compareContent(before: JSONContent[] = [], after: JSONContent[] = []): JSONContent[] {
  const a = before.map(node => JSON.stringify(bare(node))), b = after.map(node => JSON.stringify(bare(node))), pairs = align(a, b, (x, y) => x === y), result: JSONContent[] = []; let i = 0, j = 0;
  for (const [x, y] of [...pairs, [a.length, b.length] as [number, number]]) {
    // Between equal blocks: changed ones side by side, the rest removed or added.
    const gone = before.slice(i, x), come = after.slice(j, y);
    for (const [from, to] of [...align(gone, come, similar), [gone.length, come.length] as [number, number]]) {
      while (i < x && before[i] !== gone[from]) result.push(whole(before[i++], 'deletion')); while (j < y && after[j] !== come[to]) result.push(whole(after[j++], 'insertion')); if (from >= gone.length) break;
      const old = gone[from], next = come[to]; i++; j++; result.push(isText(next) ? { ...next, content: inline(old.content, next.content) } : next.type === 'codeBlock' ? { type: 'paragraph', content: inline(old.content, next.content) } : { ...next, content: compareContent(old.content, next.content) });
    }
    if (y < after.length) result.push(after[y]); i = x + 1; j = y + 1;
  } return result;
}
export function countChanges(content: JSONContent[]) { let added = 0, removed = 0; const visit = (node: JSONContent) => { for (const mark of node.marks || []) { const size = words(node.text || '').filter(word => word.trim()).length; if (mark.type === 'insertion') added += size; if (mark.type === 'deletion') removed += size; } node.content?.forEach(visit); }; content.forEach(visit); return { added, removed }; }
