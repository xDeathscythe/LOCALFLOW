import type { Editor, JSONContent } from '@tiptap/core';
import { Fragment, type Node as ProseNode } from '@tiptap/pm/model';
import { align, compareContent } from './compare';

// Edits of AI or an agent as suggestions: every change is one insertion or deletion that is accepted or rejected alone.
const textBlocks = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem', 'blockquote', 'callout', 'text', 'hardBreak', 'mention']);
/** The whole blocks around a range, as long as they hold only text that a suggestion can mark. */
export function suggestRange(editor: Editor, from: number, to: number) {
  const { doc } = editor.state, $from = doc.resolve(from), $to = doc.resolve(to), depth = Math.min($from.sharedDepth(to), $from.depth - 1, $to.depth - 1);
  if (depth < 0) return null; const parent = $from.node(depth), start = $from.index(depth), end = $to.indexAfter(depth), nodes: ProseNode[] = [];
  for (let index = start; index < end; index++) nodes.push(parent.child(index)); let plain = Boolean(nodes.length);
  for (const node of nodes) node.descendants(child => { if (!textBlocks.has(child.type.name)) plain = false; return plain; }); if (!plain || !nodes.every(node => textBlocks.has(node.type.name))) return null;
  return { from: $from.posAtIndex(start, depth), to: $from.posAtIndex(end, depth), nodes };
}
/** Gives every connected run of changes its own id, author and time. */
function stamp(content: JSONContent[], by: string): JSONContent[] {
  const at = new Date().toISOString(); let id = '';
  const visit = (nodes: JSONContent[]): JSONContent[] => nodes.map(node => {
    if (node.type !== 'text') { id = ''; return node.content ? { ...node, content: visit(node.content) } : node; }
    const marked = node.marks?.some(mark => mark.type === 'insertion' || mark.type === 'deletion');
    if (!marked) { if (node.text?.trim()) id = ''; return node; } id ||= crypto.randomUUID().slice(0, 8);
    return { ...node, marks: node.marks!.map(mark => mark.type === 'insertion' || mark.type === 'deletion' ? { type: mark.type, attrs: { id, by, at } } : mark) };
  });
  return visit(content);
}
const words = (text: string) => text.match(/\p{L}[\p{L}\p{M}\p{N}'’-]*|\p{N}+|\s+|[^\s]/gu) || [];
/** Inside one line: word by word, so that the formatting around the changes stays as it is. */
function suggestInline(editor: Editor, from: number, to: number, text: string, by: string) {
  const { state } = editor, old = state.doc.textBetween(from, to, undefined, '\ufffc'); if (old.includes('\ufffc') || old.length !== to - from) return false;
  const a = words(old), b = words(text), pairs = align(a, b, (x, y) => x === y), tr = state.tr, at = new Date().toISOString(), changes: { pos: number; removed: number; added: string }[] = [];
  let i = 0, j = 0, pos = from;
  for (const [x, y] of [...pairs, [a.length, b.length] as [number, number]]) {
    const removed = a.slice(i, x).join(''), added = b.slice(j, y).join(''); if (removed || added) changes.push({ pos, removed: removed.length, added }); pos += removed.length; if (x < a.length) pos += a[x].length; i = x + 1; j = y + 1;
  }
  if (!changes.length) return false;
  for (const change of changes.reverse()) {
    const attrs = { id: crypto.randomUUID().slice(0, 8), by, at }, end = change.pos + change.removed, marks = state.doc.resolve(change.pos + (change.removed ? 1 : 0)).marks().filter(mark => !['insertion', 'deletion', 'comment', 'link'].includes(mark.type.name));
    if (change.added) tr.insert(end, state.schema.text(change.added, [...marks, state.schema.marks.insertion.create(attrs)]));
    if (change.removed) tr.addMark(change.pos, end, state.schema.marks.deletion.create(attrs));
  }
  editor.view.dispatch(tr.setMeta('suggested', true).scrollIntoView()); return true;
}
/** Replaces the selected text with the new one, shown as suggestions of `by`. Returns false when the place cannot hold them. */
export function suggestEdits(editor: Editor, range: { from: number; to: number }, markdown: string, by: string) {
  const { doc } = editor.state, $from = doc.resolve(range.from), parsed = (editor.markdown!.parse(markdown).content || []) as JSONContent[];
  if ($from.sameParent(doc.resolve(range.to)) && $from.parent.inlineContent && parsed.length <= 1) { const line = parsed[0] ? editor.schema.nodeFromJSON(parsed[0]).textContent : ''; return suggestInline(editor, range.from, range.to, line, by); }
  const found = suggestRange(editor, range.from, range.to); if (!found) return false;
  const next = parsed, before = found.nodes.map(node => node.toJSON() as JSONContent);
  const merged = stamp(compareContent(before, next), by); if (!merged.length) return false;
  const nodes = Fragment.fromArray(merged.map(json => editor.schema.nodeFromJSON(json)));
  editor.view.dispatch(editor.state.tr.replaceWith(found.from, found.to, nodes).setMeta('suggested', true).scrollIntoView()); return true;
}
