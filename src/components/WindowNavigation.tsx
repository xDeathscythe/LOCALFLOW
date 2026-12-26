import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, PanelLeft } from 'lucide-react';
import { startWindowDrag, windowControl } from '../lib/desktop';

const mac = navigator.platform.startsWith('Mac');

interface WindowNavigationProps { open: boolean; toggle: () => void; canGoBack: boolean; canGoForward: boolean; move: (direction: -1 | 1) => void }

/** Sidebar toggle and page history, at the same spot whether the sidebar is there or not. */
export function WindowNavigation({ open, toggle, canGoBack, canGoForward, move }: WindowNavigationProps) {
  const act = useRef({ toggle, move }); act.current = { toggle, move };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return; // a board moves its card with Alt + arrow
      const history = mac ? event.metaKey && !event.altKey && { BracketLeft: -1, BracketRight: 1 }[event.code] : event.altKey && !event.ctrlKey && { ArrowLeft: -1, ArrowRight: 1 }[event.code];
      if (history) { event.preventDefault(); act.current.move(history as -1 | 1); }
      else if ((mac ? event.metaKey : event.ctrlKey) && !event.altKey && (event.code === 'Backslash' || event.key === '\\')) { event.preventDefault(); act.current.toggle(); }
    };
    // The side buttons of a mouse would otherwise leave the page.
    const mouse = (event: MouseEvent) => { if (event.button !== 3 && event.button !== 4) return; event.preventDefault(); if (event.type === 'mouseup') act.current.move(event.button === 3 ? -1 : 1); };
    window.addEventListener('keydown', key); window.addEventListener('mousedown', mouse); window.addEventListener('mouseup', mouse);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mousedown', mouse); window.removeEventListener('mouseup', mouse); };
  }, []);
  const label = open ? 'Hide sidebar' : 'Show sidebar', hint = mac ? '⌘\\' : 'Ctrl+\\';
  return <div className="windowNavigation" role="group" aria-label="Window navigation"
    onPointerDown={startWindowDrag} onDoubleClick={event => { if (!(event.target as HTMLElement).closest('button')) void windowControl('maximize'); }}>
    <button type="button" aria-label={label} title={`${label} (${hint})`} aria-expanded={open} aria-controls="workspace-sidebar" onClick={toggle}><PanelLeft size={16} /></button>
    <div className="windowHistory">
      <button type="button" aria-label="Back" title={`Back (${mac ? '⌘[' : 'Alt+Left'})`} disabled={!canGoBack} onClick={() => move(-1)}><ChevronLeft size={17} /></button>
      <button type="button" aria-label="Forward" title={`Forward (${mac ? '⌘]' : 'Alt+Right'})`} disabled={!canGoForward} onClick={() => move(1)}><ChevronRight size={17} /></button>
    </div>
  </div>;
}
