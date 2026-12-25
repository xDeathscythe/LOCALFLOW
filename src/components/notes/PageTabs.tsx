import { useEffect, useRef, useState } from 'react';
import { Bell, CalendarDays, ChevronLeft, ChevronRight, House, Inbox, LayoutTemplate, Library, Pin, Plus, Settings, Trash2, X } from 'lucide-react';
import type { NoteNode } from '../../lib/workspace';
import { PageIcon } from './PageIcon';
import { below, moveFocus, Popover, type Anchor } from './blocks/Popover';
import { keyLabel, modKey } from './blocks/platform';
import { groupColors, type GroupChange, type TabGroup } from './tab-groups';
import { findNode, lookOf, parseRef, views, type ViewId } from './workspace/data';
import './blocks/pickers.css';
import './tabs.css';

/** A tab keeps its own way back. `stack` holds references such as "id", "id#block-x" or "view:home". */
export type Tab = { key: string; stack: string[]; at: number; pinned?: boolean; /** id of its tab group */ group?: string };
export type TabAction = 'close' | 'others' | 'right' | 'duplicate' | 'pin' | 'window' | 'copy' | 'reopen' | 'split';
const viewIcons: Record<ViewId, typeof House> = { home: House, inbox: Inbox, calendar: CalendarDays, library: Library, trash: Trash2, templates: LayoutTemplate, settings: Settings };
export const refOf = (tab?: Tab) => tab?.stack[tab.at] || '';
export const tabType = 'application/localflow-tab';
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

type Props = { tabs: Tab[]; active: string; items: NoteNode[]; select: (key: string) => void; action: (key: string, action: TabAction, keys?: string[]) => void; create: () => void; move: (key: string, before?: string) => void; go: (by: number) => void; canReopen: boolean;
  groups?: TabGroup[]; changeGroups?: (change: GroupChange) => void };
