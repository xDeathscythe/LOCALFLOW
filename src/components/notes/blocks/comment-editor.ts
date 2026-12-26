import { Extension, type Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { NoteBridge, type Bridge } from './bridge';
import { NoteLink } from './marks';
import { Mention } from './mention';
import { FreshCaret } from './fresh-caret';
import { Triggers } from './triggers';

const Hint = Extension.create<{ text: string }>({
  name: 'commentHint', addOptions: () => ({ text: '' }),
  addProseMirrorPlugins() { const { text } = this.options; return [new Plugin({ props: { decorations: ({ doc }) => doc.childCount === 1 && doc.firstChild!.isTextblock && !doc.firstChild!.content.size ? DecorationSet.create(doc, [Decoration.node(0, doc.firstChild!.nodeSize, { 'data-placeholder': text })]) : null } })]; },
});
/** Comments know styles, lists, links and the chips of a page: @ for people, pages and dates, : for emoji. */
export const commentExtensions = (placeholder: string, bridge: Bridge): Extensions => [
  FreshCaret,
  StarterKit.configure({ heading: false, horizontalRule: false, link: false, trailingNode: false }), NoteLink.configure({ openOnClick: false, protocols: ['localflow-note', 'localflow-date', 'localflow-person', 'localflow-agent'] }), Markdown, NoteBridge.configure({ bridge: () => bridge }), Mention, Triggers.configure({ kinds: ['mention', 'page', 'emoji'] }), Hint.configure({ text: placeholder }),
  Extension.create({ name: 'commentMenuKeys', priority: 1000, addProseMirrorPlugins: () => [new Plugin({ props: { handleKeyDown: (_view, event) => { if (event.isComposing || !bridge.menuKey?.(event)) return false; event.preventDefault(); return true; } } })] }),
];
