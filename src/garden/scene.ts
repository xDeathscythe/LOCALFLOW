import { sizeOf } from './geometry.mjs';
import { createSand, type Bed, type Camera, type Sand } from './sand';
import { paletteFor, type GardenTheme } from './rake';
import type { Thought } from './types';

type Body = Bed & { toX: number; toY: number; element?: HTMLElement; held: boolean; gone: boolean; planted: boolean; toWork: number };
export type Placed = Pick<Thought, 'id' | 'text' | 'x' | 'y' | 'kind'> & Partial<Thought>;

export const FAR = .46;
const NEAR_LIMIT = 2.4, FAR_LIMIT = .12;
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** Moves the camera, the thoughts and the sand together, and only draws while something is changing. */
export class Scene {
  readonly camera: Camera = { x: 0, y: 0, zoom: 1 };
  private goal: Camera = { x: 0, y: 0, zoom: 1 };
  private readonly bodies = new Map<string, Body>();
  private readonly sand: Sand;
  private readonly observer: ResizeObserver;
  private frame = 0; private last = 0; private clock = 0; private glide = 9;
  private level = 0; private shown = 0; private active = true; private rippling = false;
  size = { width: 1, height: 1 };
  /** Called on every drawn frame, for the controls that follow a thought. */
  onFrame: () => void = () => {};
  /** Called when everything has come to rest. */
  onRest: () => void = () => {};

