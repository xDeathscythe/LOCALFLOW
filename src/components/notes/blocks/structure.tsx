import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Node, mergeAttributes, type JSONContent } from '@tiptap/core';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type Editor, type NodeViewProps } from '@tiptap/react';
import { ChevronRight, Copy, MoreHorizontal, MousePointerClick, Pencil, Plus, RefreshCw, Settings2, Sparkles, Trash2, Unlink } from 'lucide-react';
import type { DatabaseAction } from '../../../lib/database';
import { IconPicker } from '../IconPicker';
import { PageIcon, iconColors } from '../PageIcon';
import { runButton } from './button-actions';
import { bridgeOf, iconOf, iconText, openPage } from './bridge';
import { inControl } from './MediaFrame';
import { registerBox, writeBox } from './markdown';
import { usePage, usePages } from './pages';
import { callNotes, message, missingMethod } from './platform';
import { below, moveFocus, Popover, type Anchor } from './Popover';
const PageBody = lazy(() => import('../PageBody').then(module => ({ default: module.PageBody })));
const ActionsEditor = lazy(() => import('../database/ActionsEditor').then(module => ({ default: module.ActionsEditor })));

const attr = (name: string, json = false) => ({ default: null, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); if (!json) return value; try { return JSON.parse(value || 'null'); } catch { return null; } }, renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: json ? JSON.stringify(attrs[name]) : attrs[name] } : {} });
const linkText = (text: unknown) => String(text || 'Untitled').replace(/[[\]\\]/g, '\\$&');

export type Heading = { text: string; level: number; pos: number };
/** Headings and toggle headings in reading order. */
export function headingsOf(doc: ProseNode): Heading[] {
  const list: Heading[] = [];
  doc.descendants((node, pos) => { const level = node.type.name === 'heading' ? node.attrs.level : node.type.name === 'detailsSummary' ? node.attrs.level : 0; if (level && node.textContent.trim()) list.push({ text: node.textContent.trim(), level, pos }); return !node.isTextblock; });
  return list;
}
export const useHeadings = (editor: Editor) => useEditorState({ editor, selector: ({ editor }) => editor.isDestroyed ? [] : headingCache(editor.state.doc), equalityFn: (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b) });
const cached = new WeakMap<ProseNode, Heading[]>();
const headingCache = (doc: ProseNode) => { let list = cached.get(doc); if (!list) cached.set(doc, list = headingsOf(doc)); return list; };
/** Opens every toggle and tab around a place and scrolls to it. */
export function revealPosition(editor: Editor, pos: number, flash = true) {
  const place = editor.view.domAtPos(Math.min(pos + 1, editor.state.doc.content.size)).node, element = place instanceof HTMLElement ? place : place.parentElement;
  for (let parent = element; parent && parent !== editor.view.dom; parent = parent.parentElement) parent.dispatchEvent(new Event('note-reveal'));
  requestAnimationFrame(() => { element?.scrollIntoView({ block: 'center' }); if (flash) element?.animate([{ background: 'color-mix(in srgb, var(--note-yellow) 35%, transparent)' }, { background: 'transparent' }], 1400); });
}

function TocView({ editor, node }: NodeViewProps) {
  const headings = useHeadings(editor), least = Math.min(...headings.map(heading => heading.level));
  return <NodeViewWrapper className="noteToc" as="nav" aria-label="Table of contents" contentEditable={false} data-block-tone={node.attrs.tone !== 'default' ? node.attrs.tone : undefined}>{headings.map((heading, index) => <button key={index} type="button" style={{ paddingLeft: 4 + (heading.level - least) * 18 }} onClick={() => revealPosition(editor, heading.pos)}>{heading.text}</button>)}{!headings.length && <p>Headings of this page appear here.</p>}</NodeViewWrapper>;
}
registerBox('table-of-contents', { node: 'tableOfContents', atom: true, attributes: ['tone', 'textTone', 'blockId'] });
export const TableOfContents = Node.create({
  name: 'tableOfContents', group: 'block', atom: true, draggable: true, parseHTML: () => [{ tag: 'div[data-type="table-of-contents"]' }, { tag: 'nav.table_of_contents' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'table-of-contents' })],
  renderMarkdown: node => writeBox('table-of-contents', node.attrs, ''), addNodeView: () => ReactNodeViewRenderer(TocView, { stopEvent: inControl }),
});

