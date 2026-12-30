import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from 'react';
import './garden.css';
import { REACH, boundsOf, groupsOf, placeNear, sizeOf } from './geometry.mjs';
import { Back, Fit, Gather, Stormy, Page, Redo, Replay, Shelf, StepBack, Undo } from './icons';
import { Lineage } from './Lineage';
import { Composer, ReadingPanel, ShelfPanel, Verbs, WriteBox } from './panels';
import { isDay, type GardenTheme } from './rake';
import type { Camera } from './sand';
import { FAR, Scene } from './scene';
import { Stone } from './Stone';
import { GardenStore } from './store';
import type { Echo, GardenHost, GardenOp, Thought, Verb } from './types';
import { useGestures } from './useGestures';
import { usePouring } from './usePouring';

// Offered thoughts wait this long while you are in the garden, then the wind takes them.
const MOSS_LIFE = 15 * 60_000, MOSS_WANES = 12 * 60_000;
const READABLE = .6, VIEWS = 'localflow.garden.views', LEARNED = 'localflow.garden.learned';
type Views = Record<string, [x: number, y: number, zoom: number]>;
const views = (): Views => { try { const saved: unknown = JSON.parse(localStorage.getItem(VIEWS) || '{}'); return saved && typeof saved === 'object' ? saved as Views : {}; } catch { return {}; } };
const learnedBefore = (): number => { try { return Number(localStorage.getItem(LEARNED)) || 0; } catch { return 0; } };
const touch = matchMedia('(pointer: coarse)').matches;
const command = navigator.platform.startsWith('Mac') || /iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl+';
const isField = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
const webAddress = (text: string): string | undefined => { try { const url = new URL(text.trim()); return ['http:', 'https:'].includes(url.protocol) && !/\s/.test(text.trim()) ? url.href : undefined; } catch { return undefined; } };

export type GardenViewProps = {
  host: GardenHost; theme: GardenTheme;
  /** Opens this garden instead of the last one. */
  id?: string;
  /** For a phone: controls along the bottom edge, panels as sheets. */
  compact?: boolean;
  /** The phone has its own list of gardens to go back to. */
  back?(): void;
  actions?: ReactNode;
  /** On the desktop the top line also moves the window. */
  titleBar?: { onPointerDown(event: PointerEvent<HTMLElement>): void; onDoubleClick(): void };
};

