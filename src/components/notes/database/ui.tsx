// Popovers, menus and small controls of the database interface. All reachable by keyboard, all in the app's own look.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode, SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import type { FieldTarget } from '../../../lib/features-drafts';
import { useFieldDraft } from './fieldDraft';
import { onFlush } from '../../../lib/pending-edits';
import { Check, ChevronDown, ChevronLeft, ChevronRight, GripVertical, X } from 'lucide-react';
import { reorder, side, startDrag } from './drag';
import { useOutsideEscape } from '../blocks/escape';

export type Anchor = { left: number; top: number; right: number; bottom: number };
export const anchorOf = (event: SyntheticEvent | Element): Anchor => { const { left, top, right, bottom } = ('currentTarget' in event ? event.currentTarget as Element : event).getBoundingClientRect(); return { left, top, right, bottom }; };
export const anchorAt = (x: number, y: number): Anchor => ({ left: x, top: y, right: x, bottom: y });
const Layer = createContext(0);
const focusable = 'button:not(:disabled):not([tabindex="-1"]),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]';
const contain = (event: SyntheticEvent) => event.stopPropagation();

export function Popover({ anchor, close, children, label, className = '', width, beside = false, over = false, role = 'dialog', focus = true, style }: { anchor: Anchor; close: () => void; children: ReactNode; label: string; className?: string; width?: number; beside?: boolean; /** covers the anchor, as cell editors do */ over?: boolean; role?: 'dialog' | 'menu' | 'listbox'; focus?: boolean; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null), layer = useContext(Layer) + 1, before = useRef<Element | null>(document.activeElement);
  const closing = useRef(close); closing.current = close;
  const place = useCallback(() => {
    const element = ref.current; if (!element) return; const { width: w, height: h } = element.getBoundingClientRect(), gap = over ? 0 : 4;
    let left = beside ? anchor.right + gap : anchor.left, top = beside || over ? anchor.top : anchor.bottom + gap;
    if (beside && left + w > innerWidth - 8) left = anchor.left - w - gap;
    if (!beside && !over && top + h > innerHeight - 8 && anchor.top - h - gap > 8) top = anchor.top - h - gap;
    element.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`; element.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`;
  }, [anchor.left, anchor.top, anchor.right, anchor.bottom, beside, over]);
  useLayoutEffect(() => { place(); const observer = new ResizeObserver(place); if (ref.current) observer.observe(ref.current); return () => observer.disconnect(); }, [place]);
  useEffect(() => {
    if (focus && !ref.current?.contains(document.activeElement)) (ref.current?.querySelector<HTMLElement>('[data-autofocus]') || ref.current?.querySelector<HTMLElement>(focusable) || ref.current)?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => { const target = event.target as Element | null, other = Number(target?.closest?.('[data-db-layer]')?.getAttribute('data-db-layer') || 0); if (!ref.current?.contains(target) && other <= layer) closing.current(); };
    const resize = () => place(); document.addEventListener('pointerdown', outside, true); window.addEventListener('resize', resize);
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('resize', resize); const element = before.current as HTMLElement | null; if (focus && element?.isConnected && (!document.activeElement || document.activeElement === document.body)) element.focus({ preventScroll: true }); };
  }, []);
  useOutsideEscape(ref, close, focus);
  // React events bubble through the portal; nothing in here concerns the table or the editor below.
  return createPortal(<Layer.Provider value={layer}><div ref={ref} role={role} aria-label={label} data-db-layer={layer} tabIndex={-1} className={`dbPopover dbTheme ${className}`} style={{ left: anchor.left, top: anchor.bottom, width, zIndex: 300 + layer, ...style }}
    onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); close(); } else if (role === 'menu' || role === 'listbox') arrows(event); }}
    onPointerDown={contain} onMouseDown={contain} onClick={contain} onDoubleClick={contain} onContextMenu={contain} onCopy={contain} onCut={contain} onPaste={contain} onWheel={contain}>{children}</div></Layer.Provider>, document.body);
}
/** Arrow keys walk through the entries; the search field keeps its caret keys. */
export function arrows(event: KeyboardEvent<HTMLElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return; const field = document.activeElement?.matches('input:not([type=checkbox]),textarea'); if (field && ['Home', 'End'].includes(event.key)) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-item]:not(:disabled)')]; if (!items.length) return; event.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement), next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : event.key === 'ArrowDown' ? (at + 1) % items.length : (at <= 0 ? items.length : at) - 1;
  items[next].focus();
}

