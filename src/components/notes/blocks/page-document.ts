import type { Editor, JSONContent } from '@tiptap/core';
import { DOMParser as SchemaParser } from '@tiptap/pm/model';
import type { MarkdownNote } from '../../../lib/workspace';

/** The document of any page: rich, imported HTML, or Markdown only. */
export function pageDocument(editor: Editor, note: Pick<MarkdownNote, 'content' | 'document' | 'html'>): JSONContent {
  return note.document || (note.html ? SchemaParser.fromSchema(editor.schema).parse(new DOMParser().parseFromString(note.html, 'text/html').body).toJSON() : editor.markdown!.parse(note.content));
}
