// Gallery, list and feed: rows one after the other, with or without groups.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, CornerDownRight, GripVertical, MoreHorizontal, Plus } from 'lucide-react';
import type { DatabaseRow } from '../../../lib/database';
import { toast } from './api';
import { Card, RowValue, useRowColor } from './Card';
import { side, startDrag } from './drag';
import { groupValue } from './engine';
import { groupOf, useMenus } from './menus';
import { formatDate, plainText, titleOf } from './model';
import { GroupLabel, tint } from './TableView';
import { anchorAt, anchorOf } from './ui';
import { Person, RowIcon } from './values';
import { useDb, type RowGroup } from './useDatabase';
import { useVirtual } from './useVirtual';
import { RowReactions } from './RowComments';
const PageComments = lazy(() => import('../Comments').then(module => ({ default: module.PageComments })));
const PageBody = lazy(() => import('../PageBody').then(module => ({ default: module.PageBody })));

type Entry = { row: DatabaseRow; key: string; level: number };
/** Groups with toggles around any list of rows. */
function Sections({ children }: { children: (rows: DatabaseRow[], group?: string) => ReactNode }) {
  const db = useDb(), menus = useMenus(), { groups, view, grouping } = db, property = db.database.properties.find(value => value.id === grouping?.property), collapsed = view.group?.collapsed || [];
  if (!groups) return <>{children(db.rows)}{db.rows.length < db.total && <button type="button" className="dbLoadMore" onClick={() => db.loadMore()}><ChevronDown size={13}/>Load more <small>{db.total - db.rows.length} left</small></button>}</>;
  return <>{groups.filter(group => !group.hidden).map((group: RowGroup) => { const closed = collapsed.includes(group.key); return <section key={group.key} className="dbSection" data-group={group.key}><header className="dbGroupRow"><button type="button" aria-expanded={!closed} aria-label={`${closed ? 'Open' : 'Close'} group ${group.label || 'without a value'}`} onClick={event => event.altKey ? db.toggleGroups() : db.collapseGroup(group.key, !closed)}>{closed ? <ChevronRight size={15}/> : <ChevronDown size={15}/>}</button><GroupLabel group={group} property={property}/><small>{group.count}</small><button type="button" className="dbHover" aria-label={`Actions for group ${group.label || 'without a value'}`} onClick={event => menus.group(group, 'group', anchorOf(event))}><MoreHorizontal size={14}/></button></header>
    {!closed && <>{children(group.rows, group.key)}{group.rows.length < group.count && <button type="button" className="dbLoadMore" onClick={() => db.loadMore(group.key)}><ChevronDown size={13}/>Load more <small>{group.count - group.rows.length} left</small></button>}</>}</section>; })}</>;
}
/** Dragging rows by hand in a list or gallery, also into another group. */
export function useRowDrag(scroller: RefObject<HTMLElement | null>, axis: 'x' | 'y') {
  const db = useDb(), [drop, setDrop] = useState<{ key: string; after: boolean } | null>(null);
  const start = (event: ReactPointerEvent, row: DatabaseRow, key: string, ghost?: HTMLElement) => {
    const target = (point: { x: number; y: number; over: Element | null }) => { const card = point.over?.closest<HTMLElement>('[data-card]'); return card && scroller.current?.contains(card) ? { key: card.dataset.card!, after: side(card, point, axis) } : null; };
    startDrag(event, { ghost: () => ghost || plainText(row.values[titleOf(db.database).id]) || 'Untitled', scroll: scroller.current, move: point => setDrop(target(point)), end: () => setDrop(null), drop: point => {
      const to = target(point); if (!to) return; const [from] = key.split('\u0001'), [group, id] = to.key.split('\u0001'), property = db.database.properties.find(value => value.id === db.grouping?.property), values: Record<string, unknown> = {}; if (id === row.id) return;
      if (property && group !== from) { const value = groupValue(property, db.grouping!, group, from, row.values[property.id]); if (value === undefined) { toast(`Rows cannot be moved between groups of ${property.name}.`); return; } values[property.id] = value; }
      if (db.view.sorts?.length) { if (Object.keys(values).length) db.placeRow(row.id, null, values); else toast('This view is sorted. Remove the sort to order rows by hand.', false, { label: 'Remove sort', run: () => db.setDraft({ sorts: [] }) }); return; }
      db.placeRow(row.id, to.after ? { afterId: id } : { beforeId: id }, values);
    } });
  };
  return { drop, start };
}
const newPage = (db: ReturnType<typeof useDb>, group?: string) => void db.addRow({ ...(group !== undefined ? { group } : {}), edit: false }).then(result => { if (result?.pageId) db.openRow({ id: result.rowId || result.pageId, pageId: result.pageId, values: {} }); });