export type MenuItem = { label: string; icon?: ReactNode; hint?: ReactNode; keys?: string; checked?: boolean; danger?: boolean; disabled?: boolean; section?: string; line?: boolean; keepOpen?: boolean; run?: () => void; panel?: (close: () => void) => ReactNode; keywords?: string } | false | null | undefined;
export function Menu({ anchor, close, items, label, search, width = 232, beside, header, empty = 'Nothing found', create }: { anchor: Anchor; close: () => void; items: MenuItem[]; label: string; search?: string; width?: number; beside?: boolean; header?: ReactNode; empty?: string; create?: (text: string) => MenuItem }) {
  const [text, setText] = useState(''), [open, setOpen] = useState<{ index: number; anchor: Anchor } | null>(null), needle = text.trim().toLocaleLowerCase();
  const shown = items.filter((item): item is Exclude<MenuItem, false | null | undefined> => Boolean(item)).filter(item => !needle || `${item.label} ${item.keywords || ''}`.toLocaleLowerCase().includes(needle)), extra = needle && create ? create(text.trim()) : null, all = extra ? [...shown, extra] : shown;
  const choose = (item: Exclude<MenuItem, false | null | undefined>, index: number, element: Element) => { if (item.panel) { setOpen({ index, anchor: anchorOf(element) }); return; } if (!item.keepOpen) close(); item.run?.(); };
  return <Popover anchor={anchor} close={close} label={label} role="menu" className="dbMenu" width={width} beside={beside}>
    {header}{search && <input data-autofocus className="dbMenuSearch" aria-label={search} placeholder={search} value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && all[0]) { event.preventDefault(); const first = event.currentTarget.closest('.dbMenu')?.querySelector('[data-item]'); if (first) choose(all[0], 0, first); } }}/>}
    <div className="dbMenuList">{all.map((item, index) => <div key={index} role="presentation">{item.section && <div className="dbMenuSection">{item.section}</div>}{item.line && index > 0 && <hr/>}
      <button type="button" data-item role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={item.checked} aria-haspopup={item.panel ? 'menu' : undefined} aria-expanded={item.panel ? open?.index === index : undefined} aria-label={item.label} disabled={item.disabled} className={item.danger ? 'danger' : undefined} onClick={event => choose(item, index, event.currentTarget)} onKeyDown={event => { if (event.key !== 'ArrowRight') return; const own = event.currentTarget.querySelector<HTMLElement>('[role=button]'); if (item.panel) { event.preventDefault(); choose(item, index, event.currentTarget); } else if (own) { event.preventDefault(); own.click(); } /* the actions of an entry, such as those of a template */ }}>
        {item.icon && <span className="dbMenuIcon">{item.icon}</span>}<span className="dbMenuLabel">{item.label}</span>{item.hint && <span className="dbMenuHint">{item.hint}</span>}{item.keys && <kbd>{item.keys}</kbd>}{item.checked && <Check size={14}/>}{item.panel && <ChevronRight size={14} className="dbMenuMore"/>}</button>
      {open?.index === index && item.panel?.(() => { setOpen(null); close(); })}</div>)}{!all.length && <p className="dbMenuEmpty">{empty}</p>}</div>
  </Popover>;
}

