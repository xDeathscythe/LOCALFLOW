import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { JSONContent } from '@tiptap/core';
import type { MarkdownNote, NoteNode } from '../../lib/workspace';
import { PageIcon } from './PageIcon';
import { PageCover } from './PageDesign';
import { modKey } from './blocks/platform';
import { findNode, lookOf, shownNodes, trailOf } from './workspace/data';
import './tabs.css';
const PagePreview = lazy(() => import('./blocks/PagePreview').then(module => ({ default: module.PagePreview })));

/** Everything that names a page: tabs, tree rows, crumbs, page blocks, mentions and links in the text. */
const selector = '[data-page-id], .notesPageTreeRow[data-id], a[href^="localflow-note://"]';
const idOf = (element: Element) => { const value = (element as HTMLElement).dataset.pageId || ((element as HTMLElement).classList.contains('notesPageTreeRow') ? (element as HTMLElement).dataset.id : '') || element.getAttribute('href')?.slice('localflow-note://'.length) || ''; return value.split(/[?#]/)[0]; };
const blocks = 6;
type Loaded = { note: MarkdownNote | null; at: number };
const cache = new Map<string, Loaded>();
/** The first blocks of a page, for a short look at it. */
function firstBlocks(note: MarkdownNote): { document?: JSONContent; html?: string; content?: string } {
  const doc = note.document as JSONContent | null | undefined;
  if (doc?.content?.length) return { document: { ...doc, content: doc.content.slice(0, blocks) } };
  if (note.html) { const body = new DOMParser().parseFromString(note.html, 'text/html').body; return { html: [...body.children].slice(0, blocks).map(element => element.outerHTML).join('') }; }
  return { content: note.content.split(/\n{2,}/).slice(0, blocks).join('\n\n').slice(0, 2000) };
}

/** A card with the title, icon, cover and first blocks of a page when the pointer rests on something that names it. */
export function HoverPreview({ items, enabled, delay = 500, open }: { items: NoteNode[]; enabled: boolean; delay?: number; open: (id: string, newTab: boolean) => void }) {
  const [shown, setShown] = useState<{ id: string; rect: DOMRect; side: boolean } | null>(null), [loaded, setLoaded] = useState<Loaded | null>(null), card = useRef<HTMLDivElement>(null), itemsRef = useRef(items); itemsRef.current = items;
  useEffect(() => {
    if (!enabled) { setShown(null); return; }
    let timer = 0, hiding = 0, current: HTMLElement | null = null, title: string | null = null, visible = false;
    const restore = () => { if (current && title !== null) current.setAttribute('title', title); title = null; };
    const hide = () => { window.clearTimeout(timer); window.clearTimeout(hiding); restore(); current = null; visible = false; setShown(null); };
    const later = () => { window.clearTimeout(hiding); hiding = window.setTimeout(hide, 220); };
    const over = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons) return; const target = event.target as Element;
      if (card.current?.contains(target)) { window.clearTimeout(hiding); return; }
      const hit = target.closest?.(selector) as HTMLElement | null, id = hit ? idOf(hit) : '';
      if (hit && hit === current) { window.clearTimeout(hiding); return; }
      window.clearTimeout(timer); restore(); current = null;
      if (!hit || !id || !findNode(itemsRef.current, id) || hit.closest('.notePagePreviewCard,[data-no-preview],.ProseMirror-selectednode')) { if (visible) later(); return; }
      current = hit; if (hit.hasAttribute('title')) { title = hit.getAttribute('title'); hit.removeAttribute('title'); }
      timer = window.setTimeout(() => { if (current !== hit || !hit.isConnected) return; window.clearTimeout(hiding); visible = true; setShown({ id, rect: hit.getBoundingClientRect(), side: hit.classList.contains('notesPageTreeRow') }); }, visible ? 90 : delay);
    };
    const out = (event: PointerEvent) => { const next = event.relatedTarget as Element | null; if (!next || !(next.closest?.(selector) || card.current?.contains(next))) { window.clearTimeout(timer); if (visible) later(); else { restore(); current = null; } } };
    const press = (event: Event) => { if (!card.current?.contains(event.target as Node)) hide(); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && visible) hide(); };
    const scroll = (event: Event) => { if (visible && !card.current?.contains(event.target as Node)) hide(); };
    document.addEventListener('pointerover', over); document.addEventListener('pointerout', out); document.addEventListener('pointerdown', press, true); document.addEventListener('keydown', key, true); document.addEventListener('scroll', scroll, true); document.addEventListener('dragstart', hide, true); window.addEventListener('blur', hide);
    return () => { hide(); document.removeEventListener('pointerover', over); document.removeEventListener('pointerout', out); document.removeEventListener('pointerdown', press, true); document.removeEventListener('keydown', key, true); document.removeEventListener('scroll', scroll, true); document.removeEventListener('dragstart', hide, true); window.removeEventListener('blur', hide); };
  }, [enabled, delay]);
  useEffect(() => {
    if (!shown) { setLoaded(null); return; } const node = findNode(itemsRef.current, shown.id), known = cache.get(shown.id); if (node?.kind !== 'note') { setLoaded({ note: null, at: Date.now() }); return; }
    if (known && known.note?.updatedAt === node.updatedAt) { setLoaded(known); return; } let live = true; setLoaded(known || null);
    void window.localflow.notesRead(shown.id).then(note => { const value = { note, at: Date.now() }; cache.set(shown.id, value); if (cache.size > 40) cache.delete(cache.keys().next().value!); if (live) setLoaded(value); }).catch(() => { if (live) setLoaded({ note: null, at: Date.now() }); });
    return () => { live = false; };
  }, [shown?.id]);
  useEffect(() => { const element = card.current; if (!element || !shown) return; const place = () => { const width = element.offsetWidth, height = element.offsetHeight, { rect, side } = shown, gap = 8;
    let left = side ? rect.right + gap : rect.left, top = side ? rect.top - 8 : rect.bottom + gap; if (left + width > innerWidth - 8) left = side ? Math.max(8, rect.left - width - gap) : innerWidth - width - 8; if (top + height > innerHeight - 8) top = side ? innerHeight - height - 8 : Math.max(8, rect.top - height - gap);
    element.style.left = `${Math.max(8, left)}px`; element.style.top = `${Math.max(8, top)}px`; }; place(); const observer = new ResizeObserver(place); observer.observe(element); return () => observer.disconnect(); }, [shown, loaded]);
  if (!shown) return null;
  const node = findNode(items, shown.id), trail = trailOf(items, shown.id).slice(0, -1), look = loaded?.note?.presentation || node?.presentation || {}, note = loaded?.note, children = shownNodes(node?.children || []);
  if (!node) return null;
  const parts = note ? firstBlocks(note) : null, empty = note && !note.content.trim() && !(note.document as JSONContent | null)?.content?.some(block => block.content?.length);
  return createPortal(<div ref={card} className="notePagePreviewCard" role="tooltip" aria-label={`Preview of ${node.label || 'Untitled'}`} style={{ left: -9999, top: -9999 }} onClick={event => { open(node.id, modKey(event)); setShown(null); }}>
    {look.cover && <PageCover value={look} className="notePreviewCover"/>}
    <div className="notePreviewHead"><PageIcon value={lookOf({ presentation: look })} kind={node.kind} size={18}/><strong dir="auto">{node.label || 'Untitled'}</strong></div>
    {trail.length > 0 && <div className="notePreviewPath" dir="auto">{trail.map(item => item.label).join(' / ')}</div>}
    {node.kind === 'note' ? !loaded ? <p className="notePreviewEmpty">Loading…</p> : !note ? <p className="notePreviewEmpty">This page could not be read.</p> : empty ? <p className="notePreviewEmpty">{children.length ? `${children.length} ${children.length === 1 ? 'page' : 'pages'} inside` : 'Empty page'}</p>
      : <div className="notePreviewText"><Suspense fallback={null}><PagePreview key={`${node.id}${note.revision}`} {...parts}/></Suspense></div>
      : <p className="notePreviewEmpty">{node.kind === 'database' ? 'Database' : 'Folder'}{children.length ? ` · ${children.length} ${node.kind === 'database' ? children.length === 1 ? 'row' : 'rows' : children.length === 1 ? 'page' : 'pages'}` : ''}</p>}
    {node.updatedAt && <div className="notePreviewMeta">Edited {new Date(node.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</div>}
  </div>, document.body);
}
