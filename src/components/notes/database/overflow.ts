// A row that scrolls sideways without a scrollbar fades at the side where more is hidden, so nothing looks cut off.
import { useLayoutEffect, type RefObject } from 'react';

export function useEdgeFade(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = ref.current; if (!element) return;
    const mark = () => { const left = element.scrollLeft > 1, right = element.scrollLeft + element.clientWidth < element.scrollWidth - 1; const value = left && right ? 'both' : left ? 'left' : right ? 'right' : ''; if ((element.dataset.more || '') !== value) { if (value) element.dataset.more = value; else delete element.dataset.more; } };
    const observer = new ResizeObserver(mark), children = new MutationObserver(mark); observer.observe(element); children.observe(element, { childList: true, subtree: true, characterData: true });
    element.addEventListener('scroll', mark, { passive: true }); mark();
    return () => { observer.disconnect(); children.disconnect(); element.removeEventListener('scroll', mark); };
  }, [ref]);
}
