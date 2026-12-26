import { useMemo, useState } from 'react';
import { FilePlus2, Pin, Search, X } from 'lucide-react';
import type { NoteNode } from '../../../lib/workspace';
import type { SidebarSection } from '../../../lib/features-workspace';
import { PageIcon } from '../PageIcon';
import { moveFocus } from '../blocks/Popover';
import { foldText } from '../blocks/pages';
import { sortNodes } from '../NotesTree';
import { ago, findNode, lookOf, parseRef, shownNodes, useWorkspace } from './data';
import { sectionsOf } from './workspaces';

export const sectionNames = { favorites: 'Favorites', recents: 'Recent', private: 'Private', group: 'Section', links: 'Shortcuts' } as const;
/** The top pages a section shows. */
export function nodesOfSection(section: SidebarSection, sections: SidebarSection[], items: NoteNode[], refs: { favorites: string[]; recents: string[] }): { ref: string; node: NoteNode }[] {
  const linked = section.kind === 'favorites' ? refs.favorites : section.kind === 'recents' ? refs.recents : section.kind === 'links' ? section.ids || [] : null;
  if (linked) return linked.flatMap(ref => { const node = findNode(items, parseRef(ref).id); return node ? [{ ref, node }] : []; }); const top = shownNodes(items);
  if (section.kind === 'group') return (section.ids || []).flatMap(id => { const node = top.find(item => item.id === id); return node ? [{ ref: id, node }] : []; });
  const grouped = new Set(sections.flatMap(entry => entry.kind === 'group' ? entry.ids || [] : [])); return top.filter(node => !grouped.has(node.id)).map(node => ({ ref: node.id, node }));
}
export type PaneState = { tab: string; section: string; pinned: boolean };
/** Everything of one sidebar section beside the page: search with sub-pages, sort, new page. */
export function SectionPane({ state, change, items, selected, open, menu, create }: { state: PaneState; change: (state: PaneState | null) => void; items: NoteNode[]; selected: string; open: (ref: string, newTab?: boolean) => void; menu: (id: string, x: number, y: number, ids: string[]) => void; create: (section: SidebarSection) => void }) {
  const workspace = useWorkspace(), sections = sectionsOf(workspace, state.tab), section = sections.find(item => item.id === state.section), [query, setQuery] = useState(''), [sort, setSort] = useState<'' | 'edited' | 'created' | 'title'>(section?.sort || ''), [limit, setLimit] = useState(200);
  const roots = useMemo(() => section ? nodesOfSection(section, sections, items, { favorites: workspace.favorites, recents: workspace.recents.map(entry => entry.id) }) : [], [section, sections, items, workspace.favorites, workspace.recents]);
  const shown = useMemo(() => {
    const needle = foldText(query.trim()); if (!needle) { const order = sort ? sortNodes(roots.map(entry => entry.node), sort) : null; return (order ? order.map(node => roots.find(entry => entry.node === node)!) : roots).map(entry => ({ ...entry, path: '' })); }
    const found: { ref: string; node: NoteNode; path: string }[] = [], seen = new Set<string>(), visit = (node: NoteNode, ref: string, path: string[]) => { if (seen.has(ref)) return; seen.add(ref); if (foldText(node.label).includes(needle)) found.push({ ref, node, path: path.join(' / ') }); shownNodes(node.children || []).forEach(child => visit(child, child.id, [...path, node.label])); };
    roots.forEach(entry => visit(entry.node, entry.ref, [])); const nodes = sort ? sortNodes(found.map(entry => entry.node), sort) : null; return nodes ? nodes.map(node => found.find(entry => entry.node === node)!) : found;
  }, [roots, query, sort]);
  if (!section) return null; const name = section.name || sectionNames[section.kind], leave = (ref: string, newTab: boolean) => { open(ref, newTab); if (!state.pinned) change(null); };
  return <aside className="wsPane" aria-label={`Section ${name}`} onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); change(null); } }}>
    <header><PageIcon value={section} size={15}/><h2 dir="auto">{name}</h2>{(section.kind === 'private' || section.kind === 'group') && <button type="button" aria-label={`New page in ${name}`} title="New page" onClick={() => create(section)}><FilePlus2 size={15}/></button>}<button type="button" aria-label="Keep the pane open" title="Keep open" aria-pressed={state.pinned} onClick={() => change({ ...state, pinned: !state.pinned })}><Pin size={14}/></button><button type="button" aria-label="Close the pane" title="Close" onClick={() => change(null)}><X size={15}/></button></header>
    <div className="wsPaneTools"><label className="wsSearchField"><Search size={13}/><input autoFocus aria-label={`Search in ${name}`} placeholder="Search here" value={query} onChange={event => setQuery(event.target.value)}/></label><select aria-label="Sort" value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="">By hand</option><option value="edited">Last edited</option><option value="created">Newest</option><option value="title">Title</option></select></div>
    <div className="wsPaneList" role="list" onKeyDown={event => moveFocus(event, '.wsLinkRow')}>{shown.slice(0, limit).map(({ ref, node, path }) => <div key={ref} role="listitem" className="wsLinkItem"><button type="button" className="wsLinkRow" aria-current={selected === ref ? 'page' : undefined} onClick={event => leave(ref, event.metaKey || event.ctrlKey)} onContextMenu={event => { event.preventDefault(); menu(node.id, event.clientX, event.clientY, [node.id]); }}><PageIcon value={lookOf(node)} kind={node.kind} size={15}/><span dir="auto">{node.label}{path && <small dir="auto">{path}</small>}</span><time>{ago(node.updatedAt)}</time></button></div>)}
      {shown.length > limit && <button type="button" className="notesTreeMore" onClick={() => setLimit(limit + 500)}>{shown.length - limit} more</button>}{!shown.length && <p className="wsEmpty">{query ? 'No page here has this title.' : 'This section is empty.'}</p>}</div>
  </aside>;
}
