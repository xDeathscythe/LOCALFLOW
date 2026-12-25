import { Extension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const Hint = Extension.create<{ text: string }>({
  name: 'commentHint', addOptions: () => ({ text: '' }),
  addProseMirrorPlugins() { const { text } = this.options; return [new Plugin({ props: { decorations: ({ doc }) => doc.childCount === 1 && doc.firstChild!.isTextblock && !doc.firstChild!.content.size ? DecorationSet.create(doc, [Decoration.node(0, doc.firstChild!.nodeSize, { 'data-placeholder': text })]) : null } })]; },
});
export const commentExtensions = (placeholder: string) => [
  StarterKit.configure({ heading: false, horizontalRule: false, link: { openOnClick: false, protocols: ['localflow-note', 'localflow-date', 'localflow-person'] } }), Markdown, Hint.configure({ text: placeholder }),
];
