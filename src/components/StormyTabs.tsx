import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageCircle, Plus, Sparkles, X } from 'lucide-react';
import type { Projects } from '../lib/workspace';
import { slideActiveTab } from './notes/slide-active-tab';

type Props = {
  header: HTMLElement | null;
  projects: Projects;
  disabled: boolean;
  run: (work: () => Promise<unknown>) => Promise<void>;
};

// Closing a tab only removes it from this window. The project keeps the conversation.
export function StormyTabs({ header, projects, disabled, run }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const { activeId, chats, folders } = projects;
  const current = chats.find(chat => chat.id === activeId);
  useLayoutEffect(() => {
    if (current) setOpened(ids => ids.includes(current.id) ? ids : [...ids, current.id]);
  }, [current?.id]);
  useLayoutEffect(() => { if (list.current) slideActiveTab(list.current); }, [header, activeId]);
  if (!header) return null;
  const available = new Set(folders.filter(folder => !folder.archived).map(folder => folder.id));
  const ids = new Set(opened);
  const tabs = [{ id: 'niwa', label: 'Stormy' }, ...chats.filter(chat => chat.id === activeId ||
    (ids.has(chat.id) && !chat.archived && available.has(chat.folderId)))];
  const select = (id: string) => run(() => window.localflow.niwaSelectChat(id));
  const close = (id: string) => run(async () => {
    if (id === activeId) await window.localflow.niwaSelectChat('niwa');
    setOpened(ids => ids.filter(key => key !== id));
  });
  const create = () => run(async () => {
    if (current) return window.localflow.niwaNewChat(current.folderId);
    const folder = await window.localflow.niwaAddProject();
    if (folder) await window.localflow.niwaOpenFolder(folder.id);
  });
  return createPortal(<div className="notePageTabs" ref={list} role="tablist" aria-label="Stormy chats">
    {tabs.map(({ id, label }, index) => <div key={id} className="notePageTab" data-active={id === activeId}>
      <button role="tab" title={label} aria-selected={id === activeId} tabIndex={id === activeId ? 0 : -1}
        disabled={disabled && id !== activeId} onClick={() => { if (id !== activeId) void select(id); }}
        onKeyDown={event => {
          if (disabled) return;
          if (event.key === 'Delete' && id !== 'niwa') void close(id);
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
          list.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus({ preventScroll: true });
          void select(tabs[next].id);
        }}>
        {id === 'niwa' ? <Sparkles size={14}/> : <MessageCircle size={14}/>}<span dir="auto">{label}</span>
      </button>
      {id !== 'niwa' && <button className="closePageTab" disabled={disabled} aria-label={`Close ${label}`} onClick={() => void close(id)}><X size={12}/></button>}
    </div>)}
    <button className="newPageTab" title="New chat" aria-label="New chat" disabled={disabled} onClick={create}><Plus size={15}/></button>
  </div>, header);
}
