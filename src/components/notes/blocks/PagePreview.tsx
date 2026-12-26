import { EditorContent, useEditor } from '@tiptap/react';
import type { JSONContent } from '@tiptap/core';
import { noteExtensions } from '../extensions';
import '../../../styles/note-editor.css';

/** A page that is only read: versions, comparisons, Trash. Give it a new `key` for other content. */
export function PagePreview({ document, content, html, onOpenNote }: { document?: JSONContent; content?: string; html?: string; onOpenNote?: (id: string) => void }) {
  const editor = useEditor({ immediatelyRender: false, editable: false, extensions: noteExtensions(onOpenNote, { simple: true, openNote: onOpenNote || (() => {}) }), content: document || html || content || '', contentType: document ? 'json' : html ? 'html' : 'markdown', editorProps: { attributes: { class: 'noteProse markdownBody', 'aria-label': 'Page preview', role: 'document' } } });
  return <EditorContent editor={editor} className="notePagePreview"/>;
}
