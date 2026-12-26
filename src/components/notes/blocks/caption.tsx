import { useEffect, useLayoutEffect, useRef } from 'react';
import { Extension } from '@tiptap/core';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { Plugin, Selection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { FreshCaret } from './fresh-caret';
import { NoteLink } from './marks';

// Captions with styled text: bold, italic, underline, strike, code and links, stored as one line of Markdown.
const Line = Extension.create<{ placeholder: string; done: () => void }>({
  name: 'captionLine', priority: 1000, addOptions: () => ({ placeholder: '', done: () => {} }),
  addKeyboardShortcuts() { return { Enter: () => { this.options.done(); return true; }, 'Shift-Enter': () => true, Escape: () => { this.options.done(); return true; } }; },
  addProseMirrorPlugins() { const { placeholder } = this.options; return [new Plugin({ props: { decorations: ({ doc }) => doc.childCount === 1 && !doc.firstChild!.content.size ? DecorationSet.create(doc, [Decoration.node(0, doc.firstChild!.nodeSize, { 'data-placeholder': placeholder })]) : null } })]; },
});
/** The text of a caption without its marks, for the picture viewer and screen readers. */
export const plainCaption = (value?: string | null) => String(value || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|~~|\*|_|`|<\/?u>)/g, '');
export function CaptionField({ value, editable, autoFocus, label, change, leave, blur }: { value: string; editable: boolean; autoFocus?: boolean; label: string; change: (markdown: string | null) => void; /** Enter or Escape */ leave: () => void; /** the focus went elsewhere */ blur: () => void }) {
  const latest = useRef({ change, leave, blur }), sent = useRef(value); latest.current = { change, leave, blur };
  const editor: Editor | null = useEditor({
    // Made at once and focused in the same click, so the first letters typed land in the caption.
    immediatelyRender: true, editable, content: value, contentType: 'markdown',
    extensions: [FreshCaret, StarterKit.configure({ heading: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, blockquote: false, codeBlock: false, horizontalRule: false, hardBreak: false, link: false, trailingNode: false, dropcursor: false }), NoteLink.configure({ openOnClick: !editable, protocols: ['localflow-note'] }), Markdown, Line.configure({ placeholder: 'Write a caption', done: () => latest.current.leave() })],
    editorProps: { attributes: { class: 'noteCaptionText', role: 'textbox', 'aria-label': label, 'aria-multiline': 'false' } },
    onUpdate: ({ editor }) => { const text = editor.getMarkdown().replace(/\n+/g, ' ').trim(); sent.current = text; latest.current.change(text || null); },
    onBlur: () => latest.current.blur(),
  });
  // A change from outside (undo in the page, another copy of a synced block) reaches the field.
  useEffect(() => { if (!editor || editor.isFocused || value === sent.current) return; sent.current = value; editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false }); }, [editor, value]);
  useEffect(() => { editor?.setEditable(editable, false); }, [editor, editable]);
  // The focus command of the editor waits for the next frame; the view takes the focus at once.
  useLayoutEffect(() => { if (!autoFocus || !editor || editor.isDestroyed) return; editor.view.dispatch(editor.state.tr.setSelection(Selection.atEnd(editor.state.doc))); editor.view.focus(); }, [editor]);
  return <EditorContent editor={editor} className="noteCaptionField"/>;
}
