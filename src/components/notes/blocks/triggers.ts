import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';

export type TriggerKind = 'slash' | 'mention' | 'page' | 'plus' | 'emoji';
export type Trigger = { kind: TriggerKind; from: number; to: number; query: string };
type State = { open: Trigger | null };
const key = new PluginKey<State>('noteTriggers');
const signs: [TriggerKind, string, RegExp][] = [
  // The sign and what may stand before it: no menu inside numbers, paths, times or mail addresses.
  ['slash', '/', /(^|[\s([{"'“‘—–,.;!?])$/], ['page', '[[', /$/], ['mention', '@', /(^|[^\p{L}\p{N}.])$/u], ['plus', '+', /(^|\s)$/], ['emoji', ':', /(^|[^\p{L}\p{N}:/])$/u],
];
const textBefore = (state: EditorState) => { const { $from, empty } = state.selection; if (!empty || !(state.selection instanceof TextSelection) || !$from.parent.isTextblock || $from.parent.type.spec.code || $from.marks().some(mark => mark.type.name === 'code')) return null; return $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc'); };
/** The text the user types after /, @, [[, + or : stays in the page and filters the menu. */
export const Triggers = Extension.create<{ kinds: TriggerKind[] }>({
  name: 'noteTriggers', addOptions: () => ({ kinds: ['slash', 'mention', 'page', 'plus', 'emoji'] }),
  addProseMirrorPlugins() {
    const { kinds } = this.options, editor = this.editor;
    return [new Plugin<State>({
      key,
      state: {
        init: () => ({ open: null }),
        apply: (tr, value, before, after) => {
          if (tr.getMeta(key) === 'close' || !editor.isEditable) return { open: null };
          const text = textBefore(after); if (text === null) return { open: null }; const { $from } = after.selection;
          if (value.open) {
            const from = tr.mapping.map(value.open.from, -1), sign = signs.find(entry => entry[0] === value.open!.kind)![1], offset = from - $from.start();
            if (offset < 0 || offset > text.length || !text.slice(offset).startsWith(sign)) return { open: null }; const query = text.slice(offset + sign.length);
            if (query.length > 40 || /\s{2}|^\s|\ufffc/.test(query) || value.open.kind === 'emoji' && /\s/.test(query)) return { open: null };
            return { open: { kind: value.open.kind, from, to: $from.pos, query } };
          }
          if (!tr.docChanged || tr.getMeta('paste') || tr.getMeta('history$') || tr.getMeta('noTrigger')) return value; const old = textBefore(before);
          // Only typing opens a menu: exactly one character more in this line.
          if (old === null ? text.length > 2 : text.length !== old.length + 1) return value;
          for (const [kind, sign, allowed] of signs) if (kinds.includes(kind) && text.endsWith(sign) && allowed.test(text.slice(0, -sign.length))) return { open: { kind, from: $from.pos - sign.length, to: $from.pos, query: '' } };
          return value;
        },
      },
    })];
  },
});
export const triggerOf = (state: EditorState) => key.getState(state)?.open || null;
export const closeTrigger = (state: EditorState) => state.tr.setMeta(key, 'close');
