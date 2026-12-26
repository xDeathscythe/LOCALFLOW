import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

/**
 * Chromium (WebView2 on Windows, the test browser) can keep a stale caret after a block with its own interface,
 * such as a database view, mounts right above the line: the selection looks right, yet letters are dropped
 * until a click. Before a letter goes in, a caret the browser cannot type into is set again from the editor state.
 * WebKit (macOS) types fine there; the check is cheap and changes nothing when the caret is healthy.
 */
export function repairCaret(view: EditorView, event?: KeyboardEvent) {
  if (event && (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.key.length !== 1)) return; if (view.isDestroyed || !view.editable || !view.hasFocus()) return;
  const { selection } = view.state; if (!(selection instanceof TextSelection) || !selection.empty || !selection.$from.parent.isTextblock) return;
  let healthy = true; try { healthy = document.queryCommandEnabled('insertText'); } catch { return; } if (healthy) return;
  const at = view.domAtPos(selection.from), range = document.createRange(), current = getSelection(); if (!current) return;
  range.setStart(at.node, at.offset); range.collapse(true); current.removeAllRanges(); current.addRange(range);
}
/** After a block with its own interface goes in, the caret is checked while that interface loads, so dictated or composed text lands too. */
export function settleCaret(view: EditorView) { for (const wait of [0, 120, 400, 1200]) setTimeout(() => requestAnimationFrame(() => repairCaret(view)), wait); }
