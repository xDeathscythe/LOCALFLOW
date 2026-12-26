// Spelling corrections in the page editor's own right-click menu. The words come from the spell checker of the system
// (src-tauri/src/spelling.rs: NSSpellChecker on macOS, ISpellChecker on Windows); "Add to dictionary" writes to the
// system's user dictionary, which the web view's red underline follows too.
import type { Editor } from '@tiptap/react';
import type { EditorView } from '@tiptap/pm/view';
import { BookPlus, MoreHorizontal } from 'lucide-react';
import { moveFocus, Popover, type Anchor } from './Popover';

export type SpellWord = { word: string; from: number; to: number };
const letter = /[\p{L}\p{M}\p{N}'’]/u;
/** The word under the pointer, with its place in the document; null outside text or beside the letters. */
export function wordAt(view: EditorView, x: number, y: number): SpellWord | null {
  const range = document.caretRangeFromPoint?.(x, y), text = range?.startContainer; if (!range || !(text instanceof Text) || !view.dom.contains(text) || text.parentElement?.closest('[spellcheck=false],code,pre,.noteNested')) return null;
  const data = text.data; let hit = -1;
  for (const at of [range.startOffset, range.startOffset - 1]) { if (at < 0 || at >= data.length || !/[\p{L}\p{N}]/u.test(data[at])) continue; const box = document.createRange(); box.setStart(text, at); box.setEnd(text, at + 1); const rect = box.getBoundingClientRect(); if (x >= rect.left - 1 && x <= rect.right + 1 && y >= rect.top - 1 && y <= rect.bottom + 1) { hit = at; break; } }
  if (hit < 0) return null; let start = hit, end = hit + 1;
  while (start > 0 && letter.test(data[start - 1])) start--; while (end < data.length && letter.test(data[end])) end++;
  // Quotes around a word are no part of it.
  while (start < end && /['’]/.test(data[start])) start++; while (end > start && /['’]/.test(data[end - 1])) end--;
  const word = data.slice(start, end); if (!word || word.length > 64 || /^\d+$/.test(word)) return null;
  try { const from = view.posAtDOM(text, start); return { word, from, to: from + word.length }; } catch { return null; }
}
/** The system's opinion of a word; null where the shell has no spell checker (the browser of the tests, other systems). */
export async function checkSpelling(word: string): Promise<{ misspelled: boolean; suggestions: string[] } | null> {
  try { const result = await window.localflow.spellCheck({ word, language: navigator.language }); return result && typeof result.misspelled === 'boolean' ? { misspelled: result.misspelled, suggestions: (result.suggestions || []).slice(0, 8) } : null; } catch { return null; }
}
export function SpellingMenu({ editor, word, from, to, suggestions, anchor, close, more }: SpellWord & { editor: Editor; suggestions: string[]; anchor: Anchor; close: () => void; more: () => void }) {
  const current = () => editor.state.doc.textBetween(from, to) === word;
  const replace = (value: string) => { close(); if (!current()) return; editor.chain().focus().insertContentAt({ from, to }, value).run(); };
  return <Popover anchor={anchor} label={`Spelling of ${word}`} role="menu" close={close} className="noteSmallMenu noteSpellMenu"><div onKeyDown={moveFocus}>
    {suggestions.length ? suggestions.map(value => <button key={value} type="button" role="menuitem" className="noteSpellChoice" onClick={() => replace(value)}><span dir="auto">{value}</span></button>) : <p className="noteSpellNone">No suggestions</p>}
    <hr/>
    <button type="button" role="menuitem" onClick={() => { close(); void window.localflow.spellLearn({ word, language: navigator.language }).catch(() => {}); }}><BookPlus size={14}/><span>Add “{word}” to dictionary</span></button>
    <button type="button" role="menuitem" onClick={() => { close(); more(); }}><MoreHorizontal size={14}/><span>Block actions</span></button>
  </div></Popover>;
}
