import { Extension, type Editor } from '@tiptap/core';
import type { Mark, Node as ProseNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { localUser } from './pages';

// Suggestion mode: typing adds text with an "insertion" mark, deleting only marks the text. Structure (new blocks, moves,
// block types) changes at once and can be undone as usual.
const key = new PluginKey<{ on: boolean }>('noteSuggest');
export const isSuggesting = (state: EditorState) => key.getState(state)?.on || false;
export const setSuggesting = (editor: Editor, on: boolean) => editor.view.dispatch(editor.state.tr.setMeta(key, { on }).setMeta('addToHistory', false));
const markOf = (node: ProseNode, name: string) => node.marks.find(mark => mark.type.name === name);
/** The suggestion right beside this place, so typing continues one suggestion. */
function neighbour(doc: ProseNode, from: number, to: number, by: string) {
  const near = [doc.resolve(from).nodeBefore, doc.resolve(to).nodeAfter]; for (const node of near) for (const name of ['insertion', 'deletion']) { const mark = node && markOf(node, name); if (mark && mark.attrs.by === by) return mark.attrs as { id: string; by: string; at: string }; } return null;
}
function track(state: EditorState, tr: Transaction): Transaction | null {
  if (!tr.docChanged || tr.getMeta('suggested') || tr.getMeta('history$') || tr.getMeta('addToHistory') === false || tr.steps.length !== 1) return null;
  const step = tr.steps[0]; if (!(step instanceof ReplaceStep)) return null; const { from, to, slice } = step, { doc, schema } = state, $from = doc.resolve(from), $to = doc.resolve(to);
  const inline = !slice.openStart && !slice.openEnd && (!slice.size || slice.content.firstChild!.isInline), sameLine = $from.sameParent($to) && $from.parent.inlineContent;
  if (!inline || $from.parent.type.spec.code) return null;
  if (!sameLine && slice.size) return null; if (!sameLine && !($from.parent.inlineContent && $to.parent.inlineContent)) return null;
  const by = localUser().name, attrs = neighbour(doc, from, to, by) || { id: crypto.randomUUID().slice(0, 8), by, at: new Date().toISOString() }, insertion = schema.marks.insertion.create(attrs), deletion = schema.marks.deletion.create(attrs), next = state.tr;
  // Own new text disappears for real, everything else is only marked.
  const removed: { from: number; to: number }[] = []; let after = to;
  doc.nodesBetween(from, to, (node, pos) => { if (!node.isInline) return true; const start = Math.max(from, pos), end = Math.min(to, pos + node.nodeSize); if (markOf(node, 'insertion')) removed.push({ from: start, to: end }); else if (!markOf(node, 'deletion')) next.addMark(start, end, deletion); return false; });
  if (slice.size) { const content: ProseNode[] = []; slice.content.forEach(node => { content.push(node.mark(insertion.addToSet(node.marks.filter(mark => mark.type.name !== 'deletion' && mark.type.name !== 'insertion')))); }); next.insert(after, content); after += slice.size; }
  for (const range of removed.reverse()) next.delete(range.from, range.to); const backwards = !slice.size && state.selection.empty && state.selection.from >= to;
  const caret = slice.size ? next.mapping.map(to, -1) + slice.size : backwards ? next.mapping.map(from) : next.mapping.map(state.selection.empty ? to : from); next.setSelection(TextSelection.near(next.doc.resolve(Math.min(caret, next.doc.content.size)), backwards ? -1 : 1));
  next.setStoredMarks(slice.size ? insertion.addToSet((state.storedMarks || []).filter((mark: Mark) => mark.type.name !== 'deletion')) : null); return next.setMeta('suggested', true).scrollIntoView();
}
export const Suggest = Extension.create({
  name: 'noteSuggest', priority: 20,
  addProseMirrorPlugins() {
    return [new Plugin({
      key, state: { init: () => ({ on: false }), apply: (tr, value) => tr.getMeta(key) || value },
      // Text typed beside a suggestion outside of the mode must not join it.
      appendTransaction: (transactions, before, after) => { if (isSuggesting(after) || !after.storedMarks && !transactions.some(tr => tr.docChanged)) return null; void before; const { $from, empty } = after.selection; if (!empty) return null; const marks = after.storedMarks || $from.marks(), kept = marks.filter(mark => mark.type.name !== 'insertion' && mark.type.name !== 'deletion'); return kept.length === marks.length ? null : after.tr.setStoredMarks(kept); },
    })];
  },
  dispatchTransaction({ transaction, next }) { const { state } = this.editor; next(isSuggesting(state) ? track(state, transaction) || transaction : transaction); },
});
export type Suggestion = { id: string; by: string; at?: string; added: string; removed: string; from: number; to: number };
const seen = new WeakMap<ProseNode, Suggestion[]>();
export function suggestionsOf(doc: ProseNode): Suggestion[] {
  const known = seen.get(doc); if (known) return known; const map = new Map<string, Suggestion>();
  doc.descendants((node, pos) => { if (!node.isInline) return true; for (const name of ['insertion', 'deletion'] as const) { const mark = markOf(node, name); if (!mark) continue; const entry = map.get(mark.attrs.id) || { id: mark.attrs.id, by: mark.attrs.by || '', at: mark.attrs.at || undefined, added: '', removed: '', from: pos, to: pos }; entry[name === 'insertion' ? 'added' : 'removed'] += node.text || '▫'; entry.to = pos + node.nodeSize; map.set(mark.attrs.id, entry); } return false; });
  const list = [...map.values()]; seen.set(doc, list); return list;
}
/** Accepts or rejects one suggestion, or all without an id. */
export function resolveSuggestions(editor: Editor, accept: boolean, id?: string) {
  const { tr, doc, schema } = editor.state, gone: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => { if (!node.isInline) return true; for (const name of ['insertion', 'deletion'] as const) { const mark = markOf(node, name); if (!mark || id && mark.attrs.id !== id) continue; if ((name === 'insertion') === accept) tr.removeMark(pos, pos + node.nodeSize, schema.marks[name]); else gone.push({ from: pos, to: pos + node.nodeSize }); } return false; });
  for (const { from, to } of gone.reverse()) { const $from = tr.doc.resolve(from), whole = $from.parent.content.size === to - from && $from.depth > 0; if (whole && $from.parent.type.name === 'paragraph' && $from.node(-1).childCount > 1) tr.delete($from.before(), $from.after()); else tr.delete(from, to); }
  if (tr.docChanged) editor.view.dispatch(tr.setMeta('suggested', true)); return tr.docChanged;
}
