import { useEffect, useRef, useState } from 'react';
import { Database, FileText, Folder, Search } from 'lucide-react';
import type { PageEntry } from './ai';

export const PageIcon = ({ entry, size = 14 }: { entry?: Pick<PageEntry, 'kind' | 'icon'>; size?: number }) => entry?.icon ? <span className="aiPageEmoji" aria-hidden="true">{entry.icon}</span> : entry?.kind === 'database' ? <Database size={size} aria-hidden="true" /> : entry?.kind === 'folder' ? <Folder size={size} aria-hidden="true" /> : <FileText size={size} aria-hidden="true" />;

/** Searchable list of pages. `chosen` shows checkboxes for several, without it one choice closes the list. */
export function PagePicker({ entries, chosen, choose, close, kinds, label = 'Choose pages', autoFocus = true }: { entries: PageEntry[]; chosen?: string[]; choose: (entry: PageEntry) => void; close?: () => void; kinds?: PageEntry['kind'][]; label?: string; autoFocus?: boolean }) {
  const [query, setQuery] = useState(''), [active, setActive] = useState(0), list = useRef<HTMLDivElement>(null);
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const found = entries.filter(entry => (!kinds || kinds.includes(entry.kind)) && words.every(word => `${entry.path} ${entry.title}`.toLocaleLowerCase().includes(word))).slice(0, 200);
  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active]);
  return <div className="aiPicker" role="group" aria-label={label} onKeyDown={event => {
    if (event.key === 'Escape' && close) { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive(value => Math.max(0, Math.min(found.length - 1, value + (event.key === 'ArrowDown' ? 1 : -1)))); }
    if (event.key === 'Enter' && found[active]) { event.preventDefault(); choose(found[active]); }
  }}>
    <label className="aiPickerSearch"><Search size={13} /><input autoFocus={autoFocus} type="text" role="combobox" aria-expanded="true" aria-controls="ai-page-list" aria-label="Search pages" placeholder="Search pages" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div ref={list} id="ai-page-list" className="aiPickerList" role="listbox" aria-label={label} aria-multiselectable={Boolean(chosen)}>{found.map((entry, index) => <button type="button" key={entry.id} role="option" tabIndex={-1} aria-selected={chosen ? chosen.includes(entry.id) : index === active} data-active={index === active || undefined} style={{ paddingLeft: 8 + (words.length ? 0 : Math.min(6, entry.depth) * 12) }} onMouseEnter={() => setActive(index)} onClick={() => choose(entry)}>
      {chosen && <input type="checkbox" tabIndex={-1} readOnly checked={chosen.includes(entry.id)} aria-hidden="true" />}<PageIcon entry={entry} /><span>{entry.title}</span>{words.length > 0 && entry.path && <small>{entry.path}</small>}
    </button>)}{!found.length && <p>No page found.</p>}</div>
  </div>;
}

/** "All pages" or a list. Used for agents and connections. */
export function PageScope({ entries, value, change, name }: { entries: PageEntry[]; value: 'all' | string[]; change: (value: 'all' | string[]) => void; name: string }) {
  const chosen = value === 'all' ? [] : value, titles = new Map(entries.map(entry => [entry.id, entry.title]));
  return <fieldset className="aiScope"><legend>Pages</legend>
    <label><input type="radio" name={name} checked={value !== 'all'} onChange={() => change(chosen)} />Only these pages, with everything below them</label>
    {value !== 'all' && <><PagePicker entries={entries} chosen={chosen} autoFocus={false} choose={entry => change(chosen.includes(entry.id) ? chosen.filter(id => id !== entry.id) : [...chosen, entry.id])} /><small role="status">{chosen.length ? chosen.map(id => titles.get(id) || 'Deleted page').join(', ') : 'No page chosen yet.'}</small></>}
    <label><input type="radio" name={name} checked={value === 'all'} onChange={() => change('all')} />All pages</label>
  </fieldset>;
}
