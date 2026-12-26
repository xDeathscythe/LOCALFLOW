import { lazy, Suspense, useRef } from 'react';
import { ArrowLeftRight, Maximize2, X } from 'lucide-react';
import type { NoteNode } from '../../lib/workspace';
import { PageIcon } from './PageIcon';
import { RowProperties } from './RowProperties';
import { lookOf, parentOf, parseRef, findNode } from './workspace/data';
import './tabs.css';
const DatabasePage = lazy(() => import('./DatabasePage').then(module => ({ default: module.DatabasePage }))), PageBody = lazy(() => import('./PageBody').then(module => ({ default: module.PageBody })));

/** The second page of a split view. It edits and saves itself; links inside it stay in it. */
export function SplitPane({ refId, size, items, close, open, show, swap, resize }: { refId: string; size: number; items: NoteNode[]; close: () => void; open: () => void; show: (ref: string) => void; swap: () => void; resize: (size: number) => void }) {
  const { id, anchor, viewId } = parseRef(refId), node = findNode(items, id), parent = parentOf(items, id), handle = useRef<HTMLDivElement>(null);
  const drag = (event: React.PointerEvent) => { const host = handle.current?.parentElement; if (!host) return; event.preventDefault(); const box = host.getBoundingClientRect(), move = (next: PointerEvent) => resize(Math.max(.2, Math.min(.8, (box.right - next.clientX) / box.width))), up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); }; addEventListener('pointermove', move); addEventListener('pointerup', up); };
  return <><div ref={handle} className="noteSplitHandle" role="separator" aria-orientation="vertical" aria-label="Width of the split view" aria-valuenow={Math.round(size * 100)} aria-valuemin={20} aria-valuemax={80} tabIndex={0} onPointerDown={drag} onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); resize(Math.max(.2, Math.min(.8, size + (event.key === 'ArrowLeft' ? .05 : -.05)))); } }}/>
    <section className="noteSplitPane" style={{ flex: `0 0 ${size * 100}%` }} aria-label={`Split view: ${node?.label || 'page'}`}>
      <header><strong>{node && <PageIcon value={lookOf(node)} kind={node.kind} size={14}/>}<span dir="auto">{node?.label || 'Deleted page'}</span></strong>
        <button type="button" aria-label="Swap the two pages" title="Swap sides" onClick={swap}><ArrowLeftRight size={14}/></button>
        <button type="button" aria-label="Open the split page as a tab" title="Open as tab" onClick={open}><Maximize2 size={13}/></button>
        <button type="button" aria-label="Close split view" title="Close split view" onClick={close}><X size={15}/></button></header>
      <div className="noteSplitBody">{!node ? <p className="wsEmpty">This page is no longer here.</p> : <Suspense fallback={<p className="wsEmpty">Loading…</p>}>{node.kind === 'database' ? <DatabasePage key={`${id}${viewId}`} id={id} label={node.label} open={show} {...(viewId ? { viewId } : {})}/> : node.kind === 'folder' ? <div className="wsFolderPeek"><h2>{node.label}</h2>{(node.children || []).map(item => <button key={item.id} type="button" onClick={() => show(item.id)}><PageIcon value={lookOf(item)} kind={item.kind}/>{item.label}</button>)}</div> : <PageBody key={id} noteId={id} onOpenNote={show} blockTarget={anchor} header={parent?.kind === 'database' ? <RowProperties databaseId={parent.id} pageId={id} open={show}/> : undefined}/>}</Suspense>}</div>
    </section></>;
}
