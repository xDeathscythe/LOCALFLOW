import { useEffect, useRef, type RefObject } from 'react';
import { sizeOf } from './geometry.mjs';
import type { Scene } from './scene';
import type { Thought } from './types';

type Point = { x: number; y: number };
export type Gestures = {
  thoughts(): Thought[];
  picked(): string[];
  pick(ids: string[]): void;
  /** A touch or click that did not become a drag. */
  tap(id: string | null, add: boolean): void;
  moved(moves: { id: string; x: number; y: number }[]): void;
  /** One thought was let go on top of another. */
  combine(from: string, onto: string): void;
  hover(target: string | null): void;
  drag(active: boolean): void;
  select(box: { left: number; top: number; width: number; height: number } | null): void;
};

const DWELL = 160;

export function useGestures(ground: RefObject<HTMLElement | null>, scene: () => Scene | null, gestures: Gestures): void {
  const use = useRef(gestures); use.current = gestures;
  useEffect(() => {
    const element = ground.current!, pointers = new Map<number, Point>();
    let mode: 'none' | 'press' | 'pan' | 'drag' | 'pinch' | 'select' = 'none', start: Point = { x: 0, y: 0 }, id: string | null = null, add = false, coarse = false;
    let origin: { id: string; x: number; y: number }[] = [], grab: Point = { x: 0, y: 0 }, target: string | null = null, over: { id: string; since: number } | null = null, timer = 0, spread = 0;
    let trail: { x: number; y: number; at: number }[] = [];
    const local = (event: PointerEvent | WheelEvent): Point => { const box = element.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
    const hover = (next: string | null): void => { if (next !== target) { target = next; use.current.hover(next); } };
    const under = (point: Point): string | null => {
      const at = scene()!.toWorld(point.x, point.y);
      return use.current.thoughts().find(thought => { if (origin.some(entry => entry.id === thought.id)) return false; const { w, h } = sizeOf(thought); return Math.abs(thought.x - at.x) < w / 2 && Math.abs(thought.y - at.y) < h / 2; })?.id ?? null;
    };
    const end = (): void => { clearTimeout(timer); over = null; if (mode === 'drag') { scene()?.letGo(); use.current.drag(false); } if (mode === 'select') use.current.select(null); hover(null); mode = 'none'; origin = []; };
    const down = (event: PointerEvent): void => {
      const view = scene(); if (!view || event.button > 1) return;
      const point = local(event); pointers.set(event.pointerId, point); element.setPointerCapture(event.pointerId); coarse = event.pointerType !== 'mouse';
      if (pointers.size === 2) {
        if (mode === 'drag') for (const entry of origin) view.hold(entry.id, entry.x, entry.y);
        end(); mode = 'pinch'; const [a, b] = [...pointers.values()]; spread = Math.hypot(a.x - b.x, a.y - b.y); start = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; return;
      }
      const stone = (event.target as Element).closest<HTMLElement>('.stone');
      id = event.button === 1 ? null : stone?.dataset.id ?? null; add = event.shiftKey || event.ctrlKey || event.metaKey; start = point; mode = 'press'; trail = [];
      if (stone) stone.focus({ preventScroll: true });
      if (id && coarse) timer = window.setTimeout(() => { if (mode === 'press') { use.current.tap(id, true); mode = 'none'; } }, 480);
    };
    const move = (event: PointerEvent): void => {
      const view = scene(); if (!view || !pointers.has(event.pointerId)) return;
      const point = local(event), before = pointers.get(event.pointerId)!; pointers.set(event.pointerId, point);
      if (mode === 'pinch') {
        const [a, b] = [...pointers.values()]; if (!b) return;
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance = Math.hypot(a.x - b.x, a.y - b.y);
        view.pan(middle.x - start.x, middle.y - start.y); view.zoomAt(middle.x, middle.y, distance / Math.max(1, spread)); start = middle; spread = distance; return;
      }
      if (mode === 'press' && Math.hypot(point.x - start.x, point.y - start.y) > (coarse ? 9 : 4)) {
        clearTimeout(timer);
        const thought = id && use.current.thoughts().find(entry => entry.id === id);
        if (thought) {
          mode = 'drag'; const picked = use.current.picked(), ids = picked.includes(thought.id) ? picked : [thought.id];
          if (!picked.includes(thought.id)) use.current.pick([]);
          origin = use.current.thoughts().filter(entry => ids.includes(entry.id)).map(entry => ({ id: entry.id, x: entry.x, y: entry.y })); grab = view.toWorld(start.x, start.y); use.current.drag(true);
        } else mode = add && !coarse ? 'select' : 'pan';
      }
      if (mode === 'pan') { view.pan(point.x - before.x, point.y - before.y); trail = [...trail.filter(entry => event.timeStamp - entry.at < 90), { ...point, at: event.timeStamp }]; }
      if (mode === 'select') {
        const box = { left: Math.min(start.x, point.x), top: Math.min(start.y, point.y), width: Math.abs(point.x - start.x), height: Math.abs(point.y - start.y) }, from = view.toWorld(box.left, box.top), to = view.toWorld(box.left + box.width, box.top + box.height);
        use.current.select(box); use.current.pick(use.current.thoughts().filter(entry => entry.x > from.x && entry.x < to.x && entry.y > from.y && entry.y < to.y).map(entry => entry.id));
      }
      if (mode === 'drag') {
        const at = view.toWorld(point.x, point.y);
        for (const entry of origin) view.hold(entry.id, entry.x + at.x - grab.x, entry.y + at.y - grab.y);
        const found = origin.length === 1 ? under(point) : null;
        // Passing over a thought must not look like combining with it.
        if (found !== over?.id) { clearTimeout(timer); hover(null); over = found ? { id: found, since: event.timeStamp } : null; if (found) timer = window.setTimeout(() => hover(found), DWELL); }
      }
    };
    const up = (event: PointerEvent): void => {
      const view = scene(); if (!pointers.delete(event.pointerId) || !view) return;
      if (mode === 'pinch') { mode = pointers.size ? 'pan' : 'none'; trail = []; return; }
      if (mode === 'press') use.current.tap(id, add);
      if (mode === 'drag') {
        const at = view.toWorld(local(event).x, local(event).y), [first] = origin, onto = target;
        if (onto) use.current.combine(first.id, onto);
        else use.current.moved(origin.map(entry => ({ id: entry.id, x: Math.round(entry.x + at.x - grab.x), y: Math.round(entry.y + at.y - grab.y) })));
      }
      if (mode === 'pan' && trail.length > 1) {
        const [first, last] = [trail[0], trail.at(-1)!], time = Math.max(16, last.at - first.at), goal = view.target();
        if (event.timeStamp - last.at < 60) view.look({ ...goal, x: goal.x - (last.x - first.x) / time * 170 / goal.zoom, y: goal.y - (last.y - first.y) / time * 170 / goal.zoom });
      }
      end();
    };
    const cancel = (event: PointerEvent): void => {
      if (!pointers.delete(event.pointerId)) return;
      if (mode === 'drag') for (const entry of origin) scene()?.hold(entry.id, entry.x, entry.y);
      end();
    };
    const wheel = (event: WheelEvent): void => {
      const view = scene(); if (!view) return;
      event.preventDefault(); const point = local(event), unit = event.deltaMode === 1 ? 18 : 1;
      // A mouse wheel turns in whole notches and zooms; two fingers on a trackpad move the garden, and pinching zooms it.
      const notch = !event.deltaX && Math.abs(event.deltaY * unit) >= 90 && Number.isInteger(event.deltaY);
      if (event.ctrlKey || event.metaKey) view.zoomAt(point.x, point.y, Math.exp(-event.deltaY * unit * (notch ? .0018 : .01)), notch);
      else if (notch && !event.shiftKey) view.zoomAt(point.x, point.y, Math.exp(-event.deltaY * unit * .0018), true);
      else view.pan(-(event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX) * unit, event.shiftKey && !event.deltaX ? 0 : -event.deltaY * unit);
    };
    const events: [string, EventListener][] = [['pointerdown', down as EventListener], ['pointermove', move as EventListener], ['pointerup', up as EventListener], ['pointercancel', cancel as EventListener]];
    for (const [name, listener] of events) element.addEventListener(name, listener);
    element.addEventListener('wheel', wheel, { passive: false });
    return () => { clearTimeout(timer); for (const [name, listener] of events) element.removeEventListener(name, listener); element.removeEventListener('wheel', wheel); };
  }, [ground, scene]);
}