export function GalleryView({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const db = useDb(), color = useRowColor(), { drop, start } = useRowDrag(scroller, 'x'); useEffect(() => { db.setOrder(db.groups ? db.groups.filter(group => !group.hidden).flatMap(group => group.rows) : db.rows); }, [db.rows, db.groups]);
  return <Sections>{(rows, group) => <div className="databaseCards gallery" data-size={db.view.card?.size || 'medium'}>{rows.map(row => { const key = `${group ?? ''}\u0001${row.id}`; return <Card key={key} row={row} cardKey={key} color={color(row)} drop={drop?.key === key ? drop.after ? 'after' : 'before' : undefined} drag={(event, row, key) => start(event, row, key, event.currentTarget as HTMLElement)}/>; })}<button type="button" className="dbNewCard" aria-label="New card" onClick={() => newPage(db, group)}><Plus size={15}/>New</button></div>}</Sections>;
}

export function ListView({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const db = useDb(), { drop, start } = useRowDrag(scroller, 'y'); useEffect(() => { db.setOrder(db.groups ? db.groups.filter(group => !group.hidden).flatMap(group => group.rows) : db.rows); }, [db.rows, db.groups]);
  return <Sections>{(rows, group) => <ListRows rows={rows} group={group} scroller={scroller} drop={drop} start={start}/>}</Sections>;
}
function ListRows({ rows, group, scroller, drop, start }: { rows: DatabaseRow[]; group?: string; scroller: RefObject<HTMLDivElement | null>; drop: { key: string; after: boolean } | null; start: (event: ReactPointerEvent, row: DatabaseRow, key: string) => void }) {
  const db = useDb(), menus = useMenus(), color = useRowColor(), list = useRef<HTMLDivElement>(null), title = titleOf(db.database), shown = db.properties.filter(property => property.id !== title.id), nested = Boolean(db.database.subitems) && (db.view.subitems?.display || 'nested') === 'nested';
  const entries = useMemo(() => { const result: Entry[] = [], add = (row: DatabaseRow, level: number) => { result.push({ row, level, key: `${group ?? ''}\u0001${row.id}${level ? `\u0001${level}` : ''}` }); if (nested && db.expanded.includes(row.id) && level < 12) for (const child of db.nested[row.id] || []) add(child, level + 1); }; for (const row of rows) add(row, 0); return result; }, [rows, group, nested, db.expanded, db.nested]);
  const keys = useMemo(() => entries.map(entry => entry.key), [entries]), estimate = useMemo(() => () => 36, []), virtual = useVirtual({ keys, estimate, scroller, list }), [renaming, setRenaming] = useState<string | null>(null);
  useEffect(() => { if (db.fresh && entries.some(entry => entry.row.id === db.fresh)) { setRenaming(db.fresh); db.setFresh(null); } }, [db.fresh, entries]);
  const step = (element: HTMLElement, by: number) => { const items = [...(scroller.current?.querySelectorAll<HTMLElement>('.dbListRow') || [])], next = items[items.indexOf(element) + by]; next?.focus(); };
  return <div ref={list} className="databaseCards list" role="list"><div style={{ height: virtual.top }}/>{entries.slice(virtual.start, virtual.end).map(({ row, key, level }) => { const name = plainText(row.values[title.id]), open = db.expanded.includes(row.id), checked = db.checked.includes(row.id);
    return <div key={key} role="listitem" ref={virtual.measure} data-virtual={key} data-card={key} data-row={row.id} data-drop={drop?.key === key ? drop.after ? 'after' : 'before' : undefined} data-checked={checked || undefined} tabIndex={0} aria-label={name || 'Untitled'} className="dbListRow" {...tint(color(row))} onContextMenu={event => { event.preventDefault(); menus.row(row, anchorAt(event.clientX, event.clientY)); }} onClick={event => { if ((event.target as Element).closest('input,button,a')) return; if (event.shiftKey || event.metaKey || event.ctrlKey) db.setChecked(checked ? db.checked.filter(id => id !== row.id) : [...db.checked, row.id]); else db.openRow(row); }}
      onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === 'Enter') db.openRow(row); else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') step(event.currentTarget, event.key === 'ArrowDown' ? 1 : -1); else if (event.key === 'F2') setRenaming(row.id); else if (event.key === ' ') db.setChecked(checked ? db.checked.filter(id => id !== row.id) : [...db.checked, row.id]); else if (event.key === 'Backspace' || event.key === 'Delete') void db.removeRows(checked ? db.checked : [row.id]); else return; event.preventDefault(); }}>
      <button type="button" className="dbHandle" tabIndex={-1} aria-label="Row actions" onPointerDown={event => start(event, row, key)} onClick={event => menus.row(row, anchorOf(event))}><GripVertical size={14}/></button>
      <span style={{ width: level * 22 }}/>{nested && <button type="button" className="dbArrow" data-has={Boolean(row.children) || undefined} aria-label={open ? 'Hide sub-items' : 'Show sub-items'} aria-expanded={open} onClick={() => db.setExpanded(open ? db.expanded.filter(id => id !== row.id) : [...db.expanded, row.id])}>{open ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}</button>}
      {db.view.showIcon !== false && <RowIcon row={row} fallback/>}{renaming === row.id ? <input autoFocus className="dbRename" aria-label="Name" defaultValue={name === 'Untitled' ? '' : name} onBlur={event => { const next = event.target.value.trim(); setRenaming(null); if (next !== name && (next || name !== 'Untitled')) void db.edit([{ rowId: row.id, values: { [title.id]: next } }], 'Rename'); }} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Enter') event.currentTarget.blur(); else if (event.key === 'Escape') { event.currentTarget.value = name; event.currentTarget.blur(); if (!name || name === 'Untitled') void db.removeRows([row.id], true); } }}/> : <span className="dbListName" data-wrap={db.view.wrap || undefined}>{name || <span className="dbEmpty">Untitled</span>}</span>}
      <span className="dbListValues">{shown.map(property => <span key={property.id} title={property.name}><RowValue row={row} property={property} placeholder={property.name}/></span>)}</span>
      {nested && <button type="button" className="dbHover" aria-label="New sub-item" onClick={() => { db.setExpanded([...new Set([...db.expanded, row.id])]); void db.addRow({ parentRow: row.id, ...groupOf(db, row) }); }}><CornerDownRight size={13}/></button>}</div>; })}<div style={{ height: virtual.bottom }}/>
    <button type="button" className="databaseAddRow" aria-label="New row" onClick={() => void db.addRow(group !== undefined ? { group } : {})}><Plus size={14}/>New</button></div>;
}

export function FeedView() {
  const db = useDb(), menus = useMenus(), title = titleOf(db.database), shown = db.properties.filter(property => property.id !== title.id); useEffect(() => { db.setOrder(db.rows); }, [db.rows]);
  return <div className="dbFeed"><button type="button" className="dbNewCard" aria-label="New post" onClick={() => newPage(db)}><Plus size={15}/>New post</button><Sections>{rows => rows.map(row => <article key={row.id} data-row={row.id} aria-label={plainText(row.values[title.id]) || 'Untitled'} onContextMenu={event => { if (!(event.target as Element).closest('.notePageBody')) { event.preventDefault(); menus.row(row, anchorAt(event.clientX, event.clientY)); } }}><header>{db.view.showIcon !== false && <RowIcon row={row} size={18}/>}<button type="button" className="dbFeedTitle" onClick={() => db.openRow(row)}>{plainText(row.values[title.id]) || 'Untitled'}<ArrowUpRight size={14}/></button><button type="button" aria-label="Row actions" onClick={event => menus.row(row, anchorOf(event))}><MoreHorizontal size={15}/></button></header>
    <div className="dbFeedMeta">{row.createdBy && <Person name={row.createdBy === 'me' ? db.me.name : row.createdBy}/>}{row.createdAt && <time>{formatDate(row.createdAt, { dateFormat: 'relative' })}</time>}{shown.map(property => <span key={property.id} title={property.name}><RowValue row={row} property={property} placeholder={property.name}/></span>)}</div>{row.pageId && <Lazy>{() => <Suspense fallback={<p className="dbHint">Loading…</p>}><PageBody noteId={row.pageId!} compact showTitle={false} onOpenNote={db.open}/><RowReactions row={row} me={db.me.name}/><PageComments pageId={row.pageId!} onOpenNote={db.open}/></Suspense>}</Lazy>}</article>)}</Sections></div>;
}
/** Long pages load when they come near the screen. */
function Lazy({ children }: { children: () => ReactNode }) { const ref = useRef<HTMLDivElement>(null), [near, setNear] = useState(false); useEffect(() => { const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect(); } }, { rootMargin: '400px' }); if (ref.current) observer.observe(ref.current); return () => observer.disconnect(); }, []); return <div ref={ref} className="dbFeedBody">{near ? children() : null}</div>; }
