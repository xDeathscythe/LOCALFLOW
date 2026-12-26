import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEditorState, type Editor } from '@tiptap/react';
import { AtSign, Bell, Bot, CalendarDays, FilePlus2, FolderInput, User } from 'lucide-react';
import { useAgents, type AgentInfo } from './agents';
import { formatDate, parseDateWords } from '../../../lib/dates';
import { PageIcon } from '../PageIcon';
import { rememberItem, searchItems, type InsertApi, type Item } from './catalog';
import { loadEmoji, rememberEmoji, searchEmoji, withTone, type Emoji } from './emoji';
import type { MentionAttrs } from './mention';
import { customEmojiNow, emojiNode, searchCustom } from './custom-emoji';
import { assetUrl } from '../../../lib/asset-url';
import { allPages, findPages, knownPeople, localUser, pageInfo, rememberPerson, type PageInfo } from './pages';
import { closeTrigger, triggerOf, type Trigger, type TriggerKind } from './triggers';
import type { Bridge } from './bridge';

type Row = { id: string; group: string; label: string; detail?: string; icon: ReactNode; keys?: string; run: () => void };
export function ItemIcon({ item }: { item: Pick<Item, 'icon' | 'tone'> }) { const Icon = item.icon; return item.tone ? <i className="noteToneSample" data-text-tone={item.tone.kind === 'text' ? item.tone.name : undefined} data-block-tone={item.tone.kind === 'background' ? item.tone.name : undefined}>A</i> : Icon ? <Icon size={17}/> : null; }

/** The list itself: groups, keyboard, mouse. Used under the caret, and with an own search field for the + button. */
function Rows({ rows, active, setActive, label, empty }: { rows: Row[]; active: number; setActive: (index: number) => void; label: string; empty: string }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest' }); }, [active, rows]);
  let group = '';
  return <div ref={list} className="noteMenuRows" aria-label={label}>{rows.map((row, index) => { const head = row.group !== group ? row.group : ''; group = row.group; return <div key={`${row.group}-${row.id}`}>{head && <small>{head}</small>}<button type="button" role="menuitem" data-active={index === active} onPointerMove={() => { if (index !== active) setActive(index); }} onMouseDown={event => event.preventDefault()} onClick={row.run}><span className="noteMenuIcon">{row.icon}</span><span>{row.label}{row.detail && <em>{row.detail}</em>}</span>{row.keys && <kbd>{row.keys}</kbd>}</button></div>; })}{!rows.length && <p className="noteNoBlocks">{empty}</p>}</div>;
}
const useActive = (rows: Row[], query: string) => { const [active, setActive] = useState(0); useEffect(() => setActive(0), [query]); return [Math.min(active, Math.max(0, rows.length - 1)), setActive] as const; };
/** Handles arrows, Enter and Tab for a list; returns true when the key was used. */
const listKey = (event: { key: string; shiftKey?: boolean }, rows: Row[], active: number, setActive: (index: number) => void) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { if (rows.length) setActive((active + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length); return true; }
  if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && rows[active]) { rows[active].run(); return true; } return false;
};
const itemRows = (items: Item[], run: (item: Item) => void): Row[] => items.map(item => ({ id: item.id, group: item.group, label: item.label, icon: <ItemIcon item={item}/>, keys: item.hint || item.keys, run: () => { rememberItem(item.id); run(item); } }));

