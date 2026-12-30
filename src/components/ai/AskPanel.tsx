import { useEffect, useRef, useState } from 'react';
import { Bot, ChevronDown, Maximize2, MessageSquare, Minimize2, PanelRight, PictureInPicture2, Plus, Search, Sparkles, Star, Trash2, X, Pencil, FilePlus2, SmilePlus } from 'lucide-react';
import type { AiChat } from '../../lib/features-ai';
import { IconPicker } from '../notes/IconPicker';
import { PageIcon } from '../notes/PageIcon';
import { iconOf, iconText } from '../notes/blocks/bridge';
import { below, Popover, type Anchor } from '../notes/blocks/Popover';
import { AgentsView } from './AgentsView';
import { ChatView } from './ChatView';
import { SkillsView } from './SkillsView';
import { errorText, openPage, useActivePage, useAi, useNotesTree, usePageSelection, when, command } from './ai';
import '../../styles/ai.css';

type Layout = 'side' | 'float' | 'full';
type View = 'chat' | 'agents' | 'skills';
export type AskRequest = { text?: string; selection?: string; pageId?: string; skillId?: string; send?: boolean; view?: View };
const LAYOUT = 'localflow.ask.layout.v1';
const layouts: { id: Layout; label: string; icon: typeof PanelRight }[] = [{ id: 'side', label: 'Side panel', icon: PanelRight }, { id: 'float', label: 'Floating window', icon: PictureInPicture2 }, { id: 'full', label: 'Full page', icon: Maximize2 }];