export function PageTabs({ tabs, active, items, select, action, create, move, go, canReopen, groups = [], changeGroups }: Props) {
  const [menu, setMenu] = useState<{ key: string; anchor: Anchor } | null>(null), [groupMenu, setGroupMenu] = useState<{ id: string; anchor: Anchor; rename?: boolean } | null>(null), [drop, setDrop] = useState(''), [chosen, setChosen] = useState<string[]>([]), anchorKey = useRef('');
  const list = useRef<HTMLDivElement>(null), current = tabs.find(tab => tab.key === active), target = menu && tabs.find(tab => tab.key === menu.key), group = groupMenu && groups.find(item => item.id === groupMenu.id);
  // The tabs a menu or a drag acts on: all chosen ones when the tab is one of them.
  const many = (key: string) => chosen.includes(key) && chosen.length > 1 ? tabs.filter(tab => chosen.includes(tab.key)).map(tab => tab.key) : [key], keys = menu ? many(menu.key) : [];
  useEffect(() => { list.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [active, tabs.length]);
  useEffect(() => { setChosen(value => value.filter(key => tabs.some(tab => tab.key === key))); }, [tabs]);
  const look = (tab: Tab) => { const ref = refOf(tab), { view, id } = parseRef(ref); if (view) { const Icon = viewIcons[view] || Bell; return { label: views[view] || 'Notes', icon: <Icon size={13}/>, id: '' }; } const node = findNode(items, id); return { label: node?.label || (id ? 'Deleted page' : 'New tab'), icon: <PageIcon value={lookOf(node)} kind={node?.kind || 'note'} size={14}/>, id: node ? id : '' }; };
  const run = (work: () => void) => { setMenu(null); setChosen([]); work(); };
  const entry = (id: TabAction, label: string, disabled = false) => <button type="button" role="menuitem" disabled={disabled} onClick={() => { const { key } = menu!; run(() => action(key, id, keys.length > 1 ? keys : undefined)); }}>{label}</button>;
  const change = (value: GroupChange) => changeGroups?.(value);
  const click = (event: React.MouseEvent, tab: Tab) => {
    if (event.shiftKey && anchorKey.current) { event.preventDefault(); const from = tabs.findIndex(item => item.key === anchorKey.current), to = tabs.indexOf(tab); setChosen(tabs.slice(Math.min(from, to), Math.max(from, to) + 1).map(item => item.key)); return; }
    if (modKey(event)) { event.preventDefault(); const base = chosen.length ? chosen : [active]; setChosen(base.includes(tab.key) ? base.filter(key => key !== tab.key) : [...base, tab.key]); anchorKey.current = tab.key; return; }
    setChosen([]); anchorKey.current = tab.key; select(tab.key);
  };
  const dragOver = (event: React.DragEvent) => event.dataTransfer.types.includes(tabType);
  const dropped = (event: React.DragEvent): string[] => { try { const value = JSON.parse(event.dataTransfer.getData(tabType)); return Array.isArray(value) ? value : [String(value)]; } catch { const key = event.dataTransfer.getData(tabType); return key ? [key] : []; } };
  const place = (moving: string[], before?: string, into?: string | null) => { if (!moving.length) return; if (changeGroups) change({ type: 'order', keys: moving, before, ...(into !== undefined ? { group: into } : {}) }); else move(moving[0], before); };
  const shown = (tab: Tab) => { const owner = tab.group && groups.find(item => item.id === tab.group); return !owner || !owner.collapsed || tab.key === active; };
  const chip = (item: TabGroup, count: number) => <button key={`group-${item.id}`} type="button" className="notePageTabGroup" data-group-color={item.color} aria-expanded={!item.collapsed} aria-label={`Tab group ${item.name || 'without name'}, ${count} ${count === 1 ? 'tab' : 'tabs'}`} title={`${item.name || 'Group'} · ${count} ${count === 1 ? 'tab' : 'tabs'}. Click to ${item.collapsed ? 'expand' : 'collapse'}`}
    onClick={() => change({ type: 'collapse', group: item.id })} onContextMenu={event => { event.preventDefault(); setGroupMenu({ id: item.id, anchor: { x: event.clientX, y: event.clientY } }); }}
    onKeyDown={event => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10') || event.key === 'F2') { event.preventDefault(); setGroupMenu({ id: item.id, anchor: below(event.currentTarget), rename: event.key === 'F2' }); } }}
    onDragOver={event => { if (dragOver(event)) { event.preventDefault(); setDrop(`group-${item.id}`); } }} onDragLeave={() => setDrop('')} onDrop={event => { event.preventDefault(); event.stopPropagation(); setDrop(''); const moving = dropped(event); if (changeGroups) change({ type: 'add', keys: moving, group: item.id }); }} data-drop={drop === `group-${item.id}`}
    draggable onDragStart={event => { event.dataTransfer.setData(tabType, JSON.stringify(tabs.filter(tab => tab.group === item.id).map(tab => tab.key))); event.dataTransfer.effectAllowed = 'move'; }}>
    <span>{item.name || (item.collapsed ? String(count) : '')}</span>{item.collapsed && item.name && <small>{count}</small>}</button>;
  const rendered: React.ReactNode[] = []; let last: string | undefined;
  for (const tab of tabs) {
    const owner = tab.group && !tab.pinned ? groups.find(item => item.id === tab.group) : undefined;
    if (owner && owner.id !== last) rendered.push(chip(owner, tabs.filter(item => item.group === owner.id).length)); last = owner?.id;
    if (!shown(tab)) continue; const { label, icon, id } = look(tab), picked = chosen.includes(tab.key);
    rendered.push(<div className="notePageTab" key={tab.key} data-active={tab.key === active} data-pinned={tab.pinned} data-drop={drop === tab.key} data-chosen={picked || undefined} data-group-color={owner?.color} draggable
      onDragStart={event => { event.dataTransfer.setData(tabType, JSON.stringify(many(tab.key))); event.dataTransfer.effectAllowed = 'move'; }} onDragOver={event => { if (dragOver(event)) { event.preventDefault(); setDrop(tab.key); } }} onDragLeave={() => setDrop('')}
      onDrop={event => { event.preventDefault(); event.stopPropagation(); setDrop(''); place(dropped(event), tab.key); }} onContextMenu={event => { event.preventDefault(); if (!chosen.includes(tab.key)) setChosen([]); setMenu({ key: tab.key, anchor: { x: event.clientX, y: event.clientY } }); }}>
      <button type="button" role="tab" aria-selected={tab.key === active} aria-description={picked ? 'chosen' : undefined} tabIndex={tab.key === active ? 0 : -1} title={id ? undefined : label} data-page-id={id || undefined} data-preview-place="below" onClick={event => click(event, tab)} onAuxClick={event => { if (event.button === 1) action(tab.key, 'close'); }}
        onKeyDown={event => { if (event.key === 'Delete') action(tab.key, 'close', many(tab.key).length > 1 ? many(tab.key) : undefined); if (event.key === 'Escape' && chosen.length) setChosen([]); if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); setMenu({ key: tab.key, anchor: below(event.currentTarget) }); }
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); const visible = tabs.filter(shown), at = visible.indexOf(tab), next = visible[(at + (event.key === 'ArrowRight' ? 1 : -1) + visible.length) % visible.length]; if (event.shiftKey) { setChosen(value => [...new Set([...(value.length ? value : [tab.key]), next.key])]); anchorKey.current ||= tab.key; } select(next.key); requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus()); } }}>{icon}<span dir="auto">{label}</span>{tab.pinned && <Pin size={10} aria-label="Pinned"/>}</button>
      {!tab.pinned && <button type="button" className="closePageTab" aria-label={`Close ${label}`} onClick={() => action(tab.key, 'close')}><X size={12}/></button>}
    </div>);
  }
  const others = groups.filter(item => tabs.some(tab => tab.group === item.id && !tab.pinned) && (!target || item.id !== target.group));
  return <><div className="wsHistoryButtons"><button type="button" aria-label="Previous page" title={`Back (${keyLabel('Mod+[')})`} disabled={!current?.at} onClick={() => go(-1)}><ChevronLeft size={16}/></button><button type="button" aria-label="Next page" title={`Forward (${keyLabel('Mod+]')})`} disabled={!current || current.at >= current.stack.length - 1} onClick={() => go(1)}><ChevronRight size={16}/></button></div>
    <div className="notePageTabs" role="tablist" aria-label="Open pages" aria-multiselectable="true" ref={list} onDragOver={event => { if (dragOver(event)) event.preventDefault(); }} onDrop={event => { const moving = dropped(event); setDrop(''); place(moving, undefined, null); }}>
      {rendered}
      {chosen.length > 1 && <span className="notePageTabChosen" role="status">{chosen.length} tabs chosen<button type="button" aria-label="Clear chosen tabs" onClick={() => setChosen([])}><X size={11}/></button></span>}
      <button type="button" className="newPageTab" aria-label="New page tab" title={`New tab (${keyLabel('Mod+T')})`} onClick={create}><Plus size={15}/></button>
    </div>
    {menu && target && <Popover anchor={menu.anchor} close={() => setMenu(null)} label={keys.length > 1 ? `${keys.length} tabs` : 'Tab'} role="menu" className="wsMenu">{keys.length > 1 ? <div onKeyDown={moveFocus}>
      <small className="wsMenuNote">{keys.length} tabs chosen</small>
      {changeGroups && <><button type="button" role="menuitem" onClick={() => run(() => { const id = `g${Date.now().toString(36)}`; change({ type: 'create', keys, id }); setGroupMenu({ id, anchor: menu.anchor, rename: true }); })}>Add tabs to new group</button>{others.map(item => <button key={item.id} type="button" role="menuitem" onClick={() => run(() => change({ type: 'add', keys, group: item.id }))}><span className="notePageTabDot" data-group-color={item.color}/>Add to {item.name || 'unnamed group'}</button>)}{keys.some(key => tabs.find(tab => tab.key === key)?.group) && <button type="button" role="menuitem" onClick={() => run(() => change({ type: 'leave', keys }))}>Remove from group</button>}</>}
      <hr/><button type="button" role="menuitem" onClick={() => run(() => place(keys, tabs.find(tab => !tab.pinned && !keys.includes(tab.key))?.key, null))}>Move to the start</button><button type="button" role="menuitem" onClick={() => run(() => place(keys, undefined, null))}>Move to the end</button>
      <hr/>{entry('close', `Close ${keys.length} tabs`)}</div>
      : <div onKeyDown={moveFocus}>{entry('pin', target.pinned ? 'Unpin tab' : 'Pin tab')}{entry('duplicate', 'Duplicate tab')}{!parseRef(refOf(target)).view && <>{entry('split', 'Open in split view')}{entry('window', 'Open in new window')}{entry('copy', 'Copy link')}</>}
        {changeGroups && !target.pinned && <><hr/><button type="button" role="menuitem" onClick={() => run(() => { const id = `g${Date.now().toString(36)}`; change({ type: 'create', keys: [target.key], id }); setGroupMenu({ id, anchor: menu.anchor, rename: true }); })}>Add tab to new group</button>{others.map(item => <button key={item.id} type="button" role="menuitem" onClick={() => run(() => change({ type: 'add', keys: [target.key], group: item.id }))}><span className="notePageTabDot" data-group-color={item.color}/>Add to {item.name || 'unnamed group'}</button>)}{target.group && <button type="button" role="menuitem" onClick={() => run(() => change({ type: 'leave', keys: [target.key] }))}>Remove from group</button>}</>}
        <hr/>{entry('close', 'Close tab')}{entry('others', 'Close other tabs', tabs.length < 2)}{entry('right', 'Close tabs to the right', tabs.indexOf(target) === tabs.length - 1)}{entry('reopen', 'Open closed tab again', !canReopen)}</div>}</Popover>}
    {groupMenu && group && <Popover anchor={groupMenu.anchor} close={() => setGroupMenu(null)} label="Tab group" className="wsMenu notePageGroupMenu"><div>
      <form onSubmit={event => { event.preventDefault(); setGroupMenu(null); }}><input autoFocus={groupMenu.rename} aria-label="Group name" placeholder="Name this group" maxLength={80} defaultValue={group.name} onChange={event => change({ type: 'rename', group: group.id, name: event.target.value })}/></form>
      <div className="notePageGroupColors" role="radiogroup" aria-label="Group color">{groupColors.map(color => <button key={color} type="button" role="radio" aria-checked={group.color === color} aria-label={capital(color)} data-group-color={color} onClick={() => change({ type: 'color', group: group.id, color })}/>)}</div>
      <div role="menu" aria-label="Group actions" onKeyDown={moveFocus}>
        <button type="button" role="menuitem" onClick={() => { change({ type: 'collapse', group: group.id }); setGroupMenu(null); }}>{group.collapsed ? 'Expand group' : 'Collapse group'}</button>
        <button type="button" role="menuitem" onClick={() => { change({ type: 'shift', group: group.id, by: -1 }); }}>Move group left</button>
        <button type="button" role="menuitem" onClick={() => { change({ type: 'shift', group: group.id, by: 1 }); }}>Move group right</button>
        <hr/><button type="button" role="menuitem" onClick={() => { setGroupMenu(null); change({ type: 'ungroup', group: group.id }); }}>Ungroup</button>
        <button type="button" role="menuitem" onClick={() => { setGroupMenu(null); const inside = tabs.filter(tab => tab.group === group.id).map(tab => tab.key); if (inside.length) action(inside[0], 'close', inside); }}>Close group</button>
      </div></div></Popover>}</>;
}
