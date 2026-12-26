import { Extension, type Editor } from '@tiptap/core';
import { createRoot, type Root } from 'react-dom/client';
import { createElement } from 'react';
import { PageIcon, type IconValue } from '../PageIcon';

/** What a block may ask of the editor around it: a picker beside an element, a page, the comments. */
export type BlockRequest =
  | { type: 'icon'; pos: number; element: HTMLElement; value: IconValue }
  | { type: 'date'; pos: number; element: HTMLElement }
  | { type: 'math'; pos: number; element: HTMLElement }
  | { type: 'image'; pos: number }
  | { type: 'comment'; thread: string }
  | { type: 'media'; kind: string; pos?: number };
export type EditorCommand = 'comment' | 'menu' | 'link' | 'math' | 'ai' | 'find' | 'move' | 'copy-link' | 'page';
export type Bridge = { /** the slash, mention and emoji menus take keys first */ menuKey?: (event: KeyboardEvent) => boolean; command?: (name: EditorCommand) => void; /** quick notes and small editors inside forms */ simple?: boolean; noteId?: string; openNote?: (id: string) => void; request?: (value: BlockRequest) => void };
// A function, because options are copied and the bridge must stay the same object.
export const NoteBridge = Extension.create<{ bridge: () => Bridge }, { bridge: Bridge }>({
  name: 'noteBridge', addOptions: () => ({ bridge: () => ({}) }), addStorage() { return { bridge: this.options.bridge() }; },
});
export const bridgeOf = (editor: Editor): Bridge => (editor.storage as unknown as { noteBridge?: { bridge: Bridge } }).noteBridge?.bridge || {};
export const openPage = (editor: Editor, id: string) => { const { openNote } = bridgeOf(editor); if (openNote) openNote(id); else window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })); };

// Small icons inside blocks that are drawn without React.
const roots = new WeakMap<HTMLElement, Root>();
export function drawIcon(element: HTMLElement, value: IconValue, size: number, kind?: 'note' | 'folder' | 'database') {
  if (value.iconText && !value.iconText.startsWith('i:') && !roots.has(element)) { element.textContent = value.iconText; return; }
  let root = roots.get(element); if (!root) { element.textContent = ''; root = createRoot(element); roots.set(element, root); }
  root.render(createElement(PageIcon, { value, size, kind }));
}
export function releaseIcon(element: HTMLElement) { const root = roots.get(element); if (root) { roots.delete(element); setTimeout(() => root.unmount()); } }
/** One text for all kinds of icon, as blocks store it: emoji, "i:Name:color", an address, or "none". */
export const iconOf = (value?: string | null): IconValue => !value || value === 'none' ? {} : /^(localflow-asset|https?):/.test(value) ? { icon: value } : { iconText: value };
export const iconText = (value: IconValue) => value.iconText || value.icon || 'none';
