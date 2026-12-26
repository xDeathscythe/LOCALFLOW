import { useState } from 'react';
import type { NoteNode } from '../../../lib/workspace';
import { PageIcon } from '../PageIcon';
import { below, moveFocus, Popover, type Anchor } from '../blocks/Popover';
import { lookOf, shownNodes, siblingsOf, trailOf } from './data';

/** The path of the open page. The separator before a page lists the pages beside it. */
export function Breadcrumb({ items, id, open }: { items: NoteNode[]; id: string; open: (ref: string, newTab?: boolean) => void }) {
  const [menu, setMenu] = useState<{ id: string; anchor: Anchor } | null>(null), trail = trailOf(items, id), hidden = trail.length > 4 ? trail.slice(1, -2) : [], shown = trail.length > 4 ? [trail[0], null, ...trail.slice(-2)] : trail;
  const press = (event: React.MouseEvent, item: NoteNode) => { if (item.id === id && !event.metaKey && !event.ctrlKey) document.querySelector('.noteWorkspace:not([hidden]) .noteDocumentScroll, .noteWorkspace:not([hidden]) .databaseContent')?.scrollTo({ top: 0, behavior: 'smooth' }); else open(item.id, event.metaKey || event.ctrlKey); }, list = menu ? menu.id === '…' ? hidden : siblingsOf(items, menu.id) : [];
  return <nav className="notesBreadcrumb wsBreadcrumb" aria-label="Path">{shown.map((item, at) => item ? <span key={item.id}>{at > 0 && <button type="button" className="wsCrumbMark" aria-label={`Pages beside ${item.label}`} onClick={event => setMenu({ id: item.id, anchor: below(event.currentTarget) })}>/</button>}<button type="button" data-page-id={item.id} title={item.label} aria-current={item.id === id ? 'page' : undefined} onClick={event => press(event, item)} onContextMenu={event => { event.preventDefault(); setMenu({ id: item.id, anchor: below(event.currentTarget) }); }}><PageIcon value={lookOf(item)} size={14}/><span dir="auto">{item.label}</span></button></span> : <span key="…"><span className="wsCrumbMark">/</span><button type="button" aria-label="Pages in between" onClick={event => setMenu({ id: '…', anchor: below(event.currentTarget) })}>…</button></span>)}
    {menu && <Popover anchor={menu.anchor} close={() => setMenu(null)} label="Pages" role="menu" className="wsMenu wsCrumbMenu"><div onKeyDown={moveFocus}>{shownNodes(list).slice(0, 200).map(item => <button key={item.id} type="button" role="menuitem" aria-current={item.id === menu.id ? 'page' : undefined} onClick={event => { setMenu(null); open(item.id, event.metaKey || event.ctrlKey); }}><PageIcon value={lookOf(item)} kind={item.kind} size={15}/><span dir="auto">{item.label}</span></button>)}</div></Popover>}</nav>;
}
