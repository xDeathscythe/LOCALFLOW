// Renders only the entries near the visible part of a scroller. Heights are estimated first and measured once shown.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';

export function useVirtual({ keys, estimate, scroller, list, overscan = 10 }: { keys: string[]; estimate: (index: number) => number; scroller: RefObject<HTMLElement | null>; list: RefObject<HTMLElement | null>; overscan?: number }) {
  const sizes = useRef(new Map<string, number>()), [version, setVersion] = useState(0), [range, setRange] = useState({ start: 0, end: Math.min(keys.length, 40) }), frame = useRef(0);
  const offsets = useMemo(() => { const result = new Float64Array(keys.length + 1); for (let i = 0; i < keys.length; i++) result[i + 1] = result[i] + (sizes.current.get(keys[i]) ?? estimate(i)); return result; }, [keys, version, estimate]);
  const live = useRef({ offsets, keys }); live.current = { offsets, keys };
  const find = (offset: number) => { const { offsets } = live.current; let low = 0, high = offsets.length - 1; while (low < high) { const middle = (low + high) >> 1; if (offsets[middle + 1] <= offset) low = middle + 1; else high = middle; } return low; };
  const update = useCallback(() => {
    const area = scroller.current, element = list.current; if (!area || !element) return; const areaRect = area.getBoundingClientRect(), top = areaRect.top - element.getBoundingClientRect().top, height = Math.min(area.clientHeight, innerHeight), count = live.current.keys.length;
    const start = Math.max(0, find(Math.max(0, top)) - overscan), end = Math.min(count, find(Math.max(0, top + height)) + 1 + overscan);
    setRange(current => current.start === start && current.end === end ? current : { start, end });
  }, [scroller, list, overscan]);
  useLayoutEffect(update, [offsets, update]);
  useEffect(() => { const area = scroller.current; if (!area) return; const observer = new ResizeObserver(update); observer.observe(area); area.addEventListener('scroll', update, { passive: true }); return () => { observer.disconnect(); area.removeEventListener('scroll', update); }; }, [update, Boolean(scroller.current)]);
  const observer = useRef<ResizeObserver | null>(null);
  if (!observer.current && typeof ResizeObserver !== 'undefined') observer.current = new ResizeObserver(entries => { let changed = false; for (const entry of entries) { const key = (entry.target as HTMLElement).dataset.virtual!, height = (entry.target as HTMLElement).offsetHeight; if (height && sizes.current.get(key) !== height) { sizes.current.set(key, height); changed = true; } } if (changed && !frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; setVersion(value => value + 1); }); });
  useEffect(() => () => { observer.current?.disconnect(); observer.current = null; cancelAnimationFrame(frame.current); }, []);
  const measure = useCallback((element: HTMLElement | null) => { if (element) observer.current?.observe(element); }, []);
  const scrollTo = useCallback((index: number, header = 0, footer = 0) => {
    const area = scroller.current, element = list.current; if (!area || !element || index < 0) return; const { offsets } = live.current, base = element.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop, from = base + offsets[index], to = base + offsets[index + 1];
    if (from - header < area.scrollTop) area.scrollTop = from - header; else if (to + footer > area.scrollTop + area.clientHeight) area.scrollTop = to + footer - area.clientHeight;
  }, [scroller, list]);
  const start = Math.min(range.start, keys.length), end = Math.min(range.end, keys.length);
  return { start, end, top: offsets[start] || 0, bottom: Math.max(0, offsets[keys.length] - offsets[end]), measure, scrollTo };
}
