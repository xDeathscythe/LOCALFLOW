// Dragging with pointer events: HTML drag and drop does not reach the page in the Windows window, pointer events work on both systems.
import type { PointerEvent as ReactPointerEvent } from 'react';

type Options = { /** what follows the pointer; omitted: nothing */ ghost?: () => HTMLElement | string | null; move?: (point: { x: number; y: number; dx: number; dy: number; over: Element | null; shift: boolean }) => void; drop?: (point: { x: number; y: number; dx: number; dy: number; over: Element | null; shift: boolean }) => void; end?: () => void; scroll?: HTMLElement | null; threshold?: number; cursor?: string };
export function startDrag(event: ReactPointerEvent | PointerEvent, { ghost, move, drop, end, scroll, threshold = 4, cursor = 'grabbing' }: Options) {
  if (event.button !== 0) return;
  const x0 = event.clientX, y0 = event.clientY, id = event.pointerId; let active = false, node: HTMLElement | null = null, frame = 0, last = { x: x0, y: y0, shift: false };
  const point = () => ({ x: last.x, y: last.y, dx: last.x - x0, dy: last.y - y0, over: document.elementFromPoint(last.x, last.y), shift: last.shift });
  const begin = () => {
    active = true; document.body.classList.add('dbDragging'); document.body.style.cursor = cursor;
    const value = ghost?.(); if (!value) return;
    node = document.createElement('div'); node.className = 'dbGhost dbTheme';
    if (typeof value === 'string') node.textContent = value; else { const copy = value.cloneNode(true) as HTMLElement; copy.style.width = `${Math.min(320, value.getBoundingClientRect().width)}px`; node.append(copy); }
    document.body.append(node);
  };
  // Holding the pointer at an edge scrolls the view.
  const autoscroll = () => {
    if (!active || !scroll) return; const rect = scroll.getBoundingClientRect(), edge = 42;
    const step = (value: number, from: number, to: number) => value < from + edge ? -Math.min(18, (from + edge - value) / 2.5) : value > to - edge ? Math.min(18, (value - to + edge) / 2.5) : 0;
    const left = step(last.x, rect.left, rect.right), top = step(last.y, rect.top, rect.bottom);
    if (left || top) { scroll.scrollBy(left, top); move?.(point()); }
    frame = requestAnimationFrame(autoscroll);
  };
  const onMove = (next: PointerEvent) => {
    if (next.pointerId !== id) return; last = { x: next.clientX, y: next.clientY, shift: next.shiftKey };
    if (!active) { if (Math.hypot(last.x - x0, last.y - y0) < threshold) return; begin(); frame = requestAnimationFrame(autoscroll); }
    next.preventDefault(); if (node) node.style.transform = `translate(${last.x + 10}px,${last.y + 8}px)`; move?.(point());
  };
  const stop = () => { cancelAnimationFrame(frame); node?.remove(); document.body.classList.remove('dbDragging'); document.body.style.cursor = ''; window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel); window.removeEventListener('keydown', onKey, true); end?.(); };
  const onUp = (next: PointerEvent) => {
    if (next.pointerId !== id) return; last = { x: next.clientX, y: next.clientY, shift: next.shiftKey }; const was = active, target = was ? point() : null; active = false;
    if (was) { const swallow = (click: MouseEvent) => { click.stopPropagation(); click.preventDefault(); }; window.addEventListener('click', swallow, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', swallow, true), 0); }
    stop(); if (target) drop?.(target);
  };
  const onCancel = () => { active = false; stop(); };
  const onKey = (key: KeyboardEvent) => { if (key.key === 'Escape' && active) { key.preventDefault(); key.stopPropagation(); onCancel(); } };
  window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onCancel); window.addEventListener('keydown', onKey, true);
}
/** Before or after the element under the pointer. */
export const side = (element: Element, point: { x: number; y: number }, axis: 'x' | 'y') => { const rect = element.getBoundingClientRect(); return axis === 'x' ? point.x > rect.left + rect.width / 2 : point.y > rect.top + rect.height / 2; };
/** Moves one entry of a list next to another one. */
export function reorder<T>(items: T[], from: number, to: number, after: boolean): T[] {
  if (from < 0 || to < 0 || from === to) return items; const next = [...items], [moved] = next.splice(from, 1); next.splice((to > from ? to - 1 : to) + (after ? 1 : 0), 0, moved); return next;
}
