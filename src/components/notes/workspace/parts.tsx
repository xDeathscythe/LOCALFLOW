import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useOutsideEscape } from '../blocks/escape';
import { Search, X } from 'lucide-react';
import type { NoteNode } from '../../../lib/workspace';
import { PageIcon } from '../PageIcon';
import { foldText } from '../blocks/pages';
import { errorText, showToast, flatNodes, lookOf, trailOf, type Toast } from './data';

export function Dialog({ label, close, children, wide, busy, className = '' }: { label: string; close: () => void; children: ReactNode; wide?: boolean; busy?: boolean; className?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { const before = document.activeElement as HTMLElement | null; requestAnimationFrame(() => { if (panel.current && !panel.current.contains(document.activeElement)) (panel.current.querySelector<HTMLElement>('[autofocus],input,select,button:not(.notesDialogClose)') || panel.current).focus(); }); return () => { if (before?.isConnected) before.focus({ preventScroll: true }); }; }, []);
  useOutsideEscape(panel, close, !busy);
  // Tab stays inside while the dialog is open.
  const trap = (event: React.KeyboardEvent) => { if (event.key === 'Escape' && !busy) { event.stopPropagation(); close(); } if (event.key !== 'Tab') return; const list = [...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,a[href],[tabindex="0"]')].filter(item => item.offsetParent); if (!list.length) return; const edge = event.shiftKey ? list[0] : list.at(-1)!; if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? list.at(-1)! : list[0]).focus(); } };
  return createPortal(<div className="notesDialogBackdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) close(); }}><div ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={`notesPageDialog ${wide ? 'wsWideDialog' : ''} ${className}`} onKeyDown={trap}>
    <button type="button" className="notesDialogClose" aria-label="Close dialog" disabled={busy} onClick={close}><X size={16}/></button><h3>{label}</h3>{children}</div></div>, document.body);
}

/** Choose one page by typing. `blocked` are pages that cannot be the answer. */
export function PagePicker({ items, label, close, choose, blocked = [], root, kinds, placeholder = 'Search pages…', footer }: { items: NoteNode[]; label: string; close: () => void; choose: (id?: string) => void; blocked?: string[]; /** offers the top level */ root?: string; kinds?: NoteNode['kind'][]; placeholder?: string; footer?: ReactNode }) {
  const [query, setQuery] = useState(''), [active, setActive] = useState(0), list = useRef<HTMLDivElement>(null);
  const all = useMemo(() => { const inside = new Set(blocked.flatMap(id => flatNodes(items.length ? [trailOf(items, id).at(-1)!].filter(Boolean) : [])).map(item => item.id)); return flatNodes(items).filter(item => !inside.has(item.id) && !item.presentation?.template && !item.presentation?.archived && (!kinds || kinds.includes(item.kind))); }, [items, blocked.join()]);
  const found = useMemo(() => { const needle = foldText(query.trim()), rank = (item: NoteNode) => { const title = foldText(item.label), at = title.indexOf(needle); return at < 0 ? -1 : title === needle ? 3 : at === 0 ? 2 : 1; }; return (needle ? all.map(item => ({ item, rank: rank(item) })).filter(entry => entry.rank > 0).sort((a, b) => b.rank - a.rank || String(b.item.updatedAt).localeCompare(String(a.item.updatedAt))).map(entry => entry.item) : [...all].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))).slice(0, 60); }, [all, query]);
  const options: (NoteNode | null)[] = root && !query.trim() ? [null, ...found] : found; const pick = (item: NoteNode | null | undefined) => { if (item !== undefined) choose(item?.id); };
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active]);
  return <Dialog label={label} close={close} className="wsPicker">
    <label className="wsSearchField"><Search size={15}/><input autoFocus role="combobox" aria-expanded aria-controls="ws-picker-list" aria-label={placeholder} placeholder={placeholder} value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive(at => Math.max(0, Math.min(options.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))); } if (event.key === 'Enter') { event.preventDefault(); pick(options[active]); } }}/></label>
    <div ref={list} id="ws-picker-list" className="wsOptions" role="listbox" aria-label={label}>{options.map((item, at) => <button key={item?.id || 'root'} type="button" role="option" aria-selected={at === active} onMouseMove={() => setActive(at)} onClick={() => pick(item)}>{item ? <PageIcon value={lookOf(item)} kind={item.kind}/> : <span className="wsRootMark">⌂</span>}<span><strong dir="auto">{item ? item.label : root}</strong>{item && <small>{trailOf(items, item.id).slice(0, -1).map(parent => parent.label).join(' / ')}</small>}</span></button>)}</div>
    {!options.length && <p className="wsEmpty">No page has this title.</p>}{footer}
  </Dialog>;
}

export function Toasts() {
  const [toast, setToast] = useState<(Toast & { key: number }) | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { const show = (event: Event) => { const value = (event as CustomEvent<Toast>).detail; clearTimeout(timer.current); setToast({ ...value, key: Date.now() }); timer.current = setTimeout(() => setToast(null), value.action ? 9000 : 4500); }; window.addEventListener('localflow-notes-toast', show); return () => { window.removeEventListener('localflow-notes-toast', show); clearTimeout(timer.current); }; }, []);
  return toast ? createPortal(<div className="wsToast" role={toast.error ? 'alert' : 'status'} key={toast.key} data-error={toast.error}><span>{toast.text}</span>{toast.action && <button type="button" onClick={() => { setToast(null); void Promise.resolve().then(toast.action!.run).catch(error => showToast({ text: errorText(error), error: true })); }}>{toast.action.label}</button>}<button type="button" aria-label="Dismiss" onClick={() => setToast(null)}><X size={13}/></button></div>, document.body) : null;
}
/** Text with the matching parts marked. */
export function Marked({ text, marks }: { text: string; marks: [number, number][] }) {
  const parts: ReactNode[] = []; let at = 0; marks.forEach(([from, to], index) => { if (from > at) parts.push(text.slice(at, from)); parts.push(<mark key={index}>{text.slice(from, to)}</mark>); at = to; }); parts.push(text.slice(at)); return <>{parts}</>;
}
export function ViewHeading({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) { return <header className="wsHeading"><div><h2>{title}</h2>{note && <p>{note}</p>}</div>{children && <div className="wsHeadingTools">{children}</div>}</header>; }
export const Switch = ({ label, checked, change, disabled, note }: { label: string; checked: boolean; change: (value: boolean) => void; disabled?: boolean; note?: string }) => <label className="wsSwitch"><span>{label}{note && <small>{note}</small>}</span><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={event => change(event.target.checked)}/></label>;
