import { Extension, type Editor } from '@tiptap/core';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export type Match = { from: number; to: number };
type State = { query: string; exact: boolean; matches: Match[]; active: number; decorations: DecorationSet };
const key = new PluginKey<State>('noteFind');
/** Case and accents do not matter unless asked; every folded letter keeps the place it came from. */
function fold(text: string, exact: boolean) { if (exact) return { text, at: null }; let folded = ''; const at: number[] = []; for (let index = 0; index < text.length; index++) { const part = text[index].normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(); for (let i = 0; i < part.length; i++) at.push(index); folded += part; } at.push(text.length); return { text: folded, at }; }
export function findMatches(doc: ProseNode, query: string, exact = false): Match[] {
  const needle = fold(query, exact).text, list: Match[] = []; if (!needle) return list;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true; const { text, at } = fold(node.textBetween(0, node.content.size, undefined, leaf => leaf.type.name === 'hardBreak' ? '\n' : '\ufffc'), exact);
    for (let index = text.indexOf(needle); index >= 0 && list.length < 5000; index = text.indexOf(needle, index + needle.length)) { const from = at ? at[index] : index, end = at ? at[index + needle.length - 1] + 1 : index + needle.length; list.push({ from: pos + 1 + from, to: pos + 1 + end }); }
    return false;
  });
  return list;
}
const draw = (doc: ProseNode, matches: Match[], active: number) => DecorationSet.create(doc, matches.map((match, index) => Decoration.inline(match.from, match.to, { class: index === active ? 'noteFound is-active' : 'noteFound' })));
const none: State = { query: '', exact: false, matches: [], active: 0, decorations: DecorationSet.empty };
export const Find = Extension.create({
  name: 'noteFind',
  addProseMirrorPlugins: () => [new Plugin<State>({
    key,
    state: { init: () => none, apply: (tr, value, _before, after) => {
      const next = tr.getMeta(key) as { query?: string; exact?: boolean; active?: number } | undefined; if (!next && (!tr.docChanged || !value.query)) return value;
      const query = next?.query ?? value.query, exact = next?.exact ?? value.exact; if (!query) return none; const search = tr.docChanged || query !== value.query || exact !== value.exact, matches = search ? findMatches(after.doc, query, exact) : value.matches;
      let active = next?.active ?? value.active; if (search && query !== value.query) { active = matches.findIndex(match => match.from >= after.selection.from); if (active < 0) active = 0; } active = matches.length ? (active + matches.length) % matches.length : 0;
      return { query, exact, matches, active, decorations: draw(after.doc, matches, active) };
    } },
    props: { decorations: state => key.getState(state)!.decorations },
  })],
});
export const findState = (editor: Editor) => key.getState(editor.state)!;
export const setFind = (editor: Editor, value: { query?: string; exact?: boolean; active?: number }) => editor.view.dispatch(editor.state.tr.setMeta(key, value).setMeta('addToHistory', false));
export function replaceMatches(editor: Editor, text: string, all: boolean) {
  const { matches, active } = findState(editor), list = all ? matches : matches.slice(active, active + 1); if (!list.length || !editor.isEditable) return 0; const { tr } = editor.state;
  for (const match of [...list].reverse()) tr.insertText(text, match.from, match.to);
  if (!all) { const end = list[0].from + text.length; tr.setSelection(TextSelection.near(tr.doc.resolve(end))); }
  editor.view.dispatch(tr); return list.length;
}
