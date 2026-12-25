import { useEffect, useRef, useState } from 'react';
import { ChevronRight, MoreHorizontal, Plus } from 'lucide-react';
import type { NoteNode } from '../../lib/workspace';
import type { DatabaseView } from '../../lib/database';
import { PageIcon } from './PageIcon';
import { lookOf, shownNodes } from './workspace/data';
import { viewIcon } from './workspace/view-icon';

export const treeType = 'application/localflow-page', LIMIT = 150, storageKey = 'localflow.notes.expanded';
// Open branches are remembered, so the sidebar looks the same after a restart.
let expandedStore: Set<string> | null = null; const readExpanded = () => { if (!expandedStore) { try { expandedStore = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch { expandedStore = new Set(); } } return expandedStore; };
export function expandInTree(ids: string[]) { const next = readExpanded(); ids.forEach(id => next.add(id)); window.dispatchEvent(new CustomEvent('localflow-tree-expand', { detail: ids })); }
const remember = (value: Set<string>) => { expandedStore = new Set(value); try { localStorage.setItem(storageKey, JSON.stringify([...value].slice(-3000))); } catch { /* The tree works without it. */ } };
const orders = { edited: (a: NoteNode, b: NoteNode) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')), created: (a: NoteNode, b: NoteNode) => String(b.createdAt || b.updatedAt || '').localeCompare(String(a.createdAt || a.updatedAt || '')), title: (a: NoteNode, b: NoteNode) => a.label.localeCompare(b.label, undefined, { numeric: true }) };
export const sortNodes = (items: NoteNode[], sort?: keyof typeof orders) => sort ? [...items].sort(orders[sort]) : items;

/** Views of a database, read when it is opened in the tree. */
function DatabaseViews({ id, level, selected, open }: { id: string; level: number; selected: string; open: (id: string, newTab?: boolean) => void }) {
  const [views, setViews] = useState<DatabaseView[] | null>(null);
  useEffect(() => { let live = true; const load = () => { void window.localflow.notesDatabasePage({ id, metadataOnly: true }).then(result => { if (live) setViews(result.database.views.filter(view => !view.hidden)); }).catch(() => { if (live) setViews([]); }); }; load(); const off = window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && event.ids?.includes(id)) load(); }); return () => { live = false; off(); }; }, [id]);
  return <>{(views || []).map(view => { const Icon = viewIcon(view.type), ref = `${id}?view=${view.id}`; return <div key={view.id} className="notesPageTreeRow notesTreeView_" role="treeitem" tabIndex={-1} aria-level={level + 1} aria-selected={selected === ref} style={{ paddingLeft: 26 + level * 14 }} onClick={event => open(ref, event.ctrlKey || event.metaKey)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(ref, event.ctrlKey || event.metaKey); } }}><Icon size={14} aria-hidden/><span dir="auto">{view.name}</span></div>; })}</>;
}