function mentionRows(kind: TriggerKind, query: string, pages: PageInfo[], insert: (attrs: MentionAttrs) => void, api: InsertApi & { createPage: (title: string, choose: boolean) => void }, template: boolean, agents: AgentInfo[] = [], toAgent?: (agent: AgentInfo) => void): Row[] {
  const text = query.trim(), rows: Row[] = [], page = (info: PageInfo): Row => ({ id: info.id, group: 'Pages', label: info.label, detail: info.path.map(step => step.label).join(' / '), icon: <PageIcon value={info.presentation} kind={info.kind} size={17}/>, run: () => insert({ kind: 'page', id: info.id, label: info.label }) });
  const create: Row[] = api.hasPage && text ? [{ id: 'new', group: 'New', label: `New page “${text}” here`, icon: <FilePlus2 size={16}/>, run: () => api.createPage(text, false) }, { id: 'new-in', group: 'New', label: `New page “${text}” in…`, icon: <FolderInput size={16}/>, run: () => api.createPage(text, true) }] : [];
  if (kind === 'mention') {
    const remind = /^remind(?:er)?(?: me)?\b ?/i.exec(text), words = remind ? text.slice(remind[0].length) : text, date = words ? parseDateWords(words) : null;
    if (template && 'today now me'.split(' ').some(word => word.startsWith(text.toLowerCase()))) for (const [id, label, detail] of [['today', 'Today', 'the day the template is used'], ['now', 'Now', 'the time the template is used'], ['me', 'Me', 'the person who uses it']] as const) if (id.startsWith(text.toLowerCase())) rows.push({ id: `template-${id}`, group: 'When the template is used', label, detail, icon: <CalendarDays size={16}/>, run: () => insert({ kind: id === 'me' ? 'person' : 'date', template: id }) });
    if (date) rows.push({ id: 'date', group: 'Date', label: formatDate(date), detail: remind ? 'with reminder' : undefined, icon: remind ? <Bell size={16}/> : <CalendarDays size={16}/>, run: () => insert({ kind: 'date', value: remind ? { ...date, reminder: { minutesBefore: 0, ...(date.start!.length > 10 ? {} : { at: '09:00' }) } } : date }) });
    else if (!words) { if (!remind) for (const word of ['today', 'tomorrow']) { const value = parseDateWords(word)!; rows.push({ id: word, group: 'Date', label: word[0].toUpperCase() + word.slice(1), detail: formatDate(value), icon: <CalendarDays size={16}/>, run: () => insert({ kind: 'date', value }) }); } rows.push({ id: 'remind', group: 'Date', label: 'Reminder…', detail: 'or write: remind tomorrow 9am', icon: <Bell size={16}/>, run: () => api.date(true) }); }
    if (!remind) { const people = knownPeople().filter(person => person.name.toLowerCase().includes(text.toLowerCase())).slice(0, 6); for (const person of people) rows.push({ id: `person-${person.name}`, group: 'People', label: person.name, detail: person.name === localUser().name ? 'you' : undefined, icon: <User size={16}/>, run: () => insert({ kind: 'person', label: person.name }) }); if (text && !date && !people.some(person => person.name.toLowerCase() === text.toLowerCase())) create.push({ id: 'person-new', group: 'New', label: `Person “${text}”`, icon: <AtSign size={16}/>, run: () => { rememberPerson(text); insert({ kind: 'person', label: text }); } }); }
    if (remind) return rows;
    if (toAgent) for (const agent of agents.filter(agent => agent.name.toLowerCase().includes(text.toLowerCase())).slice(0, 5)) rows.push({ id: `agent-${agent.id}`, group: 'Agents', label: agent.name, detail: 'give it work', icon: agent.icon ? <span className="noteMenuEmoji">{agent.icon}</span> : <Bot size={16}/>, run: () => toAgent(agent) });
  }
  const found = findPages(pages, text, text ? 12 : 8).map(page); return kind === 'plus' ? [...create, ...rows, ...found] : [...rows, ...found, ...create];
}

