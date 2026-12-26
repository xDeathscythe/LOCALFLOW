import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useOutsideEscape } from './escape';

export type Anchor = { x: number; y: number; /** the space above this line stays free when the panel opens upwards */ top?: number };
export const below = (element: Element, gap = 4): Anchor => { const rect = element.getBoundingClientRect(); return { x: rect.left, y: rect.bottom + gap, top: rect.top - gap }; };
/** The editor of a page takes the focus with its caret at once; a plain focus() puts the caret at the start for a moment,
 *  and a key typed right after the panel closed would land there. */
const giveBack = (element: HTMLElement) => { const view = (element as HTMLElement & { editor?: { isDestroyed?: boolean; view?: { focus(): void } } }).editor; if (view?.view && !view.isDestroyed) view.view.focus(); else element.focus({ preventScroll: true }); };
/** A floating panel that stays inside the window, closes on Escape and on a click outside, and gives the focus back. */
export function Popover({ anchor, close, label, role = 'dialog', className = '', focus = true, children }: { anchor: Anchor; close: () => void; label: string; role?: string; className?: string; focus?: boolean; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null), [place, setPlace] = useState<{ left: number; top: number } | null>(null), closing = useRef(close); closing.current = close;
  useLayoutEffect(() => {
    const element = panel.current!;
    const position = () => {
      const { offsetWidth: width, offsetHeight: height } = element, upwards = anchor.y + height > innerHeight - 8 && anchor.top !== undefined && anchor.top - height > 8;
      const next = { left: Math.max(8, Math.min(anchor.x, innerWidth - width - 8)), top: upwards ? anchor.top! - height : Math.max(8, Math.min(anchor.y, innerHeight - height - 8)) };
      setPlace(current => current?.left === next.left && current.top === next.top ? current : next);
    };
    position(); const observer = new ResizeObserver(position); observer.observe(element); return () => observer.disconnect();
  }, [anchor.x, anchor.y, anchor.top]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // The panel takes the focus at once, so that a key pressed right after it opened goes into it (it is only transparent, not hidden, until placed).
    const take = () => { if (panel.current && !panel.current.contains(document.activeElement)) (panel.current.querySelector<HTMLElement>('[autofocus],input,textarea,button') || panel.current).focus({ preventScroll: true }); };
    if (focus) { take(); requestAnimationFrame(take); }
    // A panel opened from this one lives beside it in the document and is no "outside".
    const outside = (event: PointerEvent) => { const target = event.target as HTMLElement; if (!panel.current?.contains(target) && !(target.closest?.('[data-note-popover]') && panel.current && (target.closest('[data-note-popover]')!.compareDocumentPosition(panel.current) & Node.DOCUMENT_POSITION_PRECEDING))) closing.current(); };
    document.addEventListener('pointerdown', outside, true);
    return () => { document.removeEventListener('pointerdown', outside, true); if (focus && before?.isConnected && (document.activeElement === document.body || !document.activeElement)) giveBack(before); };
  }, []);
  useOutsideEscape(panel, close, focus);
  return createPortal(<div ref={panel} data-note-popover className={`notePopover ${className}`} role={role} aria-label={label} tabIndex={-1} style={place || { left: anchor.x, top: anchor.y, opacity: 0 }}
    onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close(); } }}>{children}</div>, document.body);
}
/** Arrow keys move through the rows of a menu or grid. */
export function moveFocus(event: React.KeyboardEvent, selector = 'button:not(:disabled)', columns = 1) {
  const step = { ArrowDown: columns, ArrowUp: -columns, ...(columns > 1 ? { ArrowRight: 1, ArrowLeft: -1 } : {}) }[event.key]; if (!step) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(selector)], at = items.indexOf(document.activeElement as HTMLElement); if (!items.length || (at < 0 && Math.abs(step) === 1 && columns > 1)) return;
  event.preventDefault(); const next = at < 0 ? 0 : at + step; items[Math.max(0, Math.min(items.length - 1, next))]?.focus();
}