export function GardenView({ host, theme, id, compact = false, back, actions, titleBar }: GardenViewProps) {
  const store = useMemo(() => new GardenStore(host), [host]);
  const { garden, gardens, loading, working, notice, canUndo, canRedo } = useSyncExternalStore(store.subscribe, store.snapshot);
  useEffect(() => store.start(id), [store, id]);
  const root = useRef<HTMLDivElement>(null), ground = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), world = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);
  const scene = useRef<Scene | null>(null), elements = useRef(new Map<string, HTMLElement>()), titles = useRef(new Map<number, HTMLElement>());
  const [picked, setPicked] = useState<string[]>([]), [editing, setEditing] = useState(''), [draft, setDraft] = useState<Thought | null>(null), [target, setTarget] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false), [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null), [far, setFar] = useState(false);
  const [panel, setPanel] = useState<'' | 'shelf' | 'write'>(''), [reading, setReading] = useState(false), [found, setFound] = useState<{ near: string; echoes: Echo[] } | null>(null), [grown, setGrown] = useState<number | null>(null), [learned, setLearned] = useState(learnedBefore), [waning, setWaning] = useState<string[]>([]);
  const latest = useRef<string>('');
  const learn = useCallback((step: number): void => setLearned(now => { if (step <= now) return now; try { localStorage.setItem(LEARNED, String(step)); } catch { /* The hint shows again next time. */ } return step; }), []);
  const thoughts = useMemo(() => garden?.thoughts ?? [], [garden]);
  // Notes that touch on the picked thought lie beside it, and make room when something is planted there.
  const echoes = useMemo(() => {
    const near = thoughts.find(thought => thought.id === found?.near); if (!near || !found) return [];
    const kept = new Set(thoughts.map(thought => thought.source?.noteId)), { w, h } = sizeOf(near);
    return found.echoes.filter(echo => !kept.has(echo.noteId)).reduce<Thought[]>((list, echo, index) => {
      const leaf: Thought = { id: `echo-${echo.noteId}`, text: Array.from(echo.quote).slice(0, 170).join(''), x: 0, y: 0, kind: 'leaf', by: 'me', createdAt: 0, parents: [near.id], source: { noteId: echo.noteId, label: echo.label } }, size = sizeOf(leaf);
      return [...list, { ...leaf, ...placeNear([...thoughts, ...list], compact ? { x: near.x, y: near.y + h / 2 + 30 + size.h / 2 } : { x: near.x + w / 2 + 40 + size.w / 2, y: near.y - 40 + index * 90 }, size) }];
    }, []);
  }, [found, thoughts, compact]);
  const chosen = useMemo(() => thoughts.filter(thought => picked.includes(thought.id)), [thoughts, picked]);
  const view = useCallback((): Scene | null => scene.current, []);
  const current = useRef({ thoughts, picked, echoes, draft }); current.current = { thoughts, picked, echoes, draft };

  const from = useCallback(() => {
    const { thoughts: all, picked: ids } = current.current, near = ids.length === 1 ? ids[0] : '', stage = scene.current!;
    const last = all.find(thought => thought.id === (near || latest.current)), at = last && stage.toScreen(last.x, last.y);
    // A new thought belongs beside the last one only while that one is on screen.
    if (!last || !at || at.x < 0 || at.y < 0 || at.x > stage.size.width || at.y > stage.size.height) { const middle = stage.toWorld(stage.size.width / 2, stage.size.height * .45); return { anchor: { x: Math.round(middle.x), y: Math.round(middle.y) }, parents: [] }; }
    if (near) return { anchor: { x: last.x, y: last.y }, parents: [near] };
    // Leaning toward the middle of its group keeps a stream of thoughts round instead of running off in a line.
    const group = groupsOf(all).find(ids => ids.includes(last.id)) ?? [last.id], round = boundsOf(all.filter(thought => group.includes(thought.id)));
    return { anchor: { x: Math.round((last.x + round.x) / 2), y: Math.round((last.y + round.y) / 2) }, parents: [] };
  }, []);
  const { listening, settling, spot, start, stop } = usePouring({ host, store, scene: view, from, onPlant: useCallback((key: string) => { latest.current = key; }, []) });

  const plant = useCallback((text: string, extra: Partial<Thought> = {}): void => {
    const { anchor, parents } = from(), address = extra.link ? undefined : webAddress(text);
    const thought: Thought = { id: crypto.randomUUID(), text: Array.from(text).slice(0, 4000).join(''), x: 0, y: 0, kind: 'thought', by: 'me', createdAt: Date.now(), ...(parents.length ? { parents } : {}), ...(address ? { link: address } : {}), ...extra };
    const place = placeNear(store.state.garden?.thoughts ?? [], anchor, sizeOf(thought));
    store.edit([{ type: 'put', thought: { ...thought, ...place } }]);
    latest.current = thought.id; scene.current?.reveal({ ...place, ...sizeOf(thought) });
  }, [from, store]);
  const grow = useCallback(async (ids: string[], verb: Verb, text?: string): Promise<void> => {
    learn(3);
    const added = await store.grow(ids, verb, text);
    const fresh = store.state.garden?.thoughts.filter(thought => added?.includes(thought.id) || (added?.length && ids.includes(thought.id)));
    if (fresh?.length) scene.current?.reveal(boundsOf(fresh));
  }, [learn, store]);
  const remove = useCallback((ids: string[]): void => { store.edit([{ type: 'remove', ids }]); setPicked([]); }, [store]);
  const fit = useCallback((smooth = true): void => { const all = store.state.garden?.thoughts ?? []; if (all.length) scene.current?.fit(boundsOf(all), { smooth }); else scene.current?.look({ x: 0, y: 0, zoom: 1 }, smooth); }, [store]);
  const before = useRef<Camera | null>(null);
  const comeCloser = useCallback((ids?: string[]): void => { setReading(false); const near = ids && (store.state.garden?.thoughts ?? []).filter(thought => ids.includes(thought.id)); if (near?.length) scene.current?.fit(boundsOf(near)); else if (!ids && before.current) scene.current?.look(before.current); before.current = null; }, [store]);
  const stepBack = (): void => {
    if (reading) { comeCloser(); return; }
    setPicked([]); setPanel(''); setReading(true);
    const closeUp = scene.current!.target(); before.current = closeUp.zoom < FAR ? null : closeUp;
    // Room for the rings, and for the panel that tells what Stormy read.
    const bounds = boundsOf(thoughts), stage = scene.current!, margin = { ...bounds, w: bounds.w + REACH * 2, h: bounds.h + REACH * 2 };
    stage.fit(margin, compact ? { largest: FAR * .95, below: stage.size.height * .3 } : { largest: FAR * .95, right: Math.min(350, stage.size.width * .36) });
    if (!garden?.reading && thoughts.length > 1) void store.read();
  };

  // The stage: camera, sand and every frame's positions live outside React.
  useEffect(() => {
    const stage = new Scene(root.current!, canvas.current!, world.current!, theme);
    scene.current = stage;
    return () => { stage.dispose(); scene.current = null; };
    // The theme only sets the first palette here; later changes go through setTheme.
  }, []);
  useEffect(() => scene.current?.setTheme(theme), [theme]);
  const shownId = garden?.id ?? '';
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!garden || opened.current === shownId) return;
    // A garden gets its id with the first thought; that is still the same garden on screen.
    const continues = opened.current === '' && thoughts.length > 0 && thoughts.length < 3 && !loading; opened.current = shownId;
    if (continues) return;
    setPicked([]); setReading(false); setGrown(null); latest.current = ''; scene.current?.reset(); fit(false);
    // You come back to where you were; a large garden you have not seen here opens at a size that can be read.
    const stage = scene.current, seen = views()[shownId];
    if (stage && seen) stage.look({ x: seen[0], y: seen[1], zoom: seen[2] }, false);
    else if (stage && thoughts.length && stage.target().zoom < READABLE) { const main = groupsOf(thoughts)[0], around = boundsOf(thoughts.filter(thought => main.includes(thought.id))); stage.look({ x: around.x, y: around.y, zoom: READABLE }, false); }
  }, [garden, shownId, fit, loading, thoughts.length]);

  const groups = useMemo(() => groupsOf(thoughts), [thoughts]);
  const readingGroups = useMemo(() => (reading || far) && garden?.reading ? garden.reading.groups.map(group => ({ ...group, members: thoughts.filter(thought => group.ids.includes(thought.id)) })).filter(group => group.members.length) : [], [reading, far, garden, thoughts]);
  const shown = useMemo(() => {
    const own = grown === null ? thoughts : [...thoughts].sort((a, b) => a.createdAt - b.createdAt).slice(0, grown);
    return [...own, ...settling, ...echoes.filter(echo => !own.some(thought => thought.id === echo.id)), ...(draft ? [draft] : [])];
  }, [thoughts, grown, settling, echoes, draft]);
  const busy = useMemo(() => new Set(working.flatMap(({ ids }) => ids.length ? ids : thoughts.map(thought => thought.id))), [working, thoughts]);
  const planted = useMemo(() => { const loose = new Set(echoes.map(echo => echo.id)); return new Set(shown.filter(thought => !loose.has(thought.id)).map(thought => thought.id)); }, [shown, echoes]);
  useEffect(() => { scene.current?.sync(shown, { working: busy, planted, elements: elements.current }); }, [shown, busy, planted]);
  const attach = useCallback((key: string, element: HTMLElement | null): void => { if (element) elements.current.set(key, element); else elements.current.delete(key); scene.current?.attach(key, element); }, []);

  const resting = useRef(''); resting.current = reading || grown !== null || !thoughts.length ? '' : shownId;
  useEffect(() => {
    const stage = scene.current; if (!stage) return;
    stage.onRest = () => {
      const key = resting.current; if (!key) return;
      const { x, y, zoom } = stage.target(), others = Object.entries(views()).filter(([other]) => other !== key).slice(-40);
      try { localStorage.setItem(VIEWS, JSON.stringify(Object.fromEntries([...others, [key, [Math.round(x), Math.round(y), Number(zoom.toFixed(3))]]]))); } catch { /* The garden opens in the middle next time. */ }
    };
  }, []);
  // Controls that follow the garden are placed on every drawn frame.
  useEffect(() => {
    const stage = scene.current; if (!stage) return;
    stage.onFrame = () => {
      const away = stage.camera.zoom < FAR; setFar(now => now === away ? now : away);
      readingGroups.forEach((group, index) => {
        const title = titles.current.get(index); if (!title) return;
        const bounds = boundsOf(group.members), at = stage.toScreen(bounds.x, bounds.y); title.style.maxWidth = `${Math.max(150, bounds.w * stage.camera.zoom + 44)}px`; title.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%)`;
      });
    };
    stage.wake();
  }, [readingGroups]);

  const only = chosen.length === 1 && chosen[0].kind !== 'leaf' && !dragging && !far ? chosen[0] : undefined;
  const asked = only?.text ? only.id : '';
  useEffect(() => {
    setFound(null);
    if (!asked) return;
    let wanted = true;
    const timer = setTimeout(() => void store.echoes(asked).then(list => { if (wanted) setFound({ near: asked, echoes: list.filter((echo, at) => list.findIndex(other => other.noteId === echo.noteId) === at).slice(0, compact ? 1 : 2) }); }), 450);
    return () => { wanted = false; clearTimeout(timer); };
  }, [asked, store, compact]);

  // Moss ages only while somebody is here to see it.
  const moss = useMemo(() => thoughts.filter(thought => thought.kind === 'moss').map(thought => thought.id).join(' '), [thoughts]);
  const ages = useRef(new Map<string, number>());
  useEffect(() => {
    if (!moss) { setWaning([]); return; }
    const timer = setInterval(() => {
      if (document.hidden || !root.current?.offsetParent) return;
      const ids = moss.split(' '); for (const key of ids) ages.current.set(key, (ages.current.get(key) ?? 0) + 10_000);
      const gone = ids.filter(key => ages.current.get(key)! >= MOSS_LIFE && !current.current.picked.includes(key));
      if (gone.length) store.edit([{ type: 'remove', ids: gone }]);
      setWaning(ids.filter(key => ages.current.get(key)! >= MOSS_WANES));
    }, 10_000);
    return () => clearInterval(timer);
  }, [moss, store]);

  // How the garden grew, in about eight seconds.
  useEffect(() => {
    if (grown === null) return;
    if (grown >= thoughts.length) { const timer = setTimeout(() => setGrown(null), 900); return () => clearTimeout(timer); }
    const timer = setTimeout(() => setGrown(grown + 1), Math.max(60, Math.min(700, 8000 / thoughts.length))); return () => clearTimeout(timer);
  }, [grown, thoughts.length]);
  useEffect(() => { if (thoughts.length) learn(1); if (groups[0]?.length > 1) learn(2); }, [thoughts.length, groups, learn]);
  useEffect(() => { if (!notice || notice.bad) return; const timer = setTimeout(store.quiet, 7000); return () => clearTimeout(timer); }, [notice, store]);

  const keep = (thought: Thought): void => {
    const echo = echoes.some(entry => entry.id === thought.id);
    store.edit([{ type: 'put', thought: echo ? { ...thought, id: crypto.randomUUID(), createdAt: Date.now() } : { ...thought, kind: 'thought' } }]);
  };
  const tap = (key: string | null, add: boolean): void => {
    if (editing) (document.activeElement as HTMLElement | null)?.blur();
    const thought = shown.find(entry => entry.id === key);
    if (!thought || settling.includes(thought)) { if (!add) setPicked([]); return; }
    if (echoes.includes(thought)) { keep(thought); return; }
    if (thought.kind === 'moss') { keep(thought); latest.current = thought.id; }
    setPicked(add ? picked.includes(thought.id) ? picked.filter(entry => entry !== thought.id) : [...picked, thought.id] : [thought.id]);
  };
  useGestures(ground, view, {
    thoughts: () => current.current.thoughts, picked: () => current.current.picked, pick: setPicked, tap, hover: setTarget, drag: setDragging, select: setBox,
    moved: moves => {
      const all = current.current.thoughts, [first] = moves, thought = all.find(entry => entry.id === first.id);
      // A stone put down half on another one rolls off to the nearest free place.
      const settled = moves.length === 1 && thought ? [{ id: first.id, ...placeNear(all.filter(entry => entry.id !== first.id), first, sizeOf(thought)) }] : moves;
      store.edit([{ type: 'move', moves: settled }]); latest.current = first.id;
    },
    combine: (moving, onto) => {
      const all = current.current.thoughts, thought = all.find(entry => entry.id === moving)!, under = all.find(entry => entry.id === onto)!;
      const place = placeNear(all.filter(entry => entry.id !== moving), under, sizeOf(thought));
      store.edit([{ type: 'move', moves: [{ id: moving, ...place }] }]); void grow([onto, moving], 'combine');
    },
  });
  const finishEdit = (key: string, text: string | null): void => {
    setEditing(''); const words = text?.trim();
    if (draft?.id === key) { setDraft(null); if (words) { const thought = { ...draft, text: words }; store.edit([{ type: 'put', thought: { ...thought, ...placeNear(thoughts, draft, sizeOf(thought)) } }]); latest.current = key; } return; }
    const thought = thoughts.find(entry => entry.id === key);
    if (thought && words && words !== thought.text) store.edit([{ type: 'put', thought: { ...thought, text: words } }]);
  };
  const writeAt = (x: number, y: number): void => {
    const at = scene.current!.toWorld(x, y), thought: Thought = { id: crypto.randomUUID(), text: '', x: Math.round(at.x), y: Math.round(at.y), kind: 'thought', by: 'me', createdAt: Date.now() };
    setPicked([]); setDraft(thought); setEditing(thought.id);
  };
  const addFiles = async (files: File[]): Promise<void> => {
    const images = files.filter(file => file.type.startsWith('image/'));
    if (!images.length || !host.uploadImages) return;
    try { for (const image of await host.uploadImages(images)) plant('', { image: image.url }); } catch (error) { store.say(error instanceof Error ? error.message : String(error), { bad: true }); }
  };
  const pour = (text: string): void => { for (const part of text.split(/\n\s*\n/).map(entry => entry.trim()).filter(Boolean).slice(0, 40)) plant(part); };

  const strong = (): void => { const all = chosen.every(thought => thought.strong); store.edit(chosen.map((thought): GardenOp => ({ type: 'put', thought: { ...thought, strong: !all } }))); };
  const write = async (text: string): Promise<void> => {
    const ids = chosen.map(thought => thought.id); setPanel('');
    const page = await store.write(ids, text);
    if (page) store.say(page.plain ? `“${page.label}” is in Notes, with your thoughts as they are. Stormy is not connected.` : `“${page.label}” is in Notes.`, { action: { label: 'Open', run: () => host.openNote(page.noteId) } });
  };
  const toward = (key: string): void => {
    const here = thoughts.find(thought => elements.current.get(thought.id) === document.activeElement) ?? chosen[0] ?? thoughts[0]; if (!here) return;
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key]!;
    const next = thoughts.map(thought => { const x = thought.x - here.x, y = thought.y - here.y, along = x * dx + y * dy, aside = Math.abs(x * dy) + Math.abs(y * dx); return { thought, along, cost: along + aside * 2.2 }; }).filter(entry => entry.along > 4).sort((a, b) => a.cost - b.cost)[0]?.thought ?? here;
    setPicked([next.id]); elements.current.get(next.id)?.focus({ preventScroll: true }); scene.current?.reveal({ x: next.x, y: next.y, ...sizeOf(next) });
  };
  const keys = useRef<(event: KeyboardEvent) => void>(() => {}), pointed = useRef(true);
  keys.current = event => {
    if (event.key === 'Tab') pointed.current = false;
    // A click leaves the focus on the control. Until Tab is used the keyboard still belongs to the garden, so Space talks and does not press it again.
    const at = event.target as Element, free = event.target === document.body || (pointed.current && !at.closest('[role="dialog"], [popover]')), inside = root.current?.contains(at);
    if (!root.current?.offsetParent || !(inside || free) || event.defaultPrevented) return;
    const mod = event.ctrlKey || event.metaKey, field = isField(event.target);
    if (event.key === 'Escape') { if (panel) setPanel(''); else if (reading) comeCloser(); else if (listening !== 'off') stop(); else if (field) (event.target as HTMLElement).blur(); else setPicked([]); return; }
    if (field) return;
    const button = !free && at.closest('button, a');
    if (event.code === 'Space' && !mod) { if (button) return; event.preventDefault(); if (!event.repeat) { setReading(false); void start('held'); } return; }
    if (mod && event.code === 'KeyZ') { event.preventDefault(); if (event.shiftKey) store.redo(); else store.undo(); return; }
    if (mod && event.code === 'KeyY') { event.preventDefault(); store.redo(); return; }
    if (mod && event.code === 'KeyA') { event.preventDefault(); setPicked(thoughts.map(thought => thought.id)); return; }
    if (mod && event.code === 'Digit0') { event.preventDefault(); fit(); return; }
    if ((event.key === 'Delete' || event.key === 'Backspace') && chosen.length) { event.preventDefault(); remove(chosen.map(thought => thought.id)); return; }
    if (event.key.startsWith('Arrow') && !mod && !event.altKey) { event.preventDefault(); toward(event.key); return; }
    if (event.key === 'Enter' && !button && !mod) {
      const focused = shown.find(thought => elements.current.get(thought.id) === event.target); if (!focused) return;
      event.preventDefault(); if (focused.kind === 'moss' || echoes.includes(focused) || !picked.includes(focused.id)) tap(focused.id, false); else if (focused.kind === 'thought') setEditing(focused.id); return;
    }
    // Just start typing: the first letter already goes into the new thought.
    if (event.key.length === 1 && !mod && !event.altKey && !button) input.current?.focus();
  };
  useEffect(() => {
    const down = (event: KeyboardEvent): void => keys.current(event), up = (event: KeyboardEvent): void => { if (event.code === 'Space' && !isField(event.target)) stop(); };
    const point = (): void => { pointed.current = true; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('pointerdown', point, true);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('pointerdown', point, true); };
  }, [stop]);
  // Only a held key ends with the window losing focus; hands-free listening continues.
  useEffect(() => { if (listening !== 'held') return; window.addEventListener('blur', stop); return () => window.removeEventListener('blur', stop); }, [listening, stop]);

  const reader = garden?.reading, stale = Boolean(reader && garden && reader.revision < garden.revision), question = chosen.length === 1 && chosen[0].verb === 'question' ? chosen[0].text : undefined;
  const hint = grown !== null || loading || panel || listening !== 'off' ? '' : !thoughts.length && !settling.length && !draft ? 'empty' : learned < 2 && thoughts.length ? 'Drag ideas to arrange them. Select one to explore it with Stormy.' : learned < 3 && thoughts.length > 1 && !picked.length && !far ? 'Select two ideas with Shift and click Combine.' : '';
  // The first words of an empty garden stand where its first stone will.
  const welcome = useRef<HTMLDivElement>(null), empty = hint === 'empty';
  useEffect(() => {
    const stage = scene.current, element = welcome.current; if (!stage || !empty || !element) return;
    const place = (): void => { const at = stage.toWorld(element.offsetLeft, element.offsetTop); stage.clear({ x: at.x, y: at.y, w: element.offsetWidth, h: element.offsetHeight }); };
    const observer = new ResizeObserver(place); observer.observe(element); observer.observe(root.current!); place();
    return () => { observer.disconnect(); stage.clear(null); };
  }, [empty, shownId]);
  const describe = (thought: Thought): string => {
    const near = (groups.find(group => group.includes(thought.id))?.length ?? 1) - 1;
    return [settling.includes(thought) ? 'Writing down what you said' : thought.text || 'Image', thought.kind === 'moss' && 'offered by Stormy, press Enter to keep it', thought.source && `from ${thought.source.label}`, thought.strong && 'strong', near && `next to ${near} ${near === 1 ? 'other' : 'others'}`].filter(Boolean).join(', ');
  };
  const first = chosen[0]?.id ?? thoughts[0]?.id;

  return <div ref={root} className="garden" tabIndex={-1} data-day={isDay(theme) || undefined} data-theme={theme} data-far={far || undefined} data-reading={reading || undefined} data-named={readingGroups.length > 0 || undefined} data-compact={compact || undefined} data-dragging={dragging || undefined}
    onPaste={event => { if (isField(event.target)) return; const files = [...event.clipboardData.files], text = event.clipboardData.getData('text/plain'); if (!files.length && !text.trim()) return; event.preventDefault(); if (files.length) void addFiles(files); else pour(text); }}
    onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); const files = [...event.dataTransfer.files], text = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain'); if (files.length) void addFiles(files); else if (text.trim()) pour(text); }}>
    <div ref={ground} className="gardenGround" onDoubleClick={event => { const key = (event.target as Element).closest<HTMLElement>('.stone')?.dataset.id, edge = ground.current!.getBoundingClientRect(); if (key) { if (thoughts.some(thought => thought.id === key && thought.kind === 'thought')) setEditing(key); } else if (!far) writeAt(event.clientX - edge.left, event.clientY - edge.top); }}>
      <canvas ref={canvas} className="gardenSand" aria-hidden="true" />
      <div ref={world} className="gardenWorld" role="listbox" aria-multiselectable="true" aria-label={garden?.title || 'Garden'}>
        {!dragging && !far && <Lineage thoughts={shown} ids={picked} />}
        {shown.map(thought => <Stone key={thought.id} thought={thought} picked={picked.includes(thought.id)} focusable={thought.id === first} editing={editing === thought.id} settling={settling.includes(thought)} target={target === thought.id} waning={waning.includes(thought.id)} echo={echoes.includes(thought)}
          label={describe(thought)} attach={attach} finishEdit={finishEdit} assetUrl={host.assetUrl} openNote={host.openNote} />)}
        {spot && <div className="listeningStone" style={{ transform: `translate(${spot.x}px, ${spot.y}px) translate(-50%, -50%)` }} aria-hidden="true"><i /><i /><i /><i /><i /></div>}
      </div>
      {box && <div className="gardenSelect" style={box} />}
    </div>
    {readingGroups.map((group, index) => <button key={`${group.name}:${index}`} ref={element => { if (element) titles.current.set(index, element); else titles.current.delete(index); }} type="button" className="groupName" onClick={() => comeCloser(group.members.map(thought => thought.id))}><strong dir="auto">{group.name}</strong><span dir="auto">{group.line}</span></button>)}

    <header className="gardenBar" data-window={titleBar ? true : undefined} onPointerDown={titleBar?.onPointerDown} onDoubleClick={event => { if (event.target === event.currentTarget) titleBar?.onDoubleClick(); }}>
      <div>{back ? <button type="button" className="iconOnly" aria-label="Back" onClick={back}><Back size={19} /></button>
        : <button type="button" className="iconOnly" aria-label="Gardens" title="Gardens" aria-expanded={panel === 'shelf'} onClick={() => setPanel(panel === 'shelf' ? '' : 'shelf')}><Shelf size={17} /></button>}
        <input key={`${garden?.id}:${garden?.title}`} className="gardenTitle" dir="auto" aria-label="Garden name" placeholder="New garden" maxLength={200} defaultValue={garden?.title} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
          onBlur={event => { const title = event.target.value.trim(); if (garden && title && title !== garden.title) store.edit([{ type: 'title', title }]); else event.target.value = garden?.title ?? ''; }} /></div>
      <div>
        <button type="button" className="iconOnly" aria-label="Undo" title={`Undo (${command}Z)`} disabled={!canUndo} onClick={store.undo}><Undo /></button>
        <button type="button" className="iconOnly" aria-label="Redo" title={`Redo (${command}Shift+Z)`} disabled={!canRedo} onClick={store.redo}><Redo /></button>
        <span className="gardenRule" />
        <button type="button" disabled={thoughts.length < 3 || store.isWorking('gather')} aria-label="Group ideas" title="Stormy groups related ideas. Add at least three ideas first." onClick={() => void store.gather().then(done => { if (done) fit(); })}><Gather />Group ideas</button>
        <button type="button" disabled={!thoughts.length} aria-pressed={reading} aria-label={reading ? 'Come closer' : 'Step back'} title="See the whole garden" onClick={stepBack}><StepBack />{reading ? 'Come closer' : 'Step back'}</button>
        <button type="button" disabled={!thoughts.length || store.isWorking('write')} aria-label="Create note" title="Turn these ideas into a page in Notes" onClick={() => setPanel(panel === 'write' ? '' : 'write')}><Page />Create note</button>
        {actions}
      </div>
    </header>
    <div className="gardenCorner">
      <button type="button" className="iconOnly" aria-label="Watch how it grew" title="Watch how it grew" disabled={thoughts.length < 2 || grown !== null} onClick={() => { setPicked([]); setReading(false); fit(); setGrown(0); }}><Replay /></button>
      <button type="button" className="iconOnly" aria-label="Show everything" title={`Show everything (${command}0)`} disabled={!thoughts.length} onClick={() => fit()}><Fit /></button>
    </div>
    {empty && <div className="gardenWelcome" ref={welcome}><h1>Start with one idea</h1><p>{touch ? 'Tap the microphone to speak or type below.' : 'Hold Space to speak, or type below and press Enter.'} Each pause adds a new idea. Drag related ideas together.</p></div>}
    {reading && <ReadingPanel reading={reader} busy={store.isWorking('read')} stale={stale} read={() => void store.read()} plant={text => { comeCloser(); plant(text, { by: 'niwa', verb: 'question' }); }} close={() => comeCloser()} />}
    {panel === 'shelf' && <ShelfPanel gardens={gardens ?? []} current={garden?.id ?? ''} theme={theme} close={() => setPanel('')} open={key => { setPanel(''); void store.open(key); }} create={() => { setPanel(''); store.leave(); input.current?.focus(); }} remove={key => void store.remove(key)} />}
    {panel === 'write' && <WriteBox count={chosen.length} busy={store.isWorking('write')} write={text => void write(text)} close={() => setPanel('')} />}
    <div className="gardenFoot">
      {notice ? <div className="gardenNotice" role={notice.bad ? 'alert' : 'status'} key={notice.key}><span>{notice.text}</span>{notice.action && <button type="button" onClick={notice.action.run}>{notice.action.label}</button>}{notice.bad && <button type="button" onClick={store.quiet}>Dismiss</button>}</div>
        : working.length > 0 ? <p className="gardenHint" role="status"><Stormy size={13} />{{ grow: 'Stormy is thinking about it', gather: 'Stormy is sorting the garden', read: 'Stormy is reading the garden', write: 'Stormy is writing the page' }[working.at(-1)!.what]}</p>
        : target ? <p className="gardenHint">Let go to combine the two</p> : hint && hint !== 'empty' ? <p className="gardenHint">{hint}</p> : null}
      {chosen.length > 0 && !dragging && !far && !editing && grown === null && <Verbs picked={chosen} busy={chosen.some(thought => busy.has(thought.id))} grow={verb => void grow(chosen.map(thought => thought.id), verb)} strong={strong} remove={() => remove(chosen.map(thought => thought.id))} write={() => setPanel('write')} />}
      <Composer input={input} listening={listening} answering={question} canAsk={!store.isWorking('grow')} plant={plant} ask={text => void grow(chosen.map(thought => thought.id), 'ask', text)} talk={() => { if (listening === 'off') { setReading(false); void start('free'); } else stop(); }} />
    </div>
  </div>;
}