function BreadcrumbView({ editor }: NodeViewProps) {
  const page = usePage(bridgeOf(editor).noteId), pages = usePages();
  return <NodeViewWrapper className="noteBreadcrumb" as="nav" aria-label="Breadcrumb" contentEditable={false}>{page ? [...page.path, { id: page.id, label: page.label }].map((step, index) => <span key={step.id}>{index > 0 && <i aria-hidden>/</i>}<button type="button" onClick={() => openPage(editor, step.id)}><PageIcon value={pages.get(step.id)?.presentation} kind={pages.get(step.id)?.kind || 'note'} size={14}/>{step.label}</button></span>) : <span>Path of this page</span>}</NodeViewWrapper>;
}
registerBox('breadcrumb', { node: 'breadcrumb', atom: true, attributes: ['blockId'] });
export const Breadcrumb = Node.create({
  name: 'breadcrumb', group: 'block', atom: true, draggable: true, parseHTML: () => [{ tag: 'div[data-type="breadcrumb"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'breadcrumb' })],
  renderMarkdown: node => writeBox('breadcrumb', node.attrs, ''), addNodeView: () => ReactNodeViewRenderer(BreadcrumbView, { stopEvent: inControl }),
});

function PageLinkView({ editor, node }: NodeViewProps) {
  const id = node.attrs.id as string, page = usePage(id?.split('#')[0]), loaded = usePages().size > 0;
  return <NodeViewWrapper className="notePageLink" contentEditable={false}><button type="button" data-drag-handle data-page-id={id} data-missing={loaded && !page} aria-label={`Open ${page?.label || node.attrs.label}`} onClick={event => { if (event.metaKey || event.ctrlKey) window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id, newTab: true } })); else openPage(editor, id); }}><PageIcon value={page?.presentation} kind={page?.kind || 'note'} size={17}/><span>{page?.label || node.attrs.label || 'Untitled'}</span>{loaded && !page && <small>deleted</small>}</button></NodeViewWrapper>;
}
registerBox('page-link', { node: 'pageLink', atom: true, attributes: ['id', 'label', 'blockId'] });
export const PageLink = Node.create({
  name: 'pageLink', group: 'block', atom: true, draggable: true, addAttributes: () => ({ id: { ...attr('id'), default: '' }, label: attr('label') }), parseHTML: () => [{ tag: 'div[data-type="page-link"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'page-link' }), ['a', { href: `localflow-note://${node.attrs.id}` }, node.attrs.label || 'Untitled']],
  renderMarkdown: node => writeBox('page-link', node.attrs, `[${linkText(node.attrs?.label)}](localflow-note://${node.attrs?.id})`), addNodeView: () => ReactNodeViewRenderer(PageLinkView, { stopEvent: ({ event }) => event.type !== 'dragstart' && inControl({ event }) }),
});

function TabsView({ editor, node, getPos }: NodeViewProps) {
  const [active, setActive] = useState(0), [renaming, setRenaming] = useState(-1), [menu, setMenu] = useState<{ index: number; anchor: Anchor; icon?: boolean } | null>(null), root = useRef<HTMLDivElement>(null), tabs: ProseNode[] = []; node.forEach(tab => { tabs.push(tab); });
  const editable = editor.isEditable, shown = Math.min(active, tabs.length - 1);
  const place = (index: number) => { const start = getPos()! + 1; return start + tabs.slice(0, index).reduce((sum, tab) => sum + tab.nodeSize, 0); };
  // Links, search and the caret show the tab they are in.
  const inside = useEditorState({ editor, selector: ({ editor }) => { const own = getPos(); if (typeof own !== 'number') return -1; const at = editor.state.selection.from; if (at <= own || at >= own + node.nodeSize) return -1; let start = own + 1; for (let index = 0; index < node.childCount; index++) { const size = node.child(index).nodeSize; if (at > start && at < start + size) return index; start += size; } return -1; } });
  useEffect(() => { if (inside >= 0) setActive(inside); }, [inside]);
  useEffect(() => { const element = root.current; if (!element) return; const reveal = (event: Event) => { const tab = (event.target as HTMLElement).closest('[data-type="tab"]'); if (tab && tab.parentElement) setActive([...tab.parentElement.children].indexOf(tab)); }; element.addEventListener('note-reveal', reveal, true); return () => element.removeEventListener('note-reveal', reveal, true); }, []);
  const set = (index: number, attrs: Record<string, unknown>) => editor.view.dispatch(editor.state.tr.setNodeMarkup(place(index), undefined, { ...tabs[index].attrs, ...attrs }));
  const add = () => { editor.chain().insertContentAt(getPos()! + node.nodeSize - 1, { type: 'tab', attrs: { title: `Tab ${tabs.length + 1}` }, content: [{ type: 'paragraph' }] }, { updateSelection: false }).run(); setActive(tabs.length); };
  const move = (index: number, by: number) => { const order = tabs.map(tab => tab), [tab] = order.splice(index, 1); order.splice(index + by, 0, tab); editor.view.dispatch(editor.state.tr.replaceWith(getPos()! + 1, getPos()! + node.nodeSize - 1, order)); setActive(index + by); };
  const remove = (index: number) => { if (tabs.length === 1) editor.view.dispatch(editor.state.tr.replaceWith(getPos()!, getPos()! + node.nodeSize, tabs[0].content)); else { editor.view.dispatch(editor.state.tr.delete(place(index), place(index) + tabs[index].nodeSize)); setActive(Math.max(0, index - 1)); } };
  return <NodeViewWrapper className="noteTabs" data-active={shown} ref={root}>
    <div role="tablist" aria-label="Tabs" contentEditable={false}>{tabs.map((tab, index) => renaming === index ? <input key={index} autoFocus aria-label="Tab name" defaultValue={tab.attrs.title} onBlur={event => { set(index, { title: event.target.value.trim() || tab.attrs.title }); setRenaming(-1); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.stopPropagation(); setRenaming(-1); } }}/>
      : <button key={index} type="button" role="tab" aria-selected={index === shown} onClick={event => { if (index === shown && editable) setMenu({ index, anchor: below(event.currentTarget) }); else setActive(index); }} onDoubleClick={() => { if (editable) { setMenu(null); setRenaming(index); } }} onContextMenu={event => { if (editable) { event.preventDefault(); event.stopPropagation(); setMenu({ index, anchor: below(event.currentTarget) }); } }}
        onKeyDown={event => { const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : -1; if (next >= 0 && next < tabs.length) { event.preventDefault(); setActive(next); (event.currentTarget.parentElement!.children[next] as HTMLElement).focus(); } }}><PageIcon value={iconOf(tab.attrs.icon)} size={14}/>{tab.attrs.title || `Tab ${index + 1}`}</button>)}{editable && tabs.length < 20 && <button type="button" aria-label="Add tab" title="Add tab" onClick={add}><Plus size={14}/></button>}</div>
    <NodeViewContent className="noteTabsBody"/>
    {menu && <Popover anchor={menu.anchor} label="Tab options" role={menu.icon ? 'dialog' : 'menu'} className={menu.icon ? '' : 'noteSmallMenu'} close={() => setMenu(null)}>{menu.icon ? <IconPicker value={iconOf(tabs[menu.index]?.attrs.icon)} onChange={value => set(menu.index, { icon: value.icon || value.iconText || null })} close={() => setMenu(null)}/> : <div onKeyDown={moveFocus}>
      <button type="button" role="menuitem" onClick={() => { setRenaming(menu.index); setMenu(null); }}><Pencil size={14}/><span>Rename</span></button><button type="button" role="menuitem" onClick={() => setMenu({ ...menu, icon: true })}><Sparkles size={14}/><span>Icon</span></button>
      <button type="button" role="menuitem" disabled={menu.index === 0} onClick={() => { move(menu.index, -1); setMenu(null); }}><ChevronRight size={14} style={{ transform: 'scaleX(-1)' }}/><span>Move left</span></button><button type="button" role="menuitem" disabled={menu.index === tabs.length - 1} onClick={() => { move(menu.index, 1); setMenu(null); }}><ChevronRight size={14}/><span>Move right</span></button>
      <hr/><button type="button" role="menuitem" onClick={() => { remove(menu.index); setMenu(null); }}><Trash2 size={14}/><span>{tabs.length === 1 ? 'Remove tabs, keep content' : 'Delete tab'}</span></button></div>}</Popover>}
  </NodeViewWrapper>;
}
export const Tabs = Node.create({ name: 'tabs', group: 'block', content: 'tab{1,20}', defining: true, isolating: true, parseHTML: () => [{ tag: 'div[data-type="tabs"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tabs' }), 0], renderMarkdown: (node, helpers) => writeBox('tabs', node.attrs, helpers.renderChildren(node.content || [], '\n\n')), addNodeView: () => ReactNodeViewRenderer(TabsView, { stopEvent: ({ event }) => Boolean((event.target as HTMLElement).closest('[role=tablist]')) && !/drag/.test(event.type) }) });
export const Tab = Node.create({ name: 'tab', content: 'block+', defining: true, isolating: true, addAttributes: () => ({ title: { ...attr('title'), default: 'Tab' }, icon: attr('icon') }), parseHTML: () => [{ tag: 'div[data-type="tab"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tab' }), 0], renderMarkdown: (node, helpers) => writeBox('tab', node.attrs, helpers.renderChildren(node.content || [], '\n\n')) });

