// A database: as a page of its own, or inside another page.
import { useEffect, useRef, useState } from 'react';
import type { SyntheticEvent } from 'react';
import { ArrowUpRight, Lock, LockOpen } from 'lucide-react';
import type { Condition } from '../../lib/database';
import type { PagePresentation } from '../../lib/workspace';
import { PageDesign } from './PageDesign';
import { PageIcon } from './PageIcon';
import { call, errorText, toast } from './database/api';
import { uploadFiles } from './database/editors';
import { addProperty } from './database/properties';
import { MenusProvider } from './database/menus';
import { isMac, modKey } from './database/model';
import { completeSprint } from './database/settings';
import { Start } from './database/Start';
import { BulkBar, Chips, Overlays, Tools, useShortcuts, ViewContent } from './database/Surface';
import { ViewTabs } from './database/ViewTabs';
import { DatabaseProvider, useDatabase, type LoadedApi } from './database/useDatabase';
import '../../styles/database.css';

type Look = Pick<PagePresentation, 'icon' | 'iconText' | 'cover' | 'coverPosition'>;
export type DatabasePageProps = { id: string; label: string; open: (id: string) => void; embedded?: boolean; /** page that shows the database, for filters by "this page" */ pageId?: string; /** only these views */ viewIds?: string[]; viewId?: string; filter?: Condition };
export function DatabasePage({ id, label, open, embedded = false, pageId, viewIds, viewId, filter }: DatabasePageProps) {
  const db = useDatabase({ id, open, embedded, pageId, viewIds, viewId, extraFilter: filter }), api = db.database && db.view && db.container && db.data ? db as LoadedApi : null, keys = useShortcuts(api), [look, setLook] = useState<Look>({}), [title, setTitle] = useState(label), typed = useRef(false);
  const reload = () => void call<{ label: string; look: Look }>('databaseLook', { id }).then(value => { setLook(value.look); if (!typed.current) setTitle(value.label); }, () => {}); useEffect(reload, [id, db.ready]); useEffect(() => { if (!typed.current) setTitle(label); }, [label]);
  const change = (next: Look) => { setLook(next); void call('databaseLook', { id, look: { icon: next.icon ?? null, iconText: next.iconText ?? null, cover: next.cover ?? null, coverPosition: next.coverPosition ?? null } }).catch(error => toast(errorText(error), true)); };
  const rename = () => { typed.current = false; const name = title.trim(); if (!name) setTitle(label); else if (name !== label) void window.localflow.notesRename({ id, label: name }).catch(error => { setTitle(label); toast(errorText(error), true); }); };
  // Inside a page the text editor around it must not take these events for its own.
  const own = (event: SyntheticEvent) => { if (embedded) event.stopPropagation(); };
  const drop = async (event: React.DragEvent) => { const files = [...event.dataTransfer.files]; if (!files.length || !api) return; event.preventDefault(); event.stopPropagation(); try { const uploaded = await uploadFiles(files), property = api.database.properties.find(property => property.type === 'files') || addProperty(api, 'files', 'Files'); for (const file of uploaded) await api.addRow({ label: file.name.replace(/\.[^.]+$/, ''), values: { [property.id]: [file] }, edit: false }); toast(uploaded.length === 1 ? 'One row was made from the file' : `${uploaded.length} rows were made from the files`); } catch (error) { toast(errorText(error), true); } };
  const heading = <input className="dbTitle" aria-label="Database title" value={title} placeholder="Untitled" size={embedded ? Math.max(8, title.length + 1) : undefined} onChange={event => { typed.current = true; setTitle(event.target.value); }} onBlur={rename} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Enter') event.currentTarget.blur(); else if (event.key === 'Escape') { setTitle(label); typed.current = false; event.currentTarget.blur(); } }}/>;
  // Undo and redo reach a database page also when nothing inside it has the keyboard, as after a click on an empty spot.
  const latest = useRef(api); latest.current = api;
  useEffect(() => { if (embedded) return; const key = (event: KeyboardEvent) => { const db = latest.current; if (!db || event.defaultPrevented || document.activeElement !== document.body || !modKey(event) || event.altKey) return; const letter = event.key.toLowerCase(); if (letter === 'z' || (!isMac && letter === 'y')) { event.preventDefault(); void (letter === 'y' || event.shiftKey ? db.redo() : db.undo()); } }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [embedded]);
  const hideTitle = embedded && api?.view.hideTitle;
  return <section className={`notesDatabasePage dbTheme${embedded ? ' dbInline' : ''}`} aria-label={title} data-panel={Boolean(db.settings) || undefined} onKeyDown={keys} onMouseDown={own} onPaste={own} onCopy={own} onCut={own} onDragStart={own} onDrop={event => { void drop(event); own(event); }} onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); own(event); }}>
    {!embedded && <div className="dbDesign"><PageDesign value={look} change={next => change({ icon: next.icon, iconText: next.iconText, cover: next.cover, coverPosition: next.coverPosition })}/></div>}
    {!hideTitle && <header className="dbHeader">{embedded && <PageIcon value={look} kind="database" size={18}/>}{heading}{api?.container.locked && <button type="button" className="dbLocked" aria-label="Unlock database" title="Views and properties are locked. Click to unlock." onClick={() => void api.patchStructure(api.holder, () => ({ metadata: { locked: false } })).catch(() => {})}><Lock size={13}/><LockOpen size={13}/>Locked</button>}{api?.database.sprints && <button type="button" className="dbSprintButton" onClick={() => completeSprint(api)}>Complete sprint</button>}{embedded && <button type="button" aria-label="Open database as page" title="Open as page" onClick={() => open(id)}><ArrowUpRight size={15}/></button>}</header>}
    {!hideTitle && !embedded && api?.container.description && <p className="dbDescription">{api.container.description}</p>}
    {db.error && <div className="errorBox" role="alert">{db.error}<button type="button" onClick={() => { db.setError(''); void db.load(); }}>Reload database</button></div>}
    {api ? <DatabaseProvider value={api}><MenusProvider><div className="databaseToolbar"><ViewTabs/><Tools/></div>{api.view.description && <p className="dbDescription">{api.view.description}</p>}{api.data.queryError && <div className="errorBox" role="alert">{api.data.queryError}<button type="button" onClick={() => api.setSettings({ pane: 'filter' })}>Edit filter</button></div>}<Chips/><Start label={title} renamed={reload}/>
      <div className="dbMain"><ViewContent label={title}/></div><BulkBar/><Overlays/></MenusProvider></DatabaseProvider> : !db.error && <div className="noteFolderState">Loading database…</div>}
  </section>;
}