  constructor(private readonly root: HTMLElement, canvas: HTMLCanvasElement, private readonly world: HTMLElement, private theme: GardenTheme) {
    this.sand = createSand(canvas, () => this.wake());
    this.observer = new ResizeObserver(() => this.measure());
    this.observer.observe(root);
    document.addEventListener('visibilitychange', this.wake);
    this.measure();
  }
  dispose(): void { cancelAnimationFrame(this.frame); this.observer.disconnect(); document.removeEventListener('visibilitychange', this.wake); this.sand.dispose(); }
  private measure(): void {
    const width = this.root.clientWidth, height = this.root.clientHeight;
    this.active = width > 0 && height > 0;
    if (!this.active) return;
    this.size = { width, height };
    // Beyond about five million pixels the extra sharpness cannot be seen but still costs power.
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5e6 / (width * height)));
    this.sand.resize(width, height, ratio); this.draw(0);
  }
  setTheme(theme: GardenTheme): void { this.theme = theme; this.wake(); }

  attach(id: string, element: HTMLElement | null): void { const body = this.bodies.get(id); if (body) { body.element = element ?? undefined; this.wake(); } }
  /** `planted` thoughts have rings; the rest only lie on the sand. */
  sync(items: Placed[], options: { working: ReadonlySet<string>; planted: ReadonlySet<string>; elements: ReadonlyMap<string, HTMLElement> }): void {
    const seen = new Set<string>();
    for (const item of items) {
      seen.add(item.id);
      const { w, h } = sizeOf(item), known = this.bodies.get(item.id), planted = options.planted.has(item.id), moss = item.kind === 'moss' ? 1 : 0;
      const next: Body = known ?? { x: item.x, y: item.y, toX: item.x, toY: item.y, w, h, grow: still.matches ? 1 : 0, moss, work: 0, voice: 0, toWork: 0, held: false, gone: false, planted };
      if (!next.held) { next.toX = item.x; next.toY = item.y; }
      Object.assign(next, { w, h, planted, gone: false, toWork: options.working.has(item.id) ? 1 : 0, element: options.elements.get(item.id) });
      if (!known) this.bodies.set(item.id, next);
      this.mossOf.set(item.id, moss);
    }
    for (const [id, body] of this.bodies) if (!seen.has(id) && id !== 'voice' && id !== 'clearing') { body.gone = true; body.element = undefined; }
    this.wake();
  }
  private readonly mossOf = new Map<string, number>();
  /** Another garden is opening: its sand is raked fresh. */
  reset(): void { this.bodies.clear(); this.mossOf.clear(); }
  position(id: string): (Bed & { toX: number; toY: number }) | undefined { return this.bodies.get(id); }
  hold(id: string, x: number, y: number): void { const body = this.bodies.get(id); if (body) { Object.assign(body, { x, y, toX: x, toY: y, held: true }); if (body.element) body.element.dataset.held = ''; this.wake(); } }
  letGo(): void { for (const body of this.bodies.values()) { body.held = false; delete body.element?.dataset.held; } }
  /** The place that is listening. Its rings follow the voice. */
  listen(spot: { x: number; y: number; w: number; h: number } | null): void {
    const body = this.bodies.get('voice');
    if (!spot) { if (body) body.gone = true; }
    else if (body && !body.gone) Object.assign(body, { ...spot, toX: spot.x, toY: spot.y, grow: .25 });
    else this.bodies.set('voice', { ...spot, toX: spot.x, toY: spot.y, grow: 0, moss: 0, work: 0, voice: 0, toWork: 0, held: false, gone: false, planted: true });
    this.level = 0; this.wake();
  }
  /** A smooth place in the middle of the raked sand, for the words an empty garden shows. */
  clear(spot: { x: number; y: number; w: number; h: number } | null): void {
    const body = this.bodies.get('clearing');
    if (spot) this.bodies.set('clearing', { ...spot, toX: spot.x, toY: spot.y, grow: body?.grow ?? 0, moss: 0, work: 0, voice: 0, toWork: 0, held: false, gone: false, planted: true });
    else if (body) body.gone = true;
    this.wake();
  }
  hear(level: number): void { this.level = level; this.wake(); }

  toWorld(x: number, y: number): { x: number; y: number } { const { camera, size } = this; return { x: camera.x + (x - size.width / 2) / camera.zoom, y: camera.y + (y - size.height / 2) / camera.zoom }; }
  toScreen(x: number, y: number): { x: number; y: number } { const { camera, size } = this; return { x: (x - camera.x) * camera.zoom + size.width / 2, y: (y - camera.y) * camera.zoom + size.height / 2 }; }
  pan(dx: number, dy: number): void { this.look({ x: this.goal.x - dx / this.camera.zoom, y: this.goal.y - dy / this.camera.zoom, zoom: this.goal.zoom }, false); }
  zoomAt(x: number, y: number, factor: number, smooth = false): void {
    const zoom = Math.max(FAR_LIMIT, Math.min(NEAR_LIMIT, this.goal.zoom * factor)), { width, height } = this.size;
    const at = { x: this.goal.x + (x - width / 2) / this.goal.zoom, y: this.goal.y + (y - height / 2) / this.goal.zoom };
    this.look({ x: at.x - (x - width / 2) / zoom, y: at.y - (y - height / 2) / zoom, zoom }, smooth);
  }
  look(camera: Camera, smooth = true): void { this.goal = camera; this.glide = 7; if (!smooth || still.matches) Object.assign(this.camera, camera); this.wake(); }
  target(): Camera { return this.goal; }
  /** Fits `bounds` between the controls, and beside or above a panel that takes part of the view. */
  fit(bounds: { x: number; y: number; w: number; h: number }, { smooth = true, largest = 1, right = 0, below = 0 } = {}): void {
    const { width, height } = this.size, side = Math.min(64, width * .07), top = 84, bottom = 116 + below;
    const zoom = Math.max(FAR_LIMIT, Math.min(largest, (width - right - side * 2) / Math.max(1, bounds.w), (height - top - bottom) / Math.max(1, bounds.h)));
    this.look({ x: bounds.x + right / 2 / zoom, y: bounds.y + (bottom - top) / 2 / zoom, zoom }, smooth);
  }
  /** Brings a place into comfortable view, and does nothing when it already is. */
  reveal(place: { x: number; y: number; w?: number; h?: number }): void {
    const { width, height } = this.size, side = Math.min(70, width * .08), top = 76, bottom = 150, { w = 0, h = 0 } = place;
    const zoom = Math.max(FAR_LIMIT, Math.min(this.goal.zoom, (width - side * 2) / Math.max(1, w), (height - top - bottom) / Math.max(1, h)));
    const x = (place.x - this.goal.x) * zoom, y = (place.y - this.goal.y) * zoom, halfW = w * zoom / 2, halfH = h * zoom / 2;
    const dx = Math.min(0, x - halfW + width / 2 - side) + Math.max(0, x + halfW - width / 2 + side), dy = Math.min(0, y - halfH + height / 2 - top) + Math.max(0, y + halfH - height / 2 + bottom);
    if (dx || dy || zoom !== this.goal.zoom) this.look({ zoom, x: this.goal.x + dx / zoom, y: this.goal.y + dy / zoom });
  }

  wake = (): void => { if (!this.frame && this.active && !document.hidden) this.frame = requestAnimationFrame(this.step); };
  private readonly step = (now: number): void => {
    this.frame = 0;
    // Ripples alone, while listening or waiting for Niwa, are smooth at 30 frames and leave the GPU to the speech model.
    if (this.rippling && this.last && now - this.last < 30) { this.wake(); return; }
    const passed = this.last ? Math.min(.05, (now - this.last) / 1000) : .016;
    if (this.draw(passed)) { this.last = now; this.wake(); } else { this.last = 0; this.onRest(); }
  };
  private draw(passed: number): boolean {
    if (!this.active) return false;
    const ease = (rate: number): number => still.matches ? 1 : 1 - Math.exp(-passed * rate);
    let moving = false, ripples = false;
    const move = (from: number, to: number, rate: number, close: number): number => { if (Math.abs(to - from) < close) return to; moving = true; return from + (to - from) * ease(rate); };
    const { camera, goal } = this;
    camera.zoom = move(camera.zoom, goal.zoom, this.glide, .0008); camera.x = move(camera.x, goal.x, this.glide, .05 / camera.zoom); camera.y = move(camera.y, goal.y, this.glide, .05 / camera.zoom);
    this.shown += (this.level - this.shown) * Math.min(1, passed * (this.level > this.shown ? 22 : 7));
    const beds: Bed[] = [];
    for (const [id, body] of this.bodies) {
      body.x = move(body.x, body.toX, 5.2, .1); body.y = move(body.y, body.toY, 5.2, .1);
      body.grow = move(body.grow, body.gone || !body.planted ? 0 : 1, body.gone ? 7 : 4.2, .004);
      body.work = move(body.work, body.toWork, 4, .01); body.moss = move(body.moss, this.mossOf.get(id) ?? 0, 2.6, .01);
      if (body.work > .01) ripples = true;
      if (id === 'voice') { body.voice = body.gone ? move(body.voice, 0, 9, .01) : .16 + this.shown * .84; if (!body.gone) ripples = true; }
      else if (!body.gone && body.planted) body.voice = still.matches ? 0 : Math.max(0, 1 - body.grow) * .28;
      if (body.gone && body.grow < .02) { this.bodies.delete(id); this.mossOf.delete(id); continue; }
      if (body.element) body.element.style.transform = `translate(${body.x.toFixed(2)}px, ${body.y.toFixed(2)}px) translate(-50%, -50%)`;
      if (body.grow > .01) beds.push(body);
    }
    if (moving || ripples) this.clock += passed;
    this.world.style.transform = `translate(${(this.size.width / 2 - camera.x * camera.zoom).toFixed(2)}px, ${(this.size.height / 2 - camera.y * camera.zoom).toFixed(2)}px) scale(${camera.zoom.toFixed(4)})`;
    this.sand.draw(beds, camera, paletteFor(this.theme), still.matches ? 0 : this.clock);
    this.onFrame();
    this.rippling = ripples && !moving;
    return moving || ripples;
  }
}