function ButtonView({ editor, node, getPos, updateAttributes }: NodeViewProps) {
  const [edit, setEdit] = useState<Anchor | null>(null), [icon, setIcon] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirm, setConfirm] = useState<{ message: string; confirmLabel?: string; cancelLabel?: string; answer: (yes: boolean) => void } | null>(null), actions = (node.attrs.actions || []) as DatabaseAction[], root = useRef<HTMLDivElement>(null);
  useEffect(() => { if (node.attrs.fresh && editor.isEditable) { updateAttributes({ fresh: null }); requestAnimationFrame(() => root.current && setEdit(below(root.current))); } }, []);
  const run = async () => { if (!actions.length) { if (editor.isEditable && root.current) setEdit(below(root.current)); return; } setBusy(true); setError(''); try { await runButton(editor, getPos()!, node.nodeSize, actions, question => new Promise(resolve => setConfirm({ ...question, answer: yes => { setConfirm(null); resolve(yes); } }))); } catch (failure) { setError(message(failure)); } finally { setBusy(false); } };
  return <NodeViewWrapper className="noteButtonBlock" contentEditable={false} ref={root}><button type="button" className="noteButton" data-icon-color={node.attrs.color || undefined} disabled={busy} onClick={() => void run()}>{node.attrs.icon ? <PageIcon value={iconOf(node.attrs.icon)} size={16}/> : <MousePointerClick size={15}/>}<span>{node.attrs.label || 'New button'}</span></button>{editor.isEditable && <button type="button" data-note-ui className="noteButtonSettings" aria-label="Edit button" title="Edit button" onClick={event => setEdit(below(event.currentTarget))}><Settings2 size={14}/></button>}{error && <small role="alert">{error}</small>}
    {confirm && <Popover anchor={below(root.current!)} label="Confirm" close={() => confirm.answer(false)} className="noteConfirm"><p>{confirm.message}</p><footer><button type="button" onClick={() => confirm.answer(false)}>{confirm.cancelLabel || 'Cancel'}</button><button type="button" autoFocus className="primary" onClick={() => confirm.answer(true)}>{confirm.confirmLabel || 'Continue'}</button></footer></Popover>}
    {edit && <Popover anchor={edit} label="Button settings" close={() => setEdit(null)} className="noteButtonEditor">{icon ? <IconPicker value={iconOf(node.attrs.icon)} onChange={value => updateAttributes({ icon: value.icon || value.iconText || null })} close={() => setIcon(false)}/> : <>
      <header><button type="button" aria-label="Button icon" onClick={() => setIcon(true)}>{node.attrs.icon ? <PageIcon value={iconOf(node.attrs.icon)} size={18}/> : <MousePointerClick size={17}/>}</button><input autoFocus aria-label="Button name" placeholder="Button name" defaultValue={node.attrs.label || ''} onChange={event => updateAttributes({ label: event.target.value })}/><select aria-label="Button color" value={node.attrs.color || ''} onChange={event => updateAttributes({ color: event.target.value || null })}><option value="">Default</option>{iconColors.map(color => <option key={color}>{color}</option>)}</select></header>
      <Suspense fallback={<p>Loading…</p>}><ActionsEditor actions={actions} change={next => updateAttributes({ actions: next })}/></Suspense></>}</Popover>}
  </NodeViewWrapper>;
}
registerBox('button', { node: 'buttonBlock', atom: true, attributes: ['label', 'icon', 'color', 'actions', 'blockId'] });
export const ButtonBlock = Node.create({
  name: 'buttonBlock', group: 'block', atom: true, draggable: true, addAttributes: () => ({ label: attr('label'), icon: attr('icon'), color: attr('color'), actions: attr('actions', true), fresh: { default: null, rendered: false } }), parseHTML: () => [{ tag: 'div[data-type="button"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'button' }), node.attrs.label || 'Button'], renderMarkdown: node => writeBox('button', node.attrs, String(node.attrs?.label || 'Button')), addNodeView: () => ReactNodeViewRenderer(ButtonView, { stopEvent: inControl }),
});

const parents = createContext<string[]>([]);
function SyncedView({ node, editor, getPos, extension }: NodeViewProps) {
  const id = node.attrs.sourceId as string, above = useContext(parents), [places, setPlaces] = useState<{ id: string; label: string }[] | null>(null), [menu, setMenu] = useState<Anchor | null>(null), [error, setError] = useState(''), page = usePage(id), own = bridgeOf(editor).noteId, chain = useMemo(() => [...above, id], [above, id]);
  const source = async (): Promise<JSONContent[]> => { const note = await window.localflow.notesRead(id); return (note.document || editor.markdown!.parse(note.content)).content || []; };
  const unsync = async () => { const content = await source(), at = getPos(); if (typeof at === 'number') editor.chain().insertContentAt({ from: at, to: at + node.nodeSize }, content.length ? content : [{ type: 'paragraph' }]).run(); };
  const unsyncAll = async () => { const content = await source(); for (const place of await window.localflow.notesCall('syncedPlaces', { sourceId: id })) { if (place.id === own) continue; const note = await window.localflow.notesRead(place.id); const replace = (value: JSONContent): JSONContent => ({ ...value, ...(value.content ? { content: value.content.flatMap(child => child.type === 'syncedBlock' && child.attrs?.sourceId === id ? content : [replace(child)]) } : {}) }); if (note.document) { const document = replace(note.document); await window.localflow.notesSave({ ...note, document, content: editor.markdown!.serialize(document), html: undefined }); } } await unsync(); };
  const run = (work: () => Promise<unknown>) => { setMenu(null); setError(''); void work().catch(failure => setError(message(failure))); };
  const open = (event: React.MouseEvent) => { setMenu(below(event.currentTarget)); void window.localflow.notesCall('syncedPlaces', { sourceId: id }).then(setPlaces).catch(failure => setError(message(failure))); };
  if (above.includes(id) || own === id) return <NodeViewWrapper className="noteSyncedBlock" contentEditable={false}><p role="note">This synced block contains itself.</p></NodeViewWrapper>;
  return <NodeViewWrapper className="noteSyncedBlock" contentEditable={false}><header data-note-ui><span>Synced block</span><button type="button" aria-label="Synced block options" onClick={open}><MoreHorizontal size={14}/></button></header>
    <div className="noteNested"><parents.Provider value={chain}><Suspense fallback={<p>Loading…</p>}><PageBody noteId={id} showTitle={false} compact editable={editor.isEditable} onOpenNote={target => (extension.options.openNote || bridgeOf(editor).openNote)?.(target)}/></Suspense></parents.Provider></div>{error && <p role="alert">{error}</p>}
    {menu && <Popover anchor={menu} label="Synced block options" role="menu" className="noteSmallMenu" close={() => setMenu(null)}><div onKeyDown={moveFocus}>
      <button type="button" role="menuitem" onClick={() => run(() => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([`<div data-type="synced-block" data-source-id="${id}"></div>`], { type: 'text/html' }), 'text/plain': new Blob([page?.label || 'Synced block'], { type: 'text/plain' }) })]))}><Copy size={14}/><span>Copy and sync</span></button>
      <button type="button" role="menuitem" onClick={() => openPage(editor, id)}><ChevronRight size={14}/><span>Open original</span></button>
      {places && places.length > 0 && <><small>Shown on {places.length} {places.length === 1 ? 'page' : 'pages'}</small>{places.map(place => <button key={place.id} type="button" role="menuitem" onClick={() => openPage(editor, place.id)}><PageIcon kind="note" size={14}/><span>{place.label}{place.id === own ? ' (this page)' : ''}</span></button>)}</>}
      {editor.isEditable && <><hr/><button type="button" role="menuitem" onClick={() => run(unsync)}><Unlink size={14}/><span>Unsync this copy</span></button><button type="button" role="menuitem" onClick={() => run(unsyncAll)}><Unlink size={14}/><span>Unsync all copies</span></button></>}</div></Popover>}
  </NodeViewWrapper>;
}
/** The content lives in its own page; every copy edits that page. */
export const SyncedBlock = Node.create<{ openNote?: (id: string) => void }>({
  name: 'syncedBlock', group: 'block', atom: true, draggable: true, addOptions: () => ({ openNote: undefined }),
  addAttributes: () => ({ sourceId: { default: '', parseHTML: element => element.getAttribute('data-source-id'), renderHTML: attrs => ({ 'data-source-id': attrs.sourceId }) } }), parseHTML: () => [{ tag: 'div[data-type="synced-block"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'synced-block' })], renderMarkdown: node => `<div data-type="synced-block" data-source-id="${String(node.attrs?.sourceId || '').replace(/[^\w-]/g, '')}"></div>`,
  addNodeView: () => ReactNodeViewRenderer(SyncedView, { stopEvent: ({ event }) => Boolean((event.target as HTMLElement).closest('.noteNested,button')) }),
});
registerBox('synced-block', { node: 'syncedBlock', atom: true, read: element => ({ sourceId: element['data-source-id'] || '' }) });

/** Text written by the language model that stays in the page and can be written again. */
function AiView({ editor, node, getPos, updateAttributes }: NodeViewProps) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async () => {
    const prompt = String(node.attrs.prompt || '').trim(); if (!prompt) return; setBusy(true); setError('');
    try {
      const own = getPos()!, before = editor.state.doc.cut(0, own).toJSON(), text = editor.markdown!.serialize(before) || 'The page is empty.'; let result: string;
      try { result = await callNotes<string>('aiRun', { task: 'ask', text, prompt }); } catch (failure) { if (!missingMethod(failure)) throw failure; result = await window.localflow.notesSkill({ skill: 'ask', text, prompt }); }
      const at = getPos()!, current = editor.state.doc.nodeAt(at); if (current?.type.name !== 'aiBlock') return; const content = editor.markdown!.parse(result).content || [];
      editor.chain().insertContentAt({ from: at + 1, to: at + current.nodeSize - 1 }, content.length ? content : [{ type: 'paragraph' }]).run(); updateAttributes({ at: new Date().toISOString() });
    } catch (failure) { setError(message(failure)); } finally { setBusy(false); }
  };
  return <NodeViewWrapper className="noteAiBlock"><form contentEditable={false} onSubmit={event => { event.preventDefault(); void run(); }}><Sparkles size={14}/><input aria-label="Instruction" readOnly={!editor.isEditable} placeholder="Summarize this page, list action items…" value={node.attrs.prompt || ''} onChange={event => updateAttributes({ prompt: event.target.value })}/><button disabled={busy || !editor.isEditable || !node.attrs.prompt}>{busy ? 'Writing…' : node.attrs.at ? <><RefreshCw size={13}/>Update</> : 'Write'}</button></form><NodeViewContent/>{error && <p role="alert" contentEditable={false}>{error}</p>}</NodeViewWrapper>;
}
registerBox('ai', { node: 'aiBlock', attributes: ['prompt', 'at', 'blockId'] });
export const AiBlock = Node.create({ name: 'aiBlock', group: 'block', content: 'block+', defining: true, isolating: true, draggable: true, addAttributes: () => ({ prompt: attr('prompt'), at: attr('at') }), parseHTML: () => [{ tag: 'div[data-type="ai"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'ai' }), 0], renderMarkdown: (node, helpers) => writeBox('ai', node.attrs, helpers.renderChildren(node.content || [], '\n\n')), addNodeView: () => ReactNodeViewRenderer(AiView, { stopEvent: ({ event }) => Boolean((event.target as HTMLElement).closest('form')) }) });
export { iconText };