export function NotesTree({ items, selected, open, menu, create, move, remove, rename, sort, limit, label = 'Pages', acceptRoot = true, dropRoot }: { items: NoteNode[]; selected: string; open: (id: string, newTab?: boolean) => void; menu: (id: string, x: number, y: number, ids: string[]) => void; create: (id: string) => void; move: (ids: string[], parentId?: string, beforeId?: string) => void; remove?: (ids: string[]) => void; rename?: (id: string) => void; sort?: keyof typeof orders; limit?: number; label?: string; acceptRoot?: boolean; /** drop onto the empty space of the list */ dropRoot?: (ids: string[]) => void }) {
  const [expanded, setExpanded] = useState(readExpanded), [mounted, setMounted] = useState(expanded), [drop, setDrop] = useState(''), [chosen, setChosen] = useState<string[]>([]), [more, setMore] = useState(new Set<string>()), anchor = useRef(''), tree = useRef<HTMLDivElement>(null), hover = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { const grow = (event: Event) => { const ids = (event as CustomEvent<string[]>).detail; setExpanded(before => new Set([...before, ...ids])); setMounted(before => new Set([...before, ...ids])); }; window.addEventListener('localflow-tree-expand', grow); return () => window.removeEventListener('localflow-tree-expand', grow); }, []);
  useEffect(() => { setChosen([]); }, [selected]);
  const toggle = (id: string, value?: boolean) => { setMounted(before => new Set(before).add(id)); setExpanded(before => { const after = new Set(before); if (value ?? !after.has(id)) after.add(id); else after.delete(id); remember(after); return after; }); };
  const rows = () => [...tree.current!.querySelectorAll<HTMLElement>('.notesPageTreeRow')].filter(row => !row.closest('[inert]')), idsOf = (from: string, to: string) => { const list = rows().map(row => row.dataset.id).filter((id): id is string => Boolean(id)), a = list.indexOf(from), b = list.indexOf(to); return a < 0 || b < 0 ? [to] : list.slice(Math.min(a, b), Math.max(a, b) + 1); };
  const activate = (item: NoteNode, newTab = false) => { anchor.current = item.id; setChosen([]); if (item.kind === 'folder' && !newTab) toggle(item.id); open(item.id, newTab); };
  const group = (id: string) => chosen.includes(id) ? chosen : [id];
  const zone = (event: React.DragEvent<HTMLElement>, item: NoteNode, open: boolean) => { const rect = event.currentTarget.getBoundingClientRect(), at = (event.clientY - rect.top) / rect.height; return at < .27 ? 'before' : at > .73 && !open ? 'after' : 'inside'; };
  const children = (list: NoteNode[], level: number, parentId?: string) => { const shown = sortNodes(shownNodes(list), sort), max = level === 0 && limit ? limit : LIMIT, all = more.has(parentId || ''); return <>{(all ? shown : shown.slice(0, max)).map((item, at) => row(item, level, parentId, shown[at + 1]?.id))}{!all && shown.length > max && <button type="button" className="notesTreeMore" style={{ paddingLeft: 26 + level * 14 }} onClick={() => setMore(before => new Set(before).add(parentId || ''))}>{shown.length - max} more</button>}</>; };
  const row = (item: NoteNode, level: number, parentId?: string, nextId?: string) => {
    const views = item.kind === 'database', inside = views || shownNodes(item.children || []).length > 0, isOpen = expanded.has(item.id);
    return <div key={item.id} role="none">
      <div className="notesPageTreeRow" role="treeitem" tabIndex={selected.split(/[?#]/)[0] === item.id || (!level && item === items[0]) ? 0 : -1} data-id={item.id} aria-level={level + 1} aria-selected={selected.split(/[?#]/)[0] === item.id} data-chosen={chosen.includes(item.id) || undefined} aria-expanded={inside ? isOpen : undefined} data-drop={drop.startsWith(`${item.id}:`) ? drop.split(':').at(-1) : undefined} style={{ paddingLeft: 8 + level * 14 }} draggable
        onDragStart={event => { event.stopPropagation(); event.dataTransfer.effectAllowed = 'copyMove'; event.dataTransfer.setData(treeType, JSON.stringify(group(item.id))); event.dataTransfer.setData('text/plain', `localflow-note://${item.id}`); }}
        onDragOver={event => { if (!event.dataTransfer.types.includes(treeType)) return; event.preventDefault(); event.stopPropagation(); const next = `${item.id}:${zone(event, item, inside && isOpen)}`; if (next !== drop) { setDrop(next); clearTimeout(hover.current); if (next.endsWith(':inside') && inside && !isOpen) hover.current = setTimeout(() => toggle(item.id, true), 700); } }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) { setDrop(''); clearTimeout(hover.current); } }}
        onDrop={event => { const data = event.dataTransfer.getData(treeType); if (!data) return; event.preventDefault(); event.stopPropagation(); clearTimeout(hover.current); const ids = (JSON.parse(data) as string[]).filter(id => id !== item.id), place = drop.split(':').at(-1); setDrop(''); if (!ids.length) return; if (place === 'before') move(ids, parentId, item.id); else if (place === 'after') move(ids, parentId, nextId); else { move(ids, item.id); toggle(item.id, true); } }} onDragEnd={() => setDrop('')}
        onClick={event => { if (event.shiftKey && !event.metaKey && !event.ctrlKey) { event.preventDefault(); setChosen(idsOf(anchor.current || selected || item.id, item.id)); return; } activate(item, event.ctrlKey || event.metaKey); }} onAuxClick={event => { if (event.button === 1) open(item.id, true); }}
        onContextMenu={event => { event.preventDefault(); menu(item.id, event.clientX, event.clientY, group(item.id)); }}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return; const list = rows(), at = list.indexOf(event.currentTarget);
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(item, event.ctrlKey || event.metaKey); }
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); const next = list[at + (event.key === 'ArrowDown' ? 1 : -1)]; next?.focus(); if (event.shiftKey && next?.dataset.id) setChosen(idsOf(anchor.current || item.id, next.dataset.id)); else if (next?.dataset.id) { anchor.current = next.dataset.id; setChosen([]); } }
          else if (event.key === 'ArrowRight') { event.preventDefault(); if (inside && !isOpen) toggle(item.id, true); else list[at + 1]?.focus(); } else if (event.key === 'ArrowLeft') { event.preventDefault(); if (isOpen && inside) toggle(item.id, false); else if (parentId) tree.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(parentId)}"]`)?.focus(); }
          else if (event.key === 'Home') { event.preventDefault(); list[0]?.focus(); } else if (event.key === 'End') { event.preventDefault(); list.at(-1)?.focus(); } else if (event.key === 'F2' && rename) { event.preventDefault(); rename(item.id); } else if ((event.key === 'Delete' || event.key === 'Backspace') && remove) { event.preventDefault(); remove(group(item.id)); }
          else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); menu(item.id, rect.right, rect.top, group(item.id)); }
        }}>
        <button type="button" tabIndex={-1} className="notesTreeExpand" aria-label={`Expand ${item.label}`} onClick={event => { event.stopPropagation(); toggle(item.id); }} style={{ visibility: inside ? undefined : 'hidden' }}><ChevronRight size={12} style={{ transform: isOpen ? 'rotate(90deg)' : undefined }}/></button>
        <PageIcon value={lookOf(item)} kind={item.kind} size={15}/><span dir="auto">{item.label}</span>
        <button type="button" tabIndex={-1} className="notesTreeReveal" aria-label={`Actions for ${item.label}`} onClick={event => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); menu(item.id, rect.right, rect.bottom, group(item.id)); }}><MoreHorizontal size={14}/></button>
        <button type="button" tabIndex={-1} className="notesTreeReveal" aria-label={`Add inside ${item.label}`} onClick={event => { event.stopPropagation(); toggle(item.id, true); create(item.id); }}><Plus size={14}/></button>
      </div>
      {(isOpen || mounted.has(item.id)) && inside ? <div className="notesTreeChildren" role="group" data-open={isOpen} inert={!isOpen}
        onTransitionEnd={event => { if (event.target === event.currentTarget && event.propertyName === 'height' && !expanded.has(item.id)) setMounted(before => { const after = new Set(before); after.delete(item.id); return after; }); }}>{views ? <DatabaseViews id={item.id} level={level + 1} selected={selected} open={open}/> : children(item.children || [], level + 1, item.id)}</div> : null}
    </div>;
  };
  return <div ref={tree} className="notesTreeView notesPageTree" role="tree" aria-label={label} aria-multiselectable onDragOver={event => { if (acceptRoot && event.dataTransfer.types.includes(treeType)) event.preventDefault(); }} onDrop={event => { const data = event.dataTransfer.getData(treeType); if (!acceptRoot || !data) return; event.preventDefault(); event.stopPropagation(); setDrop(''); (dropRoot || (ids => move(ids)))(JSON.parse(data)); }}>{children(items, 0)}</div>;
}
