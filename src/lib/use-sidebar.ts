import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

const KEY = 'localflow.sidebar.v1', SLIDE: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' };
const saved = (): boolean => { try { return localStorage.getItem(KEY) !== 'hidden'; } catch { return true; } };

export interface Sidebar { open: boolean; peek: boolean; toggle: () => void; edge: { onPointerEnter: () => void; onPointerLeave: () => void }; pane: { onPointerEnter: () => void; onPointerLeave: () => void } }

/** Hides, shows and briefly floats the sidebar. The page is laid out once and then slides, so a long note never reflows on the way. */
export function useSidebar(aside: RefObject<HTMLElement | null>, workspace: RefObject<HTMLElement | null>, notes: boolean): Sidebar {
  const [preferred, setPreferred] = useState(saved), [peek, setPeek] = useState(false);
  // A temporary sidebar in a narrow Notes window leaves the normal preference intact.
  const [small, setSmall] = useState(() => matchMedia('(max-width: 600px)').matches);
  const [temporary, setTemporary] = useState(false), narrow = notes && small, open = narrow ? temporary : preferred;
  useEffect(() => {
    const media = matchMedia('(max-width: 600px)');
    const resize = () => { setSmall(media.matches); setTemporary(false); setPeek(false); };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    if (!narrow || !temporary) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target as Element)?.closest?.('.sidebar, .windowNavigation, [data-note-popover], [role=menu], [role=dialog]')) setTemporary(false);
    };
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [narrow, temporary]);
  const timer = useRef(0), width = useRef(0), first = useRef(true);
  const toggle = useCallback(() => {
    clearTimeout(timer.current); width.current = aside.current?.offsetWidth ?? 0; setPeek(false);
    if (narrow) { setTemporary(now => !now); return; }
    setPreferred(now => { try { localStorage.setItem(KEY, now ? 'hidden' : 'shown'); } catch { /* It opens as usual next time. */ } return !now; });
  }, [aside, narrow]);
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
      // Keep an open menu visible. Expanded folders and sections are part of the tree.
      if (!next && aside.current?.querySelector(':popover-open, [aria-expanded="true"]:not([role="treeitem"], .wsSectionTitle), :focus-visible')) { later(false, 400); return; }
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