/** Chat about the notes, the user's own agents and saved skills. Lives beside the page in Notes. */
export function AskPanel({ open, visible, close, request, onSettings, onLayout }: { open: boolean; visible: boolean; close: () => void; request: { id: number; value: AskRequest } | null; onSettings: (tab: 'niwa' | 'notes' | 'connections') => void; onLayout: (layout: Layout | '') => void }) {
  const shown = open && visible;
  const [used, setUsed] = useState(false); useEffect(() => { if (shown) setUsed(true); }, [shown]);
  const [layout, setLayout] = useState<Layout>(() => { const saved = localStorage.getItem(LAYOUT); return saved === 'float' || saved === 'full' ? saved : 'side'; });
  const [view, setView] = useState<View>('chat'), [chats, setChats] = useState<AiChat[]>([]), [chatId, setChatId] = useState(''), [history, setHistory] = useState(false), [search, setSearch] = useState(''), [error, setError] = useState(''), [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null), [attention, setAttention] = useState(0), [icon, setIcon] = useState<{ chat: AiChat; anchor: Anchor } | null>(null);
  const ai = useAi(used), tree = useNotesTree(shown), pageId = useActivePage(shown), [selection, clearSelection] = usePageSelection(used && open, pageId);
  const panel = useRef<HTMLElement>(null);
  const act = async (work: () => Promise<unknown>) => { try { setError(''); await work(); } catch (failure) { setError(errorText(failure)); } };
  useEffect(() => { onLayout(shown ? layout : ''); return () => onLayout(''); }, [shown, layout]);
  useEffect(() => { if (!used) return; const timer = setTimeout(() => void act(async () => setChats(await window.localflow.notesCall('aiChatList', { search }))), search ? 200 : 0); return () => clearTimeout(timer); }, [used, search]);
  useEffect(() => { if (!used) return; return window.localflow.onNotesAi(event => {
    if (event.type === 'chat') setChats(current => [...current.filter(chat => chat.id !== event.chat.id), event.chat].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt));
    if (event.type === 'chat-removed') { setChats(current => current.filter(chat => chat.id !== event.chatId)); setChatId(current => current === event.chatId ? '' : current); }
    if (event.type === 'agent-attention') setAttention(value => value + 1);
  }); }, [used]);
  useEffect(() => { if (view === 'agents' && shown) setAttention(0); }, [view, shown]);
  useEffect(() => { if (request) { setView(request.value.view || 'chat'); setHistory(false); } }, [request?.id]);
  useEffect(() => { if (shown) requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('.aiComposer textarea')?.focus()); }, [shown]);
  if (!used) return null;
  const choose = (next: Layout) => { setLayout(next); localStorage.setItem(LAYOUT, next); }, current = chats.find(chat => chat.id === chatId), unread = chats.filter(chat => chat.unread && chat.id !== chatId).length;
  return <aside ref={panel} className="askPanel" data-layout={layout} hidden={!shown} aria-label="Ask AI" onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { if (history) setHistory(false); else close(); } }}>
    <header className="askHeader">
      <div className="askTabs" role="tablist" aria-label="Ask AI">{([['chat', 'Chat', MessageSquare], ['agents', 'Agents', Bot], ['skills', 'Skills', Sparkles]] as const).map(([id, label, Icon]) => <button key={id} role="tab" aria-selected={view === id} onClick={() => { setView(id); setHistory(false); }}><Icon size={14} /><span>{label}</span>{id === 'agents' && attention > 0 && <i aria-label={`${attention} waiting`}>{attention}</i>}</button>)}</div>
      <div className="askWindow">{layouts.filter(item => item.id !== layout).map(item => <button key={item.id} title={item.label} aria-label={item.label} onClick={() => choose(item.id)}>{layout === 'full' && item.id === 'side' ? <Minimize2 size={14} /> : <item.icon size={14} />}</button>)}<button title={`Close (${command('J')})`} aria-label="Close Ask AI" onClick={close}><X size={15} /></button></div>
    </header>
    {view === 'chat' && <div className="askChatBar">
      <div className="notePageTabs" role="group" aria-label="Recent conversations">
        <div className="notePageTab" data-active="true">
          <button className="askChatTitle" title="Chat history" aria-expanded={history} onClick={() => setHistory(!history)}>
            {current?.icon ? <PageIcon value={iconOf(current.icon)} size={14} /> : <MessageSquare size={14}/>}
            <span dir="auto">{current?.title || 'New chat'}</span><ChevronDown size={13} />
            {unread > 0 && <i aria-label={`${unread} unread`} />}
          </button>
        </div>
        {chats.filter(chat => chat.id !== chatId).slice(0, 3).map(chat =>
          <div key={chat.id} className="notePageTab" data-active="false">
            <button title={chat.title} onClick={() => { setChatId(chat.id); setHistory(false); }}>
              {chat.icon ? <PageIcon value={iconOf(chat.icon)} size={14}/> : <MessageSquare size={14}/>}
              <span dir="auto">{chat.title}</span>
            </button>
          </div>)}
      </div>
      <button title="New chat" aria-label="New chat" onClick={() => { setChatId(''); setHistory(false); }}><Plus size={15} /></button>
    </div>}
    {history && view === 'chat' && <div className="askHistory">
      <label className="aiPickerSearch"><Search size={13} /><input autoFocus aria-label="Search chats" placeholder="Search chats" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <div className="askHistoryList">{chats.map(chat => <div key={chat.id} className="askHistoryRow" data-current={chat.id === chatId || undefined}>
        {renaming?.id === chat.id ? <form onSubmit={event => { event.preventDefault(); void act(async () => { await window.localflow.notesCall('aiChatChange', renaming); setRenaming(null); }); }}><input autoFocus aria-label="Chat name" value={renaming.title} maxLength={200} onChange={event => setRenaming({ ...renaming, title: event.target.value })} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setRenaming(null); } }} onBlur={() => setRenaming(null)} /></form>
          : <button className="askHistoryOpen" onClick={() => { setChatId(chat.id); setHistory(false); }}>{chat.unread && chat.id !== chatId && <i aria-label="Unread" />}{chat.icon && <PageIcon value={iconOf(chat.icon)} size={14} />}<span>{chat.title}</span><small>{chat.running ? 'Answering…' : when(chat.updatedAt)}</small></button>}
        <button aria-label={`${chat.pinned ? 'Unpin' : 'Pin'} ${chat.title}`} title={chat.pinned ? 'Unpin' : 'Pin'} aria-pressed={Boolean(chat.pinned)} onClick={() => void act(() => window.localflow.notesCall('aiChatChange', { id: chat.id, pinned: !chat.pinned }))}><Star size={13} fill={chat.pinned ? 'currentColor' : 'none'} /></button>
        <button aria-label={`Rename ${chat.title}`} title="Rename" onClick={() => setRenaming({ id: chat.id, title: chat.title })}><Pencil size={13} /></button>
        <button aria-label={`Icon of ${chat.title}`} title="Icon" onClick={event => setIcon({ chat, anchor: below(event.currentTarget) })}><SmilePlus size={13} /></button>
        <button aria-label={`Save ${chat.title} as a page`} title="Save as a page" disabled={chat.running} onClick={() => void act(async () => openPage((await window.localflow.notesCall('aiChatPage', { id: chat.id })).id))}><FilePlus2 size={13} /></button>
        <button aria-label={`Delete ${chat.title}`} title="Delete" onClick={() => { if (window.confirm(`Delete the chat “${chat.title}”?`)) void act(() => window.localflow.notesCall('aiChatRemove', { id: chat.id })); }}><Trash2 size={13} /></button>
      </div>)}{!chats.length && <p>{search ? 'No chat matches.' : 'No chats yet.'}</p>}</div>
    </div>}
    {icon && <Popover anchor={icon.anchor} close={() => setIcon(null)} label="Icon of the chat"><IconPicker value={iconOf(icon.chat.icon)} onChange={value => { const next = iconText(value); void act(() => window.localflow.notesCall('aiChatChange', { id: icon.chat.id, icon: next === 'none' ? '' : next })); }} close={() => setIcon(null)} /></Popover>}
    {(error || ai.error) && <div className="errorBox" role="alert">{error || ai.error}</div>}
    <div className="askBody" hidden={history && view === 'chat'}>
      <div className="askView" hidden={view !== 'chat'}><ChatView chatId={chatId} setChatId={setChatId} chat={current} ai={ai} tree={tree} pageId={pageId} selection={selection} clearSelection={clearSelection} request={request} onSettings={onSettings} onSkills={() => setView('skills')} /></div>
      {view === 'agents' && <AgentsView tree={tree} ai={ai} pageId={pageId} onSettings={onSettings} />}
      {view === 'skills' && <SkillsView tree={tree} ai={ai} />}
    </div>
  </aside>;
}
