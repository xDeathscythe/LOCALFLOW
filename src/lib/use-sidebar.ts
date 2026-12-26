import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

const KEY = 'localflow.sidebar.v1', SLIDE: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' };
const saved = (): boolean => { try { return localStorage.getItem(KEY) !== 'hidden'; } catch { return true; } };

export interface Sidebar { open: boolean; peek: boolean; toggle: () => void; edge: { onPointerEnter: () => void; onPointerLeave: () => void }; pane: { onPointerEnter: () => void; onPointerLeave: () => void } }

/** Hides, shows and briefly floats the sidebar. The page is laid out once and then slides, so a long note never reflows on the way. */
export function useSidebar(aside: RefObject<HTMLElement | null>, workspace: RefObject<HTMLElement | null>): Sidebar {
  const [open, setOpen] = useState(saved), [peek, setPeek] = useState(false);
  const timer = useRef(0), width = useRef(0), first = useRef(true);
  const toggle = useCallback(() => {
    clearTimeout(timer.current); width.current = aside.current?.offsetWidth ?? 0; setPeek(false);
    setOpen(now => { try { localStorage.setItem(KEY, now ? 'hidden' : 'shown'); } catch { /* It opens as usual next time. */ } return !now; });
  }, [aside]);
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
      if (!next && aside.current?.querySelector(':popover-open, [aria-expanded="true"], :focus-visible')) { later(false, 400); return; }
      setPeek(next);
    }, wait);
  }, [aside]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    open, peek: peek && !open, toggle,
    edge: { onPointerEnter: () => later(true, 140), onPointerLeave: () => clearTimeout(timer.current) },
    pane: { onPointerEnter: () => clearTimeout(timer.current), onPointerLeave: () => { if (!open) later(false, 320); } },
  };
}
