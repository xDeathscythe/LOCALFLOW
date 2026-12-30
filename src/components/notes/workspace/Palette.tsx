import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, BadgeCheck, Command, CornerDownLeft, FilePlus2, Link, PanelRight, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { NoteNode } from '../../../lib/workspace';
import type { SearchFilters, SearchResult, SearchSort } from '../../../lib/features-workspace';
import { MarkdownContent } from '../../MarkdownContent';
import { PageIcon } from '../PageIcon';
import { foldText } from '../blocks/pages';
import { keyLabel, modKey } from '../blocks/platform';
import { ago, count, errorText, findNode, lookOf, pageLink, trailOf, useWorkspace } from './data';
import { Marked, PagePicker } from './parts';
import { PeopleFilter } from './PeopleFilter';
import { contextCommands } from './context-commands';

export type PaletteCommand = { id: string; label: string; words?: string; icon: ReactNode; keys?: string; run: () => void };
type Entry = { kind: 'page'; result: SearchResult } | { kind: 'command'; command: PaletteCommand; context?: boolean } | { kind: 'create'; label: string };
const day = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const dates: Record<string, [string, number]> = { today: ['Today', 1], week: ['Last 7 days', 7], month: ['Last 30 days', 30], year: ['Last year', 365] };

// The saved Markdown keeps callouts, toggles and columns as HTML lines, which a preview would show as code: they become plain text.
const previewText = (markdown: string) => markdown.split(/^(```[^]*?^```)/m).map((part, at) => at % 2 ? part : part.replace(/^<summary>(.*)<\/summary>$/gm, '**$1**').replace(/^[ \t]*<\/?(?:aside|details|div|figure|section|span)\b[^>\n]*>[ \t]*$/gm, '')).join('');
/** Search over every page, and every command of Notes. Mod+K or Mod+P. */
export function Palette({ items, commands, within, close, open, create }: { items: NoteNode[]; commands: PaletteCommand[]; /** the open page, for "only in this page" */ within?: string; close: () => void; open: (ref: string, options?: { newTab?: boolean; peek?: 'side' }) => void; create: (label: string) => void }) {
  const workspace = useWorkspace(), [query, setQuery] = useState(''), [filters, setFilters] = useState<SearchFilters>({}), [sort, setSort] = useState<SearchSort>('best'), [when, setWhen] = useState({ field: 'edited' as 'edited' | 'created', range: '', from: '', to: '' }), [tools, setTools] = useState(false), [picking, setPicking] = useState(false);
  const [found, setFound] = useState<{ query: string; results: SearchResult[]; total: number; left: number } | null>(null), [active, setActive] = useState(0), [error, setError] = useState(''), [preview, setPreview] = useState<{ id: string; text: string } | null>(null), list = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const only = query.startsWith('>'), words = foldText(query.replace(/^>/, '').trim()), context = useMemo(contextCommands, []);
  const range = useMemo<SearchFilters>(() => { const from = when.range === 'custom' ? when.from && new Date(`${when.from}T00:00`).toISOString() : when.range && day(dates[when.range][1]), to = when.range === 'custom' && when.to ? new Date(`${when.to}T23:59:59`).toISOString() : ''; return { ...(from ? { [`${when.field}From`]: from } : {}), ...(to ? { [`${when.field}To`]: to } : {}) }; }, [when]);
  const narrowed = Boolean(Object.values(filters).some(value => Array.isArray(value) ? value.length : value) || when.range || sort !== 'best');
  const recent = useMemo<SearchResult[]>(() => workspace.recents.slice(0, 12).flatMap(entry => { const node = findNode(items, entry.id); return node ? [{ id: node.id, kind: node.kind, title: node.label, titleMarks: [], path: trailOf(items, node.id).slice(0, -1).map(({ id, label }) => ({ id, label })), snippet: '', marks: [], updatedAt: node.updatedAt, ...lookOf(node) }] : []; }), [workspace.recents, items]);
  const showRecent = !query.trim() && !narrowed && recent.length > 0;
  useEffect(() => {
    if (only || showRecent) { setFound(null); setError(''); return; }
    let live = true, retry: number | undefined;
    const load = () => void window.localflow.notesCall('search', { query, filters: { ...filters, ...range }, sort: query.trim() || sort !== 'best' ? sort : 'edited', limit: 40 }).then(value => {
      if (!live) return;
      setFound({ query, ...value });
      setError('');
      if (value.left) retry = window.setTimeout(load, 250);
    }).catch(failure => { if (live) setError(errorText(failure)); });
    const frame = requestAnimationFrame(load);
    return () => { live = false; cancelAnimationFrame(frame); clearTimeout(retry); };
  }, [query, filters, range, sort, only, showRecent]);
  const entries = useMemo<Entry[]>(() => {
    const matching = words ? commands.filter(command => words.split(/\s+/).every(word => foldText(`${command.label} ${command.words || ''}`).includes(word))) : only ? commands : [];
    // The view in front (the calendar) goes first with its own commands.
    const own: Entry[] = context && !narrowed ? context.commands(query.replace(/^>/, '').trim()).map(command => ({ kind: 'command', command, context: true })) : [];
    if (only) return [...own, ...matching.map(command => ({ kind: 'command' as const, command }))];
    const pages: Entry[] = (showRecent ? recent : found?.results || []).map(result => ({ kind: 'page', result })), title = query.trim();
    // A question goes to Ask AI, which answers with its sources.
    const ask: Entry[] = title && !narrowed ? [{ kind: 'command', command: { id: 'ask-ai', label: `Ask AI: “${title}”`, icon: <Sparkles size={17}/>, run: () => window.dispatchEvent(new CustomEvent('localflow-ask', { detail: { text: title, send: true } })) } }] : [];
    return [...own, ...pages.slice(0, 6), ...(narrowed ? [] : matching.slice(0, 4)).map(command => ({ kind: 'command' as const, command })), ...pages.slice(6), ...(title && !narrowed ? [{ kind: 'create' as const, label: title }] : []), ...ask];
  }, [found, recent, showRecent, commands, words, only, narrowed, query, context]);
  useEffect(() => { setActive(0); }, [query, only]); useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [active, entries]);
  const current = entries[active], shown = current?.kind === 'page' ? current.result : null;
  const previewId = shown?.kind === 'note' ? shown.id : undefined;
  useEffect(() => {
    if (!previewId || innerWidth < 900) { setPreview(null); return; }
    let live = true;
    void window.localflow.notesCall('searchPreviewRead', { id: previewId }).then(text => {
      if (live) setPreview({ id: previewId, text: previewText(text) });
    }).catch(() => { if (live) setPreview(null); });
    return () => { live = false; };
  }, [previewId]);
  const run = (entry: Entry | undefined, event?: { metaKey: boolean; ctrlKey: boolean; altKey: boolean }) => { if (!entry) return; close(); if (entry.kind === 'command') entry.command.run(); else if (entry.kind === 'create') create(entry.label); else open(entry.result.blockId ? `${entry.result.id}#block-${entry.result.blockId}` : entry.result.id, event && modKey(event) ? { newTab: true } : event?.altKey ? { peek: 'side' } : undefined); };
  // Enter right after typing belongs to the words just typed, not to the list still on the screen.
  const waiting = useRef<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean } | null>(null), fresh = only || !query.trim() || found?.query === query;
  useEffect(() => { if (fresh && waiting.current) { const event = waiting.current; waiting.current = null; run(entries[0], event); } }, [fresh, entries]);
  const keys = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive(at => entries.length ? (at + (event.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length : 0); }
    else if (event.key === 'Enter' && (event.target === input.current)) { event.preventDefault(); if (fresh) run(current, event); else waiting.current = { metaKey: event.metaKey, ctrlKey: event.ctrlKey, altKey: event.altKey }; } else if (modKey(event) && event.key.toLowerCase() === 'l' && shown) { event.preventDefault(); event.stopPropagation(); void window.localflow.copyText(pageLink(shown.id)); close(); }
  };
  const toggleKind = (kind: NoteNode['kind']) => setFilters(value => ({ ...value, kind: value.kind?.includes(kind) ? value.kind.filter(item => item !== kind) : [...(value.kind || []), kind] }));
  if (picking) return <PagePicker items={items} label="Search inside a page" close={() => setPicking(false)} choose={id => { setPicking(false); setFilters(value => ({ ...value, in: id })); }}/>;
  return createPortal(<div className="wsPaletteShade" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}><div className="wsPalette" role="dialog" aria-modal="true" aria-label="Search notes" onKeyDown={keys} data-preview={Boolean(preview)}>
    <label className="wsSearchField wsPaletteInput"><Search size={17}/><input ref={input} autoFocus role="combobox" aria-expanded aria-controls="ws-palette-list" aria-activedescendant={current ? `ws-entry-${active}` : undefined} aria-label="Search pages and commands" placeholder="Search pages, or type > for commands" value={query} onChange={event => { waiting.current = null; setQuery(event.target.value); }} spellCheck={false}/><button type="button" aria-label="Filters" aria-expanded={tools} data-on={narrowed || undefined} onClick={() => setTools(!tools)}><SlidersHorizontal size={15}/></button></label>
    {tools && <div className="wsFilters">
      <label><input type="checkbox" checked={Boolean(filters.title)} onChange={event => setFilters({ ...filters, title: event.target.checked || undefined })}/>Title only</label>
      {(['note', 'database', 'folder'] as const).map(kind => <button key={kind} type="button" aria-pressed={Boolean(filters.kind?.includes(kind))} onClick={() => toggleKind(kind)}>{{ note: 'Pages', database: 'Databases', folder: 'Folders' }[kind]}</button>)}
      {within && filters.in !== within && <button type="button" onClick={() => setFilters({ ...filters, in: within })}>In this page</button>}<button type="button" onClick={() => setPicking(true)}>{filters.in ? `In: ${findNode(items, filters.in)?.label || 'page'}` : 'In page…'}</button>{filters.in && <button type="button" onClick={() => setFilters({ ...filters, in: undefined })}>Anywhere</button>}
      <select aria-label="Date" value={when.range} onChange={event => setWhen({ ...when, range: event.target.value })}><option value="">Any date</option>{Object.entries(dates).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}<option value="custom">Dates…</option></select>
      {when.range && <select aria-label="Date of" value={when.field} onChange={event => setWhen({ ...when, field: event.target.value as 'edited' | 'created' })}><option value="edited">Edited</option><option value="created">Created</option></select>}{when.range === 'custom' && <><input type="date" aria-label="From" value={when.from} onChange={event => setWhen({ ...when, from: event.target.value })}/><input type="date" aria-label="To" value={when.to} onChange={event => setWhen({ ...when, to: event.target.value })}/></>}
      <select aria-label="Sort results" value={sort} onChange={event => setSort(event.target.value as SearchSort)}><option value="best">Best match</option><option value="edited">Last edited first</option><option value="edited_old">Oldest edit first</option><option value="created">Newest first</option><option value="created_old">Oldest first</option></select>
      <label><input type="checkbox" checked={Boolean(filters.archived)} onChange={event => setFilters({ ...filters, archived: event.target.checked || undefined })}/>Archived too</label><PeopleFilter value={filters.people} change={people => setFilters({ ...filters, people })}/>{narrowed && <button type="button" onClick={() => { setFilters({}); setSort('best'); setWhen({ field: 'edited', range: '', from: '', to: '' }); }}>Reset</button>}
    </div>}
    <div className="wsPaletteBody"><div ref={list} id="ws-palette-list" className="wsResults" role="listbox" aria-label="Results">
      {entries.map((entry, at) => <Fragment key={entry.kind === 'page' ? entry.result.id : entry.kind === 'command' ? entry.command.id : 'create'}>{entry.kind === 'command' && entry.context && at === 0 && <p className="wsResultsLabel">{context?.label}</p>}{entry.kind === 'page' && !query && !narrowed && !only && entries.findIndex(item => item.kind === 'page') === at && <p className="wsResultsLabel">Recent</p>}<button key={entry.kind === 'page' ? entry.result.id : entry.kind === 'command' ? entry.command.id : 'create'} id={`ws-entry-${at}`} type="button" role="option" aria-selected={at === active} onMouseMove={() => { if (at !== active) setActive(at); }} onClick={event => run(entry, event)}>
        {entry.kind === 'page' ? <><PageIcon value={entry.result} kind={entry.result.kind} size={17}/><span><strong dir="auto"><Marked text={entry.result.title} marks={entry.result.titleMarks}/>{entry.result.verified && <BadgeCheck size={13} aria-label="Verified"/>}{entry.result.archived && <em>Archived</em>}</strong>{(entry.result.path.length > 0 || entry.result.snippet) && <small dir="auto">{entry.result.path.length > 0 && <i>{entry.result.path.map(item => item.label).join(' / ')}</i>}{entry.result.snippet && query && <Marked text={entry.result.snippet} marks={entry.result.marks}/>}</small>}</span><time>{ago(entry.result.updatedAt)}</time></>
          : entry.kind === 'command' ? <>{entry.command.icon}<span><strong>{entry.command.label}</strong></span>{entry.command.keys ? <kbd>{keyLabel(entry.command.keys)}</kbd> : <Command size={13} aria-hidden/>}</> : <><FilePlus2 size={17}/><span><strong dir="auto">New page “{entry.label}”</strong></span></>}
      </button></Fragment>)}
      {!entries.length && !error && found?.query === query && <p className="wsEmpty">Nothing found. Try fewer words or other filters.</p>}{error && <p role="alert" className="wsEmpty">{error}</p>}
    </div>{preview && shown?.id === preview.id && <div className="wsPreview" aria-label="Preview"><strong dir="auto">{shown.title}</strong><MarkdownContent content={preview.text}/></div>}</div>
    <footer><span><CornerDownLeft size={11}/>Open</span><span>{keyLabel('Mod+Enter')} New tab</span><span><PanelRight size={11}/>{keyLabel('Alt+Enter')} Side peek</span><span><Link size={11}/>{keyLabel('Mod+L')} Copy link</span>{found && query && !only ? <span className="wsFooterCount">{found.left ? 'Still reading your pages…' : count(found.total, 'page')}</span> : <span className="wsFooterCount"><ArrowUpRight size={11}/>{'>'} for commands</span>}</footer>
  </div></div>, document.body);
}
