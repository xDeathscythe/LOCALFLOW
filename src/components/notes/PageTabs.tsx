import { useEffect, useRef, useState } from 'react';
import { Bell, CalendarDays, ChevronLeft, ChevronRight, House, Inbox, LayoutTemplate, Library, Pin, Plus, Settings, Trash2, X } from 'lucide-react';
import type { NoteNode } from '../../lib/workspace';
import { PageIcon } from './PageIcon';
import { below, moveFocus, Popover, type Anchor } from './blocks/Popover';
import { keyLabel } from './blocks/platform';
import { findNode, lookOf, parseRef, views, type ViewId } from './workspace/data';

/** A tab keeps its own way back. `stack` holds references such as "id", "id#block-x" or "view:home". */
export type Tab = { key: string; stack: string[]; at: number; pinned?: boolean };
export type TabAction = 'close' | 'others' | 'right' | 'duplicate' | 'pin' | 'window' | 'copy' | 'reopen';
const viewIcons: Record<ViewId, typeof House> = { home: House, inbox: Inbox, calendar: CalendarDays, library: Library, trash: Trash2, templates: LayoutTemplate, settings: Settings };
export const refOf = (tab?: Tab) => tab?.stack[tab.at] || '';

export function PageTabs({ tabs, active, items, select, action, create, move, go, canReopen }: { tabs: Tab[]; active: string; items: NoteNode[]; select: (key: string) => void; action: (key: string, action: TabAction) => void; create: () => void; move: (key: string, before?: string) => void; go: (by: number) => void; canReopen: boolean }) {
  const [menu, setMenu] = useState<{ key: string; anchor: Anchor } | null>(null), [drop, setDrop] = useState(''), list = useRef<HTMLDivElement>(null), current = tabs.find(tab => tab.key === active), chosen = menu && tabs.find(tab => tab.key === menu.key);
  useEffect(() => { list.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [active, tabs.length]);
  const look = (tab: Tab) => { const ref = refOf(tab), { view, id } = parseRef(ref); if (view) { const Icon = viewIcons[view] || Bell; return { label: views[view] || 'Notes', icon: <Icon size={13}/> }; } const node = findNode(items, id); return { label: node?.label || (id ? 'Deleted page' : 'New tab'), icon: <PageIcon value={lookOf(node)} kind={node?.kind || 'note'} size={14}/> }; };
  const entry = (id: TabAction, label: string, disabled = false) => <button type="button" role="menuitem" disabled={disabled} onClick={() => { const { key } = menu!; setMenu(null); action(key, id); }}>{label}</button>;
  return <><div className="wsHistoryButtons"><button type="button" aria-label="Previous page" title={`Back (${keyLabel('Mod+[')})`} disabled={!current?.at} onClick={() => go(-1)}><ChevronLeft size={16}/></button><button type="button" aria-label="Next page" title={`Forward (${keyLabel('Mod+]')})`} disabled={!current || current.at >= current.stack.length - 1} onClick={() => go(1)}><ChevronRight size={16}/></button></div>
    <div className="notePageTabs" role="tablist" aria-label="Open pages" ref={list} onDragOver={event => { if (event.dataTransfer.types.includes('application/localflow-tab')) event.preventDefault(); }} onDrop={event => { const key = event.dataTransfer.getData('application/localflow-tab'); if (key) move(key); setDrop(''); }}>
      {tabs.map(tab => { const { label, icon } = look(tab); return <div className="notePageTab" key={tab.key} data-active={tab.key === active} data-pinned={tab.pinned} data-drop={drop === tab.key} draggable onDragStart={event => event.dataTransfer.setData('application/localflow-tab', tab.key)} onDragOver={event => { if (event.dataTransfer.types.includes('application/localflow-tab')) { event.preventDefault(); setDrop(tab.key); } }} onDragLeave={() => setDrop('')} onDrop={event => { event.preventDefault(); event.stopPropagation(); setDrop(''); move(event.dataTransfer.getData('application/localflow-tab'), tab.key); }} onContextMenu={event => { event.preventDefault(); setMenu({ key: tab.key, anchor: { x: event.clientX, y: event.clientY } }); }}>
        <button type="button" role="tab" aria-selected={tab.key === active} tabIndex={tab.key === active ? 0 : -1} title={label} onClick={() => select(tab.key)} onAuxClick={event => { if (event.button === 1) action(tab.key, 'close'); }} onKeyDown={event => { if (event.key === 'Delete') action(tab.key, 'close'); if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); setMenu({ key: tab.key, anchor: below(event.currentTarget) }); } if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); const at = tabs.indexOf(tab), next = tabs[(at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]; select(next.key); requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus()); } }}>{icon}<span dir="auto">{label}</span>{tab.pinned && <Pin size={10} aria-label="Pinned"/>}</button>
        {!tab.pinned && <button type="button" className="closePageTab" aria-label={`Close ${label}`} onClick={() => action(tab.key, 'close')}><X size={12}/></button>}
      </div>; })}
      <button type="button" className="newPageTab" aria-label="New page tab" title={`New tab (${keyLabel('Mod+T')})`} onClick={create}><Plus size={15}/></button>
    </div>
    {menu && chosen && <Popover anchor={menu.anchor} close={() => setMenu(null)} label="Tab" role="menu" className="wsMenu"><div onKeyDown={moveFocus}>{entry('pin', chosen.pinned ? 'Unpin tab' : 'Pin tab')}{entry('duplicate', 'Duplicate tab')}{!parseRef(refOf(chosen)).view && <>{entry('window', 'Open in new window')}{entry('copy', 'Copy link')}</>}<hr/>{entry('close', 'Close tab')}{entry('others', 'Close other tabs', tabs.length < 2)}{entry('right', 'Close tabs to the right', tabs.indexOf(chosen) === tabs.length - 1)}{entry('reopen', 'Open closed tab again', !canReopen)}</div></Popover>}</>;
}
