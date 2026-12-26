import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

// The browser tells the editor about a caret moved by a click a moment after the click. On a busy computer the next key
// comes first, and the editor would still write over what was selected before, such as a heading. So it looks for itself.
const look = (view: EditorView) => {
  if (!view.composing) (view as EditorView & { domObserver: { flush: () => void } }).domObserver.flush();
  return false;
};
export const FreshCaret = Extension.create({
  name: 'freshCaret', priority: 10_000,
  addProseMirrorPlugins: () => [new Plugin({ props: { handleDOMEvents: { keydown: look, beforeinput: look, paste: look, cut: look } } })],
});
