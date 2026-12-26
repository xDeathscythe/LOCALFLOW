import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { DOMSerializer } from '@tiptap/pm/model';
import { allBlocks, blockAt, BlockSelection, insideOf, insertEntries, isItem, isList, moveBlocks, removeBlocks, selectBlocks, targetBlocks, type Entry, type Target } from './block-ops';
import { rowsFromBlocks } from './block-pages';

let dragged: { editor: Editor; positions: number[] } | null = null;
export const isDragging = () => dragged !== null;
const elementAt = (editor: Editor, pos: number) => { const element = editor.view.nodeDOM(pos); return element instanceof HTMLElement ? element : null; };
/** The innermost block under a point; beside the text the nearest line counts. */
export function blockNear(editor: Editor, x: number, y: number): number | null {
  const box = editor.view.dom.getBoundingClientRect(), style = getComputedStyle(editor.view.dom), left = box.left + parseFloat(style.paddingLeft) + 4, right = box.right - parseFloat(style.paddingRight) - 4;
  const found = editor.view.posAtCoords({ left: Math.max(left, Math.min(right, x)), top: y }); if (!found) return null;
  // An atom reports the place around it.
  return blockAt(editor.state.doc, found.inside >= 0 && editor.state.doc.nodeAt(found.inside)?.isAtom && !editor.state.doc.nodeAt(found.inside)!.isInline ? found.inside : found.pos);
}
export function startDrag(editor: Editor, event: DragEvent, pos: number) {
  const { state } = editor, positions = state.selection instanceof BlockSelection && state.selection.positions.includes(pos) ? state.selection.positions : targetBlocks(state).includes(pos) && targetBlocks(state).length > 1 ? targetBlocks(state) : [pos];
  selectBlocks(editor, positions); dragged = { editor, positions };
  const slice = editor.state.selection.content(), wrapper = document.createElement('div'); wrapper.append(DOMSerializer.fromSchema(editor.schema).serializeFragment(slice.content)); const transfer = event.dataTransfer!;
  transfer.setData('text/html', wrapper.innerHTML); transfer.setData('text/plain', slice.content.textBetween(0, slice.content.size, '\n')); transfer.effectAllowed = 'copyMove';
  const ghost = document.createElement('div'); ghost.className = 'noteDragGhost noteProse markdownBody'; for (const at of positions.slice(0, 4)) { const element = elementAt(editor, at); if (element) ghost.append(element.cloneNode(true)); } ghost.style.width = `${Math.min(520, elementAt(editor, positions[0])?.offsetWidth || 400)}px`; document.body.append(ghost); transfer.setDragImage(ghost, 4, 8); setTimeout(() => ghost.remove());
}
export function endDrag() { dragged = null; }