export type Choice = { value: string; label: string; icon?: ReactNode; hint?: string; section?: string };
/** A drop-down list. Its button carries the accessible name of the field. */
export function Pick({ label, value, options, change, disabled, placeholder = 'Choose…', className = '', width, compact }: { label: string; value?: string; options: Choice[]; change: (value: string) => void; disabled?: boolean; placeholder?: string; className?: string; width?: number; compact?: boolean }) {
  const [anchor, setAnchor] = useState<Anchor | null>(null), current = options.find(option => option.value === value);
  return <><button type="button" className={`dbPick ${className}`} data-compact={compact || undefined} aria-label={label} aria-haspopup="listbox" aria-expanded={Boolean(anchor)} disabled={disabled} data-value={value || ''} onClick={event => setAnchor(anchor ? null : anchorOf(event))} onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); setAnchor(anchorOf(event)); } }}>{current?.icon}<span>{current?.label || placeholder}</span><ChevronDown size={13}/></button>
    {anchor && <Menu label={label} anchor={anchor} close={() => setAnchor(null)} width={width || Math.max(170, anchor.right - anchor.left)} search={options.length > 9 ? 'Search…' : undefined} items={options.map(option => ({ label: option.label, icon: option.icon, hint: option.hint, section: option.section, checked: option.value === value, run: () => change(option.value) }))}/>}</>;
}
export function Switch({ label, checked, change, disabled, hint }: { label: string; checked: boolean; change: (value: boolean) => void; disabled?: boolean; hint?: string }) {
  return <button type="button" role="switch" className="dbSwitch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => change(!checked)}><span>{label}{hint && <small>{hint}</small>}</span><i aria-hidden/></button>;
}
export function Field({ label, children, stacked }: { label: string; children: ReactNode; stacked?: boolean }) { return <div className="dbField" data-stacked={stacked || undefined}><span>{label}</span><div>{children}</div></div>; }
/** A text field that reports when it is left or Enter is pressed. */
export function TextInput({ address, label, value, save, placeholder, multiline, autoFocus, disabled, type = 'text', className }: { address?: { id: string; target: FieldTarget }; label: string; value: string; save: (value: string) => void; placeholder?: string; multiline?: boolean; autoFocus?: boolean; disabled?: boolean; type?: string; className?: string }) {
  const journal = useFieldDraft(), change = (text: string) => { setDraft(text); journal.keep(label, value, text, address); };
  const [draft, setDraft] = useState(value), latest = useRef({ draft, value, save }); latest.current = { draft, value, save };
  useEffect(() => setDraft(value), [value]);
  const commit = () => { const now = latest.current; if (now.draft !== now.value) now.save(now.draft); journal.saved(); };
  useEffect(() => () => commit(), []);
  useEffect(() => onFlush(commit), []);
  const props = { 'aria-label': label, placeholder, disabled, className, value: draft, autoFocus, ...(autoFocus ? { 'data-autofocus': true } : {}), onBlur: commit };
  return multiline ? <textarea {...props} rows={3} onChange={event => change(event.target.value)}/> : <input {...props} type={type} onChange={event => change(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); commit(); } }}/>;
}
export function NumberInput({ label, value, save, min, max, step = 'any', placeholder }: { label: string; value?: number; save: (value: number | undefined) => void; min?: number; max?: number; step?: number | 'any'; placeholder?: string }) {
  const clamp = (value: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value));
  return <TextInput label={label} type="number" placeholder={placeholder} value={value === undefined ? '' : String(value)} save={text => save(text === '' || !Number.isFinite(Number(text)) ? undefined : clamp(step === 1 ? Math.round(Number(text)) : Number(text)))}/>;
}
/** Rows that can be moved with the pointer or, on the handle, with the arrow keys. */
export function SortableList<T>({ items, id, label, change, children, disabled, className = '' }: { items: T[]; id: (item: T) => string; label: (item: T) => string; change: (items: T[]) => void; children: (item: T, index: number) => ReactNode; disabled?: boolean; className?: string }) {
  const scope = useId(), [hint, setHint] = useState<{ id: string; after: boolean } | null>(null);
  return <div className={`dbSortable ${className}`} role="list">{items.map((item, index) => { const key = id(item);
    const target = (point: { x: number; y: number; over: Element | null }) => { const row = point.over?.closest(`[data-sort-scope="${CSS.escape(scope)}"]`); return row ? { id: row.getAttribute('data-sort-id')!, after: side(row, point, 'y') } : null; };
    return <div key={key} role="listitem" className="dbSortRow" data-sort-scope={scope} data-sort-id={key} data-drop={hint?.id === key ? hint.after ? 'after' : 'before' : undefined}>
      {!disabled && <button type="button" className="dbHandle" aria-label={`Move ${label(item)}`} title="Drag to move, or use the arrow keys" onPointerDown={event => startDrag(event, { ghost: () => label(item), move: point => setHint(target(point)), end: () => setHint(null), drop: point => { const to = target(point); if (to) change(reorder(items, index, items.findIndex(value => id(value) === to.id), to.after)); } })} onKeyDown={event => { const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0; if (!step) return; event.preventDefault(); event.stopPropagation(); if (items[index + step]) change(reorder(items, index, index + step, step > 0)); }}><GripVertical size={13}/></button>}
      {children(item, index)}</div>; })}</div>;
}
export function PanelHeader({ title, back, close, children }: { title: string; back?: () => void; close?: () => void; children?: ReactNode }) {
  return <header className="dbPanelHeader">{back && <button type="button" aria-label="Back" onClick={back}><ChevronLeft size={16}/></button>}<strong>{title}</strong>{children}{close && <button type="button" aria-label={`Close ${title.toLowerCase()}`} onClick={close}><X size={16}/></button>}</header>;
}
export function Dialog({ label, close, children, className = '', wide }: { label: string; close: () => void; children: ReactNode; className?: string; wide?: boolean }) {
  const layer = useContext(Layer) + 1, ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const before = document.activeElement as HTMLElement | null; if (!ref.current?.contains(document.activeElement)) (ref.current?.querySelector<HTMLElement>('[data-autofocus]') || ref.current)?.focus({ preventScroll: true }); return () => { if (before?.isConnected) before.focus({ preventScroll: true }); }; }, []);
  useOutsideEscape(ref, close);
  return createPortal(<Layer.Provider value={layer}><div className="dbShade dbTheme" data-db-layer={layer} style={{ zIndex: 300 + layer }} onPointerDown={event => { event.stopPropagation(); if (event.target === event.currentTarget) close(); }} onClick={contain} onMouseDown={contain} onPaste={contain} onCopy={contain} onCut={contain} onContextMenu={contain} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); close(); } }}>
    <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={`dbDialog ${className}`} data-wide={wide || undefined}>{children}</div></div></Layer.Provider>, document.body);
}
export function Confirm({ message, action = 'Delete', cancel = 'Cancel', danger = true, run, close }: { message: string; action?: string; cancel?: string; danger?: boolean; run: () => void; close: () => void }) {
  return <Dialog label={message} close={close} className="dbConfirm"><p>{message}</p><footer><button type="button" onClick={close}>{cancel}</button><button type="button" data-autofocus className={danger ? 'dbDanger' : 'dbPrimary'} onClick={() => { close(); run(); }}>{action}</button></footer></Dialog>;
}
