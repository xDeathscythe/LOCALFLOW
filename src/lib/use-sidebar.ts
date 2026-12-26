import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

const NARROW = 640, KEY = 'localflow.sidebar.v1', SLIDE: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' };
const saved = (): boolean => { try { return localStorage.getItem(KEY) !== 'hidden'; } catch { return true; } };

export interface Sidebar { open: boolean; peek: boolean; toggle: () => void; /** The strip at the window's edge that shows the hidden sidebar for a moment. */ edge: RefObject<HTMLDivElement | null> }

/** Hides, shows and briefly floats the sidebar. The page is laid out once and then slides, so a long note never reflows on the way. */
export function useSidebar(aside: RefObject<HTMLElement | null>, workspace: RefObject<HTMLElement | null>): Sidebar {
  const [wide, setWide] = useState(saved), [peek, setPeek] = useState(false);
  // In a narrow window the sidebar would cover the page: it starts folded there, and that is not remembered.
  const [narrow, setNarrow] = useState(() => innerWidth <= NARROW), [over, setOver] = useState(false), open = narrow ? over : wide;
  const timer = useRef(0), width = useRef(0), first = useRef(true), edge = useRef<HTMLDivElement>(null);
  const toggle = useCallback(() => {
    clearTimeout(timer.current); width.current = aside.current?.offsetWidth ?? 0; setPeek(false);
    if (innerWidth <= NARROW) { setOver(now => !now); return; }
    setWide(now => { try { localStorage.setItem(KEY, now ? 'hidden' : 'shown'); } catch { /* It opens as usual next time. */ } return !now; });
  }, [aside]);
  useEffect(() => {
    const resize = () => { const now = innerWidth <= NARROW; setNarrow(now); if (!now) setOver(false); };
    const beside = (event: PointerEvent) => { if (innerWidth <= NARROW && !(event.target as Element | null)?.closest?.('.sidebar, .windowNavigation, [data-note-popover], [role=menu], [role=dialog]')) setOver(false); };
    window.addEventListener('resize', resize); window.addEventListener('pointerdown', beside);
    return () => { window.removeEventListener('resize', resize); window.removeEventListener('pointerdown', beside); };
  }, []);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = open ? -width.current : width.current;
    workspace.current?.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], SLIDE);
    aside.current?.animate(open ? [{ transform: `translateX(${from}px)` }, { transform: 'none' }] : [{ visibility: 'visible', transform: 'none' }, { visibility: 'visible', transform: 'translateX(-28%)' }], SLIDE);
  }, [open, aside, workspace]);
  const later = useCallback((next: boolean, wait: number) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      // An open menu belongs to the sidebar even while the pointer is outside it.
      // Open branches of the page tree are expanded too, but no menus; the menus of Notes lie outside the sidebar.
      if (!next && (aside.current?.querySelector(':popover-open, [aria-haspopup][aria-expanded="true"], input:focus, textarea:focus') || document.querySelector('[data-note-popover], .notesPageMenu'))) { later(false, 400); return; }
      setPeek(next);
    }, wait);
  }, [aside]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Listened to on the elements themselves: the pages of Notes are drawn into the sidebar from elsewhere, so React does not count them as part of it.
  // A quick pointer leaves the edge without ever being over the sidebar; entering either keeps it open.
  useEffect(() => {
    const pane = aside.current, strip = edge.current; if (!pane || open) return;
    const show = () => later(true, 140), hide = () => later(false, 320), keep = () => clearTimeout(timer.current);
    pane.addEventListener('pointerenter', keep); pane.addEventListener('pointerleave', hide); strip?.addEventListener('pointerenter', show); strip?.addEventListener('pointerleave', hide);
    return () => { pane.removeEventListener('pointerenter', keep); pane.removeEventListener('pointerleave', hide); strip?.removeEventListener('pointerenter', show); strip?.removeEventListener('pointerleave', hide); };
  }, [open, aside, later]);
  return { open, peek: peek && !open, toggle, edge };
}
