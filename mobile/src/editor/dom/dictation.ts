import type { Phrase } from '@/core/types';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { joinWords } from './spacing';

// The place where dictated words land. It follows every edit, so writing somewhere else meanwhile is safe.
type Spot = { pos: number; waiting: number } | null;
const key = new PluginKey<Spot>('dictation');

const mark = (waiting: number) => () => {
  const dom = document.createElement('span'); dom.className = 'hearing'; dom.setAttribute('aria-hidden', 'true');
  if (waiting) dom.append(...Array.from({ length: 3 }, () => document.createElement('i')));
  return dom;
};
export const dictationPlugin = () => new Plugin<Spot>({
  key,
  state: { init: () => null, apply: (tr, spot) => { const next = tr.getMeta(key) as Spot | undefined; return next !== undefined ? next : spot && { ...spot, pos: tr.mapping.map(spot.pos) }; } },
  props: { decorations: state => { const spot = key.getState(state); return spot && DecorationSet.create(state.doc, [Decoration.widget(spot.pos, mark(spot.waiting), { side: 1, key: `hearing-${Math.min(spot.waiting, 1)}`, ignoreSelection: true })]); } },
});

/** One recording. Phrases land in spoken order; one that is still being transcribed holds back the ones after it. */
export function createDictation(editor: Editor) {
  let next = 0, last: Phrase[] = [], open = false;
  const { view } = editor;

  const land = (text: string) => {
    const { state } = view, spot = key.getState(state); if (!spot) return;
    const $at = state.doc.resolve(spot.pos), { schema, selection } = state, inline = $at.parent.inlineContent;
    const leaf = (node: { type: { name: string } }) => node.type.name === 'hardBreak' ? '\n' : '\ufffc';
    const words = inline ? joinWords($at.parent.textBetween(0, $at.parentOffset, null, leaf), text, $at.parent.textBetween($at.parentOffset, $at.parent.content.size, null, leaf)) : text;
    const run = schema.text(words, inline ? $at.marks().filter(item => item.type.name !== 'link') : null), tr = state.tr;
    tr.insert(spot.pos, inline ? run : schema.nodes.paragraph.create(null, run));
    const pos = spot.pos + words.length + (inline ? 0 : 1), follows = selection.empty && selection.head === spot.pos;
    // Inserting at the end of selected text would stretch the selection over the new words.
    if (!selection.empty && selection.to === spot.pos && selection instanceof TextSelection) tr.setSelection(TextSelection.create(tr.doc, selection.anchor, selection.head));
    if (follows) { if (!inline) tr.setSelection(TextSelection.create(tr.doc, pos)); tr.scrollIntoView(); }
    // Every phrase is its own step back.
    view.dispatch(closeHistory(tr).setMeta(key, { pos, waiting: spot.waiting })); view.dispatch(closeHistory(view.state.tr));
  };

  const hear = (phrases: Phrase[]) => {
    if (!open) return;
    last = phrases;
    if (view.composing) return;   // `settle` runs again when the composition ends
    for (; next < phrases.length; next++) {
      const { state, text } = phrases[next];
      if (state === 'sending' || state === 'waiting') break;
      if (state === 'done' && text?.trim()) land(text.trim());
    }
    const spot = key.getState(view.state), waiting = phrases.length - next;
    if (spot && spot.waiting !== waiting) view.dispatch(view.state.tr.setMeta(key, { ...spot, waiting }));
  };
  return {
    get open() { return open; },
    start() { const { selection } = view.state; next = 0; last = []; open = true; view.dispatch(view.state.tr.setMeta(key, { pos: selection.to, waiting: 0 })); },
    hear,
    settle: () => hear(last),
    /** Nothing waits any longer: whatever has text lands. */
    stop(phrases: Phrase[]) { if (!open) return; hear(phrases.filter((phrase, i) => i < next || phrase.state === 'done')); open = false; if (key.getState(view.state)) view.dispatch(view.state.tr.setMeta(key, null)); },
  };
}
