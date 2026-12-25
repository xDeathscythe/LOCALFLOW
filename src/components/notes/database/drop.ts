// Things dropped on a database become rows: one per file, or one per text block (paragraph, heading, list item, line).
// Blocks dragged out of a page move: the page loses them, as when they are dragged elsewhere in it.
import type { EditorView } from '@tiptap/pm/view';
import { errorText, toast } from './api';
import { uploadFiles } from './editors';
import { addProperty } from './properties';
import type { LoadedApi } from './useDatabase';

const blocks = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,td,dt,dd';
/** The texts of the dropped blocks, in order; at most 500. */
export function droppedTexts(data: DataTransfer): string[] {
  const html = data.getData('text/html'), plain = data.getData('text/plain'); let texts: string[] = [];
  if (html) { const body = new DOMParser().parseFromString(html, 'text/html').body, found = [...body.querySelectorAll<HTMLElement>(blocks)].filter(element => !element.querySelector(blocks)); texts = found.map(element => (element.textContent || '').replace(/\s+/g, ' ').trim()); if (!found.length) texts = [(body.textContent || '').trim()]; }
  if (!texts.some(Boolean) && plain) texts = plain.split(/\r?\n/).map(line => line.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ xX]\])\s+/, '').trim());
  return texts.filter(Boolean).slice(0, 500);
}
/** The editor a drag started in, when it is moving its own blocks. */
function dragSource(): EditorView | null {
  for (const element of document.querySelectorAll('.ProseMirror')) { const view = (element as HTMLElement & { editor?: { view?: EditorView } }).editor?.view as (EditorView & { dragging?: { slice: unknown; move: boolean } | null }) | undefined; if (view?.dragging) return view; }
  return null;
}
export const accepts = (data: DataTransfer) => data.types.includes('Files') || data.types.includes('text/plain') || data.types.includes('text/html');
/** Returns false when the drop is not for the database (a field, a page body inside it). */
export function dropOnDatabase(api: LoadedApi, event: React.DragEvent, section: HTMLElement): boolean {
  const target = event.target as Element, editor = target.closest('.ProseMirror,input,textarea,[contenteditable=true]');
  if (editor && section.contains(editor)) return false;
  const files = [...event.dataTransfer.files], texts = files.length ? [] : droppedTexts(event.dataTransfer); if (!files.length && !texts.length) return false;
  event.preventDefault(); event.stopPropagation(); const source = files.length ? null : dragSource() as (EditorView & { dragging?: { slice: { eq?: (other: unknown) => boolean }; move: boolean } | null }) | null;
  // The editor forgets its drag right after the drop: what moves is taken now and removed once the rows exist.
  const moving = source?.dragging?.move && !source.state.selection.empty && source.dragging.slice.eq?.(source.state.selection.content()) ? { view: source, from: source.state.selection.from, to: source.state.selection.to, doc: source.state.doc } : null;
  void (async () => {
    try {
      if (files.length) { const uploaded = await uploadFiles(files), property = api.database.properties.find(item => item.type === 'files') || addProperty(api, 'files', 'Files'); for (const file of uploaded) await api.addRow({ label: file.name.replace(/\.[^.]+$/, ''), values: { [property.id]: [file] }, edit: false }); toast(uploaded.length === 1 ? 'One row was made from the file' : `${uploaded.length} rows were made from the files`); return; }
      for (const label of texts) await api.addRow({ label: label.slice(0, 300), edit: false });
      if (moving && !moving.view.isDestroyed && moving.view.state.doc === moving.doc) moving.view.dispatch(moving.view.state.tr.delete(moving.from, moving.to));
      toast(texts.length === 1 ? 'One row was made from the text' : `${texts.length} rows were made from the text`);
    } catch (error) { toast(errorText(error), true); }
  })();
  return true;
}
