import { NodeSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/react';
import { currentBlock } from '~/src/components/notes/block-actions';
import { pick, picked } from './commands';

const HOLD = 380, SLOP = 8, EDGE = 96;
type Host = { page: HTMLElement; scroller(): Element; canPick(target: Element): boolean; onPick(): void; onDrag(active: boolean): void };
type Drop = { at: number; y: number; left: number; width: number };

/** A long press picks a block up. Moving on, or pulling its grip later, carries it to another place. */
export function createGestures(editor: Editor, { page, scroller, canPick, onPick, onDrag }: Host) {
  const { view } = editor, stop = new AbortController(), { signal } = stop;
  const grip = document.createElement('button'), line = document.createElement('div');
  grip.className = 'grip'; grip.type = 'button'; grip.hidden = true; grip.setAttribute('aria-label', 'Drag to move this block'); grip.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i>';
  line.className = 'dropLine'; line.hidden = true; page.append(line, grip);

  let timer = 0, start = { x: 0, y: 0 }, pointer: number | null = null, held = false, ghost: HTMLElement | null = null, drop: Drop | null = null, y = 0, frame = 0;
  const element = (position: number) => { const dom = view.nodeDOM(position); return dom instanceof HTMLElement ? dom : null; };
  const at = (x: number, top: number) => { const box = view.dom.getBoundingClientRect(), found = view.posAtCoords({ left: Math.min(Math.max(x, box.left + 4), box.right - 4), top }); return found && (found.inside >= 0 && view.state.doc.nodeAt(found.inside)?.isAtom && view.state.doc.nodeAt(found.inside)?.isBlock ? found.inside : found.pos); };

  const place = () => {
    const block = !editor.isEditable && picked(editor), dom = block && !ghost && element(block.from);
    page.classList.toggle('holding', Boolean(block)); grip.hidden = !dom; if (!dom) return;
    const box = dom.getBoundingClientRect(), base = page.getBoundingClientRect();
    grip.style.transform = `translateY(${box.top - base.top + Math.min(box.height / 2, 60) - 22}px)`;
  };

  const target = (): Drop | null => {
    const block = picked(editor), position = at(start.x, y); if (!block || position == null) return null;
    const { doc } = view.state, over = doc.nodeAt(position)?.isBlock && doc.nodeAt(position)?.isAtom ? { from: position, to: position + doc.nodeAt(position)!.nodeSize } : hovered(position), dom = over && element(over.from);
    if (!over || !dom) return null;
    const box = dom.getBoundingClientRect(), base = page.getBoundingClientRect(), after = y > box.top + box.height / 2, spot = after ? over.to : over.from;
    if (spot >= block.from && spot <= block.to) return null;   // where it already is, or inside itself
    return { at: spot, y: (after ? box.bottom : box.top) - base.top, left: box.left - base.left, width: box.width };
  };
  // `currentBlock` answers for the selection when asked about its own position, so ask one step inside.
  const hovered = (position: number) => currentBlock(editor, position === view.state.selection.from ? position + 1 : position);

  const show = () => {
    drop = target(); line.hidden = !drop;
    if (drop) { line.style.transform = `translate(${drop.left}px, ${drop.y - 1.5}px)`; line.style.width = `${drop.width}px`; }
    if (ghost) ghost.style.transform = `translate3d(0, ${y - start.y}px, 0) scale(1.02)`;
  };
  const roll = () => {
    if (!ghost) return;
    const pull = y < EDGE ? y - EDGE : y > innerHeight - EDGE ? y - innerHeight + EDGE : 0;
    if (pull) { scroller().scrollTop += pull / 7; show(); }
    frame = requestAnimationFrame(roll);
  };
  const lift = () => {
    const block = picked(editor), dom = block && element(block.from); if (!dom) return;
    const box = dom.getBoundingClientRect(); start = { ...start, y };
    ghost = document.createElement('div'); ghost.className = `ghost ${view.dom.className}`; ghost.setAttribute('aria-hidden', 'true');
    // A lone list row needs its list around it to look like one.
    const inner = dom.tagName === 'LI' ? dom.parentElement!.cloneNode() as HTMLElement : null, copy = dom.cloneNode(true) as HTMLElement; copy.classList.remove('ProseMirror-selectednode');
    if (inner) { inner.append(copy); ghost.append(inner); } else ghost.append(copy);
    Object.assign(ghost.style, { top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px` });
    page.append(ghost); dom.classList.add('lifted'); page.classList.add('dragging'); onDrag(true); place(); frame = requestAnimationFrame(roll);
  };
  const land = () => {
    const block = picked(editor), to = drop;
    cancelAnimationFrame(frame); ghost?.remove(); ghost = null; drop = null; line.hidden = true; page.classList.remove('dragging'); page.querySelector('.lifted')?.classList.remove('lifted');
    if (block && to) move(editor, block, to.at);
    onDrag(false); place();
  };
  const end = () => { clearTimeout(timer); if (ghost) land(); pointer = null; };

  const down = (event: PointerEvent, now: boolean) => {
    if (pointer !== null || !event.isPrimary || event.button) return;
    pointer = event.pointerId; start = { x: event.clientX, y: event.clientY }; y = event.clientY; held = now; clearTimeout(timer);
    if (!now) timer = window.setTimeout(() => { const position = at(start.x, start.y); if (position == null) return; held = true; pick(editor, position); if (picked(editor)) onPick(); }, HOLD);
  };
  view.dom.addEventListener('pointerdown', event => { held = false; if (event.target instanceof Element && canPick(event.target)) down(event, false); }, { signal });
  grip.addEventListener('pointerdown', event => { event.preventDefault(); grip.setPointerCapture(event.pointerId); down(event, true); }, { signal });
  window.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    y = event.clientY;
    if (!held) { if (Math.hypot(event.clientX - start.x, y - start.y) > SLOP) end(); return; }
    if (!ghost && Math.abs(y - start.y) > SLOP) lift();
    if (ghost) show();
  }, { signal });
  for (const name of ['pointerup', 'pointercancel'] as const) window.addEventListener(name, event => { if (event.pointerId === pointer) end(); }, { signal });
  // Once a block is held the finger moves the block, not the page.
  for (const element of [view.dom, grip]) element.addEventListener('touchmove', event => { if (held && event.cancelable) event.preventDefault(); }, { signal, passive: false });
  view.dom.addEventListener('contextmenu', event => { if (held || !editor.isEditable) event.preventDefault(); }, { signal });
  window.addEventListener('resize', place, { signal });
  return { place, /** True right after a long press, so its release is not also a tap. */ get held() { return held; }, close() { stop.abort(); end(); grip.remove(); line.remove(); } };
}

/** Moves a block between two others. A list row that leaves its list takes a list of the same kind with it. */
export function move(editor: Editor, block: NodeSelection, to: number) {
  const { state } = editor, $from = state.doc.resolve(block.from), list = $from.parent, { node } = block;
  const tr = state.tr.deleteRange(block.from, block.to), at = tr.mapping.map(to), $at = tr.doc.resolve(at), index = $at.index();
  const loose = ['listItem', 'taskItem'].includes(node.type.name) && !$at.parent.canReplaceWith(index, index, node.type);
  tr.replaceRangeWith(at, at, loose ? list.type.create({ ...list.attrs, blockId: null, comments: [] }, node) : node);
  let landed: number | null = null;
  tr.doc.nodesBetween(Math.max(0, at - 2), Math.min(tr.doc.content.size, at + node.nodeSize + 4), (child, pos) => { if (landed === null && child.eq(node)) landed = pos; return landed === null; });
  if (landed !== null) tr.setSelection(NodeSelection.create(tr.doc, landed));
  editor.view.dispatch(tr.scrollIntoView());
}