export function dropTarget(editor: Editor, x: number, y: number): (Target & { rect: DOMRect }) | null {
  const own = dragged?.editor === editor ? dragged.positions : [], { doc } = editor.state, blocks = allBlocks(doc, true); let pos = blockNear(editor, x, y);
  if (pos === null) { const last = blocks.at(-1); if (last === undefined) return null; pos = last; }
  const covered = (at: number) => own.some(start => at >= start && at < start + doc.nodeAt(start)!.nodeSize);
  const node = doc.nodeAt(pos)!, element = elementAt(editor, pos); if (!element) return null; const rect = element.getBoundingClientRect(), name = node.type.name;
  if (name === 'databaseEmbed' && y > rect.top + 14 && y < rect.bottom - 14 && dragged) return { pos, side: 'inside', rect };
  if (x > rect.right - 30 && !covered(pos)) return { pos, side: 'right', rect };
  if (x < rect.left - 50 && !covered(pos)) return { pos, side: 'left', rect };
  const line = isItem(name) || name === 'details' ? (element.querySelector('p,summary') || element).getBoundingClientRect() : rect, before = y < line.top + line.height / 2;
  if (!before && !covered(pos) && insideOf(doc, pos) !== null && (isItem(name) || name === 'details') && x > line.left + 34) return { pos, side: 'inside', rect };
  // Below an open row with others inside means: before the first of them.
  if (!before && (isItem(name) || name === 'details' && node.attrs.open) && !covered(pos)) { const first = blocks.find(at => at > pos! && at < pos! + node.nodeSize); if (first !== undefined && y < elementAt(editor, first)!.getBoundingClientRect().bottom) return { pos: first, side: 'before', rect: elementAt(editor, first)!.getBoundingClientRect() }; }
  return { pos, side: before ? 'before' : 'after', rect };
}
/** Returns true when blocks were dropped here; files and text from outside keep their normal way. */
export function dropBlocks(editor: Editor, x: number, y: number, copy: boolean, target = dropTarget(editor, x, y)) {
  if (!dragged || !target) return false; const { editor: source, positions } = dragged; dragged = null; const { doc } = editor.state;
  if (doc.nodeAt(target.pos)?.type.name === 'databaseEmbed' && target.side === 'inside') { void rowsFromBlocks(source, positions, doc.nodeAt(target.pos)!.attrs.id, copy); return true; }
  if (source === editor) { const tr = moveBlocks(editor.state, positions, target, copy); if (tr) { editor.view.dispatch(closeHistory(tr)); editor.view.focus(); } return true; }
  // Between two editors, for example out of a synced block.
  const from = source.state.doc, entries: Entry[] = positions.map(pos => { const $pos = from.resolve(pos), node = editor.schema.nodeFromJSON($pos.nodeAfter!.toJSON()); return { node, ...(isList($pos.parent.type.name) ? { list: editor.schema.nodeFromJSON($pos.parent.toJSON()) } : {}) }; });
  const { tr } = editor.state, inside = target.side === 'inside' ? insideOf(tr.doc, target.pos) : null, node = tr.doc.nodeAt(target.pos)!;
  insertEntries(tr, inside ?? (target.side === 'before' || target.side === 'left' ? target.pos : target.pos + node.nodeSize), entries); editor.view.dispatch(tr);
  if (!copy) { const cut = source.state.tr; removeBlocks(cut, positions); source.view.dispatch(cut); } editor.view.focus(); return true;
}

/** Dragging from the empty space beside the text selects blocks with a box. */
export function startMarquee(editor: Editor, event: React.PointerEvent, container: HTMLElement) {
  const scroller = container.closest<HTMLElement>('.noteDocumentScroll,.notePopover') || container, x = event.clientX, y = event.clientY, startScroll = scroller.scrollTop, rects = allBlocks(editor.state.doc, true).flatMap(pos => { const element = elementAt(editor, pos); if (!element) return []; const rect = element.getBoundingClientRect(); return [{ pos, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }]; });
  let box: HTMLElement | null = null, pointer = { x, y }, frame = 0;
  const paint = () => {
    const shift = scroller.scrollTop - startScroll, top = Math.min(y - shift, pointer.y), bottom = Math.max(y - shift, pointer.y), left = Math.min(x, pointer.x), right = Math.max(x, pointer.x); if (!box) { if (Math.hypot(pointer.x - x, pointer.y - y) < 5) return; box = document.createElement('div'); box.className = 'noteMarquee'; document.body.append(box); }
    box.style.cssText = `left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px`;
    const hit = rects.filter(rect => rect.bottom - shift > top && rect.top - shift < bottom && rect.right > left && rect.left < right).map(rect => rect.pos);
    // Deeper rows count only when their parent is not crossed at its own line.
    if (hit.length) selectBlocks(editor, hit); else if (editor.state.selection instanceof BlockSelection) editor.commands.setTextSelection(editor.state.selection.from);
  };
  const tick = () => { const rect = scroller.getBoundingClientRect(), speed = pointer.y < rect.top + 40 ? -14 : pointer.y > rect.bottom - 40 ? 14 : 0; if (box && speed) { scroller.scrollTop += speed; paint(); } frame = requestAnimationFrame(tick); };
  const move = (moved: PointerEvent) => { pointer = { x: moved.clientX, y: moved.clientY }; paint(); }, end = () => { cancelAnimationFrame(frame); document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end); box?.remove(); if (box) editor.view.focus(); };
  frame = requestAnimationFrame(tick); document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
}
