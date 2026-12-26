/// <reference types="expo/types" />
import type { DOMImperativeFactory } from 'expo/dom';
import type { Page, Phrase, EditorSchema } from '@/core/types';

/** What the page looks like to its editor. */
export type EditorPage = Pick<Page, 'id' | 'label' | 'content' | 'document' | 'html' | 'presentation' | 'revision'> & { parentLabel?: string };
/** `document` is the page and `content` its Markdown. `html` is empty once the text was changed, as on the desktop. `revision` is the one these words were written on. */
export type PageChange = { schema: EditorSchema; label: string; content: string; document: unknown; html: string; revision: string };
export type PickedImage = { url: string; name: string };

export type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'code';
export type ListKind = 'bulletList' | 'orderedList' | 'taskList';
/** Everything the native controls need to know about the caret. */
export type EditorState = {
  focus: 'page' | 'title' | null;
  style: string;                  // a kind from blocks.ts
  marks: Mark[];
  link: boolean;
  indent: boolean; outdent: boolean; undo: boolean; redo: boolean;
  slash: string | null;           // what was typed after "/"
  block: { type: string; tone: string; up: boolean; down: boolean } | null;   // the block that was picked up
};
export const restState: EditorState = { focus: null, style: 'paragraph', marks: [], link: false, indent: false, outdent: false, undo: false, redo: false, slash: null, block: null };

export type Command =
  | { do: 'pick' }
  | { do: 'mention'; id: string; label: string }
  | { do: 'mark'; mark: Mark }
  | { do: 'turn'; kind: string }                    // the block at the caret, or the picked one
  | { do: 'insert'; kind: string; image?: PickedImage }
  | { do: 'tone'; tone: string }
  | { do: 'duplicate' | 'delete' | 'copy' | 'up' | 'down' | 'indent' | 'outdent' | 'undo' | 'redo' | 'link' | 'blocks' | 'dismiss' | 'leave' | 'release' }
  | { do: 'listen' }
  | { do: 'hear'; phrases: Phrase[] }
  | { do: 'heard'; phrases: Phrase[] };

export interface SurfaceRef extends DOMImperativeFactory {
  run(command: any): void;
  insertMarkdown(markdown: any): void;
  focus(): void;
  flush(ticket: any): void;
}