export type MenuApi = InsertApi & { createPage: (title: string, choose: boolean) => void; noteId?: string; /** after an agent was mentioned */ agentWork: (agent: AgentInfo) => void };
/** The menu under the caret while /, @, [[, + or : is being typed. The words stay in the text and filter the list. */
export function TriggerMenu({ editor, bridge, api }: { editor: Editor; bridge: Bridge; api: MenuApi }) {
  const trigger = useEditorState({ editor, selector: ({ editor }) => triggerOf(editor.state), equalityFn: (a, b) => a === b || Boolean(a && b && a.kind === b.kind && a.from === b.from && a.query === b.query) });
  const agents = useAgents(trigger?.kind === 'mention' && api.hasPage && api.aiAvailable), [pages, setPages] = useState<PageInfo[]>([]), [emojis, setEmojis] = useState<Emoji[]>([]), menu = useRef<HTMLDivElement>(null), [place, setPlace] = useState<{ left: number; top: number } | null>(null), kind = trigger?.kind, query = trigger?.query || '';
  useEffect(() => { if (kind === 'emoji') void loadEmoji().then(setEmojis); if (kind && kind !== 'slash' && kind !== 'emoji') void allPages().then(list => setPages(list.filter(page => page.id !== api.noteId))); }, [kind]);
  const close = () => { if (!editor.isDestroyed) editor.view.dispatch(closeTrigger(editor.state)); };
  const take = (work: () => void) => { const open = triggerOf(editor.state); if (!open) return; editor.view.dispatch(closeTrigger(editor.state).delete(open.from, open.to)); work(); };
  const insert = (attrs: MentionAttrs) => take(() => { editor.chain().focus().insertContent([{ type: 'mention', attrs }, { type: 'text', text: ' ' }]).run(); });
  const rows = useMemo<Row[]>(() => {
    if (!kind) return [];
    if (kind === 'slash') return itemRows(searchItems(query, api), item => take(() => { void item.run(editor, api); }));
    if (kind === 'emoji') return query.length < 1 ? [] : [...searchCustom(customEmojiNow() || [], query, 6).map(emoji => ({ id: `own-${emoji.name}`, group: 'Emoji', label: `:${emoji.name}:`, icon: <img src={assetUrl(emoji.icon)} alt="" width={18} height={18}/>, run: () => take(() => { editor.chain().focus().insertContent([emojiNode(emoji)]).run(); }) })), ...searchEmoji(emojis, query, 12).map(emoji => ({ id: emoji.char, group: 'Emoji', label: emoji.name, icon: withTone(emoji), run: () => take(() => { const char = withTone(emoji); rememberEmoji(char); editor.chain().focus().insertContent(char).run(); }) }))];
    const template = pageInfo(api.noteId || '')?.presentation?.template; return mentionRows(kind, query, pages, insert, { ...api, createPage: (title, choose) => take(() => api.createPage(title, choose)), date: reminder => take(() => api.date(reminder)) }, Boolean(template && template !== 'synced'), agents, api.hasPage && api.aiAvailable ? agent => take(() => { editor.chain().focus().insertContent([{ type: 'mention', attrs: { kind: 'agent', id: agent.id, label: agent.name, icon: agent.icon || null } }, { type: 'text', text: ' ' }]).run(); api.agentWork(agent); }) : undefined);
  }, [kind, query, pages, emojis, agents, trigger?.from, api.aiAvailable, api.hasPage]);
  const [active, setActive] = useActive(rows, `${kind}-${query}`);
  // Words that match nothing are normal text.
  useEffect(() => { if (kind && !rows.length && (kind === 'slash' ? /\s/.test(query) || query.length > 14 : kind === 'plus' ? !api.hasPage : query.length > 24)) close(); }, [kind, query, rows.length]);
  const visible = Boolean(kind && (kind !== 'emoji' || query) && (rows.length || kind === 'slash' || kind === 'mention'));
  bridge.menuKey = event => { if (!trigger || !visible && event.key !== 'Escape') return false; if (event.key === 'Escape') { close(); return true; } if (event.metaKey || event.ctrlKey || event.altKey) return false; return listKey(event, rows, active, setActive); };
  useEffect(() => () => { bridge.menuKey = undefined; }, [bridge]);
  const put = useRef<() => DOMRect | null>(() => null); put.current = () => {
    if (!visible || !trigger || !menu.current || editor.isDestroyed) { setPlace(null); return null; } const at = editor.view.coordsAtPos(Math.min(trigger.from, editor.state.doc.content.size)), { offsetWidth: width, offsetHeight: height } = menu.current;
    const under = at.bottom + 7 + height <= innerHeight - 8 || at.top < height + 15; setPlace({ left: Math.max(8, Math.min(at.left - 8, innerWidth - width - 8)), top: under ? Math.min(at.bottom + 7, Math.max(8, innerHeight - height - 8)) : at.top - height - 7 }); return new DOMRect(at.left, at.top, 1, at.bottom - at.top);
  };
  useLayoutEffect(() => { put.current(); }, [visible, trigger?.from, rows.length, kind]);
  useEffect(() => { if (!visible) return; const outside = (event: Event) => { if (!menu.current?.contains(event.target as globalThis.Node)) close(); }; document.addEventListener('pointerdown', outside, true); /* The page also moves by itself, when a picture or a block above has loaded: the menu goes along until its line is out of view. */ const scroll = (event: Event) => { const area = event.target as globalThis.Node; if (menu.current?.contains(area) || !area.contains(editor.view.dom)) return; const line = put.current(), box = area instanceof Element ? area.getBoundingClientRect() : new DOMRect(0, 0, innerWidth, innerHeight); if (!line || line.bottom < box.top || line.top > box.bottom) close(); }; document.addEventListener('scroll', scroll, true); window.addEventListener('resize', close); return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', close); }; }, [visible]);
  if (!visible) return null;
  return createPortal(<div ref={menu} className="noteBlockMenu noteTriggerMenu" role="menu" aria-label={kind === 'slash' ? 'Insert a block' : kind === 'emoji' ? 'Insert emoji' : 'Mention'} style={place ? { left: place.left, top: place.top } : { left: 0, top: 0, visibility: 'hidden' }}><Rows rows={rows} active={active} setActive={setActive} label="Results" empty="Nothing found. Esc keeps the text."/><footer>{kind === 'slash' ? <><kbd>↑↓</kbd> choose <kbd>↵</kbd> insert</> : <><kbd>esc</kbd> keep as text</>}</footer></div>, document.body);
}
/** The same blocks with an own search field, for the + button. */
export function InsertMenu({ editor, api, prepare, close }: { editor: Editor; api: MenuApi; prepare?: () => void; close: () => void }) {
  const [query, setQuery] = useState(''), rows = itemRows(searchItems(query, api, true), item => { close(); prepare?.(); void item.run(editor, api); }), [active, setActive] = useActive(rows, query);
  return <div className="noteInsertMenu"><input autoFocus aria-label="Search blocks" placeholder="Search blocks…" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (!event.nativeEvent.isComposing && listKey(event, rows, active, setActive)) event.preventDefault(); }}/><Rows rows={rows} active={active} setActive={setActive} label="Blocks" empty="No matching blocks"/></div>;
}
export type { Trigger };
