// The content of a view, whichever layout it has, with the panels and dialogs around it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, CheckSquare, Copy, Link, MoveRight, Pencil, Search, Settings2, Trash2, X } from 'lucide-react';
import type { Condition, DatabaseView } from '../../../lib/database';
import { pageLink, toast } from './api';
import { archiveRows } from './Archive';
import { BoardView } from './BoardView';
import { CalendarView } from './CalendarView';
import { ChartView } from './Chart';
import { DashboardView } from './DashboardView';
import { FilterBar } from './Filters';
import { FormView } from './FormView';
import { LayoutBuilder } from './LayoutBuilder';
import { FeedView, GalleryView, ListView } from './ListViews';
import { MapView } from './MapView';
import { CustomView } from './CustomView';
import { MenusProvider, PropertyChoice, useMenus } from './menus';
import { completeFilter, isMac, modKey } from './model';
import { RowPeek } from './RowPeek';
import { filterContext, SettingsPanel } from './settings';
import { TableView } from './TableView';
import { NewButton } from './templates';
import { TimelineView } from './TimelineView';
import { anchorOf, Confirm, type Anchor } from './ui';
import { DatabaseProvider, useDatabase, useDb, type LoadedApi } from './useDatabase';

export function ViewContent({ label, height }: { label: string; height?: number }) {
  const db = useDb(), area = useRef<HTMLDivElement>(null), { type } = db.view, plain = ['form', 'dashboard', 'calendar', 'custom'].includes(type);
  // Shift and the wheel scroll sideways on mice without a second wheel.
  useEffect(() => { const element = area.current; if (!element) return; const wheel = (event: WheelEvent) => { if (event.shiftKey && !event.deltaX && element.scrollWidth > element.clientWidth) { event.preventDefault(); element.scrollLeft += event.deltaY; } }; element.addEventListener('wheel', wheel, { passive: false }); return () => element.removeEventListener('wheel', wheel); }, []);
  return <div className="databaseContent" data-type={type} data-plain={plain || undefined} data-loading={db.loading || undefined} ref={area} role="region" aria-label={`${label} database content`} aria-busy={db.loading} style={height ? { height, maxHeight: height } : undefined}>
    {db.data.viewId !== db.view.id && db.loading ? null : type === 'table' ? <TableView key={db.view.id} scroller={area}/> : type === 'board' ? <BoardView key={db.view.id} scroller={area}/> : type === 'gallery' ? <GalleryView key={db.view.id} scroller={area}/> : type === 'list' ? <ListView key={db.view.id} scroller={area}/> : type === 'calendar' ? <CalendarView key={db.view.id}/> : type === 'timeline' ? <TimelineView key={db.view.id} scroller={area}/> : type === 'feed' ? <FeedView key={db.view.id}/> : type === 'chart' ? <ChartView key={db.view.id} height={height && height - 50}/> : type === 'form' ? <FormView key={db.view.id}/> : type === 'map' ? <MapView key={db.view.id}/> : type === 'custom' ? <CustomView key={db.view.id}/> : <DashboardView key={db.view.id}/>}
    {!db.total && !db.loading && !plain && !['table', 'chart'].includes(type) && (completeFilter(db.view.filter) || db.search) && <p className="dbHint dbNothing">No row matches {db.search ? 'this search' : 'the filters'}.</p>}</div>;
}
export function BulkBar() {
  const db = useDb(), menus = useMenus(), ids = db.checked, [anchor, setAnchor] = useState<Anchor | null>(null); if (!ids.length) return null; const rows = db.rows.filter(row => ids.includes(row.id));
  return <div className="dbBulk" role="toolbar" aria-label="Selected rows"><strong><CheckSquare size={14}/>{ids.length} selected</strong><button type="button" onClick={event => setAnchor(anchorOf(event))}><Pencil size={14}/>Edit property</button><button type="button" onClick={() => void db.duplicateRows(ids)}><Copy size={14}/>Duplicate</button><button type="button" onClick={event => menus.move(ids, anchorOf(event))}><MoveRight size={14}/>Move</button><button type="button" onClick={() => { void window.localflow.copyText(rows.map(row => pageLink(row.pageId || row.id)).join('\n')); toast(`${rows.length} ${rows.length === 1 ? 'link' : 'links'} copied`); }}><Link size={14}/>Copy links</button><button type="button" onClick={() => void archiveRows(db, ids)}><Archive size={14}/>Archive</button><button type="button" className="danger" onClick={() => void db.removeRows(ids)}><Trash2 size={14}/>Delete</button><button type="button" aria-label="Clear selection" onClick={() => db.setChecked([])}><X size={14}/></button>{anchor && <PropertyChoice anchor={anchor} close={() => setAnchor(null)} choose={property => menus.value(ids, property, anchor)}/>}</div>;
}
/** Everything one view may open: settings, peek, layout builder, questions. */
export function Overlays({ settings = true }: { settings?: boolean }) {
  const db = useDb(), [layout, setLayout] = useState(false);
  return <>{settings && db.settings && <SettingsPanel openLayoutBuilder={() => setLayout(true)}/>}{layout && <LayoutBuilder close={() => setLayout(false)}/>}{db.peek && <RowPeek/>}{db.asking && <Confirm message={db.asking.message} action={db.asking.confirmLabel || 'Continue'} cancel={db.asking.cancelLabel} danger={db.asking.danger ?? false} close={() => db.setAsking(null)} run={db.asking.run}/>}</>;
}
export function Tools() {
  const db = useDb(), [open, setOpen] = useState(Boolean(db.search));
  return <div className="dbTools">{open ? <span className="dbSearch"><Search size={14}/><input autoFocus aria-label="Search database" placeholder="Search rows" value={db.search} onChange={event => db.setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); db.setSearch(''); setOpen(false); } }}/><button type="button" aria-label="End search" onClick={() => { db.setSearch(''); setOpen(false); }}><X size={13}/></button></span> : <button type="button" aria-label="Search database toggle" title="Search" onClick={() => setOpen(true)}><Search size={15}/></button>}
    <button type="button" aria-label="Database actions" title="Settings" aria-pressed={Boolean(db.settings)} onClick={() => db.setSettings(db.settings ? null : { pane: 'view' })}><Settings2 size={15}/></button>{!['form', 'dashboard'].includes(db.view.type) && <NewButton/>}</div>;
}
export const Chips = () => { const db = useDb(), context = useMemo(() => filterContext(db), [db.all, db.results, db.related, db.people]); return ['form', 'dashboard'].includes(db.view.type) ? null : <FilterBar context={context}/>; };
export function useShortcuts(db: LoadedApi | null) { return (event: React.KeyboardEvent) => { if (!db || event.defaultPrevented) return; const field = (event.target as Element).matches('input:not([type=checkbox]),textarea,[contenteditable=true]') || (event.target as Element).closest('.ProseMirror .ProseMirror'); if (modKey(event) && !field && event.key.toLowerCase() === 'z') { event.preventDefault(); event.stopPropagation(); void (event.shiftKey ? db.redo() : db.undo()); } else if (modKey(event) && !field && !isMac && event.key.toLowerCase() === 'y') { event.preventDefault(); void db.redo(); } else if (event.key === 'Escape' && db.checked.length && !field) db.setChecked([]); else if ((event.key === 'Delete' || event.key === 'Backspace') && db.checked.length && !field && !db.locked && !modKey(event)) { event.preventDefault(); event.stopPropagation(); void db.removeRows(db.checked); } else if (modKey(event) && event.altKey && event.code === 'KeyT' && db.grouping) { event.preventDefault(); db.toggleGroups(); } }; }

/** One view inside a dashboard. */
export function Widget({ id, view, open, pageId, filter, height, settings, closeSettings }: { id: string; view: DatabaseView; open: (id: string) => void; pageId?: string; filter?: Condition; height: number; settings: boolean; closeSettings: () => void }) {
  const db = useDatabase({ id, open, embedded: true, pageId, fixedView: view.id, extraFilter: filter }), ready = db.database && db.view && db.container && db.data, api = ready ? db as LoadedApi : null, keys = useShortcuts(api);
  useEffect(() => { if (settings) db.setSettings({ pane: 'view' }); else db.setSettings(null); }, [settings]); useEffect(() => { if (settings && !db.settings && ready) closeSettings(); }, [db.settings]);
  return api ? <DatabaseProvider value={api}><MenusProvider><div className="dbWidgetBody" onKeyDown={keys}>{db.error && <p role="alert">{db.error}</p>}<ViewContent label={view.name} height={height}/><BulkBar/><Overlays/></div></MenusProvider></DatabaseProvider> : <p className="dbHint">{db.error || 'Loading…'}</p>;
}
