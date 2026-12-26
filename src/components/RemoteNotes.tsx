// Reads the notes of another computer while it is on. Nothing is stored here and nothing can be changed.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Database, FileText, Folder, X } from 'lucide-react';
import type { NoteNode } from '../lib/workspace';
import type { DatabasePageResult } from '../lib/database';
import type { SyncDevice } from '../lib/features-sync';
import { formatValue } from '../../host/notes/database-values.mjs';
import { MarkdownContent } from './MarkdownContent';
import { useOutsideEscape } from './notes/blocks/escape';

type Shown = { id: string; label: string; content?: string; database?: DatabasePageResult };
const flat = (items: NoteNode[], depth = 0): { item: NoteNode; depth: number }[] => items.flatMap(item => item.presentation?.template ? [] : [{ item, depth }, ...flat(item.children || [], depth + 1)]);
export function RemoteNotes({ device, call, close }: { device: SyncDevice; call: (action: string, value?: Record<string, unknown>) => Promise<unknown>; close: () => void }) {
  const [items, setItems] = useState<NoteNode[] | null>(null), [workspace, setWorkspace] = useState('main'), [workspaces, setWorkspaces] = useState<{ id: string; name: string }[]>([]), [query, setQuery] = useState(''), [page, setPage] = useState<Shown | null>(null), [loading, setLoading] = useState(''), [error, setError] = useState(''), dialog = useRef<HTMLDivElement>(null), wanted = useRef('');
  useEffect(() => { const back = document.activeElement as HTMLElement | null; dialog.current?.querySelector('input')?.focus(); return () => back?.focus?.(); }, []);
  useEffect(() => { let live = true; setItems(null); setPage(null); setError(''); wanted.current = ''; void call('syncBrowse', { hostId: device.id, workspace }).then(value => { if (!live) return; const found = value as { items: NoteNode[]; workspaces: { id: string; name: string }[] }; setItems(found.items); setWorkspaces(found.workspaces); }).catch(failure => { if (live) setError(failure.message || String(failure)); }); return () => { live = false; }; }, [device.id, call, workspace]);
  const list = useMemo(() => { const all = flat(items || []), text = query.trim().toLocaleLowerCase(); return (text ? all.filter(entry => entry.item.label.toLocaleLowerCase().includes(text)).map(entry => ({ ...entry, depth: 0 })) : all).slice(0, 2000); }, [items, query]);
  const open = async (item: NoteNode) => {
    if (item.kind === 'folder') return; wanted.current = item.id; setLoading(item.id); setError('');
    try { const shown: Shown = item.kind === 'database' ? { id: item.id, label: item.label, database: await call('syncDatabase', { hostId: device.id, workspace, id: item.id }) as DatabasePageResult } : { id: item.id, label: item.label, content: (await call('syncOpen', { hostId: device.id, workspace, id: item.id }) as { content: string }).content }; if (wanted.current === item.id) setPage(shown); }
    catch (failure) { if (wanted.current === item.id) setError(failure instanceof Error ? failure.message : String(failure)); } finally { if (wanted.current === item.id) setLoading(''); }
  };
  const database = page?.database, columns = database?.database.properties.filter(property => property.type !== 'button').slice(0, 12) || [];
  useOutsideEscape(dialog, close);
  return createPortal(<div className="remoteNotesBackdrop" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}><div ref={dialog} className="remoteNotes" role="dialog" aria-modal="true" aria-label={`Notes on ${device.name}`} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
    <header><strong>Notes on {device.name}</strong><small>Read only, nothing is stored here</small><button type="button" aria-label="Close" onClick={close}><X size={16} aria-hidden="true" /></button></header>
    <div className="remoteNotesBody"><nav aria-label="Pages">{workspaces.length > 1 && <select aria-label="Workspace" value={workspace} onChange={event => setWorkspace(event.target.value)}>{workspaces.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}<input type="search" value={query} placeholder="Find a page" aria-label="Find a page" onChange={event => setQuery(event.target.value)} />
      {!items && !error && <p role="status">Loading pages…</p>}{items && !list.length && <p>{query ? 'No page has this in its title.' : 'There are no pages.'}</p>}
      <ul>{list.map(({ item, depth }) => <li key={item.id}><button type="button" disabled={item.kind === 'folder'} aria-current={page?.id === item.id || undefined} style={{ paddingLeft: 8 + Math.min(depth, 8) * 14 }} onClick={() => void open(item)}>{item.presentation?.iconText ? <i aria-hidden="true">{item.presentation.iconText}</i> : item.kind === 'database' ? <Database size={14} aria-hidden="true" /> : item.kind === 'folder' ? <Folder size={14} aria-hidden="true" /> : <FileText size={14} aria-hidden="true" />}<span>{item.label}</span></button></li>)}</ul></nav>
      <article aria-busy={Boolean(loading)}>{error && <p className="syncProblem" role="alert">{error}</p>}{!page && !error && <p className="syncHint">Choose a page.</p>}
        {page && <><h2>{page.label}</h2>{page.content !== undefined && (page.content.trim() ? <MarkdownContent content={page.content} /> : <p className="syncHint">This page is empty.</p>)}
          {database && <div className="remoteNotesTable"><table><thead><tr>{columns.map(property => <th key={property.id} scope="col">{property.name}</th>)}</tr></thead><tbody>{database.rows.map(row => <tr key={row.id}>{columns.map(property => <td key={property.id}>{formatValue(property, row.values[property.id])}</td>)}</tr>)}</tbody></table>{database.total > database.rows.length && <p className="syncHint">The first {database.rows.length} of {database.total} rows</p>}</div>}</>}</article></div>
  </div></div>, document.body);
}
