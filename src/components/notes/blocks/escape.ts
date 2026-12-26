import { useEffect, useRef, type RefObject } from 'react';

/**
 * Escape closes the panel on top also when the keyboard focus is no longer inside it, for example because the menu
 * that opened it gave the focus back to the page. A key pressed inside a panel is handled by that panel itself.
 */
export function useOutsideEscape(panel: RefObject<HTMLElement | null>, close: () => void, active = true) {
  const closing = useRef(close); closing.current = close;
  useEffect(() => {
    if (!active) return;
    const layers = '[data-note-popover],[role=dialog],[role=menu],[role=listbox]';
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !panel.current) return;
      if ((event.target as HTMLElement | null)?.closest?.(layers)) return;
      // Something opened after this panel stands on top of it and goes first; a list or menu inside the panel is part of it.
      if ([...document.querySelectorAll<HTMLElement>(layers)].some(other => other.offsetParent !== null && !other.contains(panel.current) && !panel.current!.contains(other) && panel.current!.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
      event.preventDefault(); event.stopPropagation(); closing.current();
    };
    document.addEventListener('keydown', key, true); return () => document.removeEventListener('keydown', key, true);
  }, [active]);
}
