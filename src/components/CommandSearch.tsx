// Command search window: the search palette of Notes in a window of its own above any app. Pages open in the main window.
import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { AppWindow, FilePlus2, Inbox, NotebookPen, Search } from 'lucide-react';
import { Palette, type PaletteCommand } from './notes/workspace/Palette';
import { loadWorkspace } from './notes/workspace/data';
import type { NoteNode } from '../lib/workspace';
import './notes/workspace/workspace.css';
import '../styles/command-search.css';

const native = <T,>(method: string, ...args: unknown[]) => invoke<T>('native_call', { method, args });

export function CommandSearch() {
  const [opened, setOpened] = useState(0), [items, setItems] = useState<NoteNode[]>([]), [error, setError] = useState('');
  const hiding = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const stops = [listen<number>('command-search-open', ({ payload }) => setOpened(payload)), listen('command-search-closed', () => setOpened(0))];
    void Promise.all(stops).then(() => native<number | null>('command-search-ready')).then(sequence => { if (sequence) setOpened(sequence); }).catch(console.error);
    return () => { for (const stop of stops) void stop.then(off => off()); };
  }, []);
  // The tree and the recent pages are read again at every opening, so the window never shows an old state.
  useEffect(() => { if (!opened) return; setError(''); void Promise.all([window.localflow.notesList().then(index => setItems(index.items)), loadWorkspace()]).catch(reason => setError(reason instanceof Error ? reason.message : String(reason))); }, [opened]);
  // The palette closes before it runs an entry; an entry that opens LocalFlow takes over from the hiding.
  const close = () => { hiding.current = setTimeout(() => { hiding.current = null; void native('command-search-hide').catch(console.error); }, 0); };
  const take = () => { if (hiding.current) clearTimeout(hiding.current); hiding.current = null; };
  const open = (ref: string) => { take(); void native('command-search-open', { ref }).catch(console.error); };
  const create = (label: string) => { take(); void window.localflow.notesCreate({ label }).then(item => open(item.id)).catch(reason => { setError(reason instanceof Error ? reason.message : String(reason)); }); };
  const commands: PaletteCommand[] = [
    { id: 'new', label: 'New page', words: 'create add note', icon: <FilePlus2 size={17}/>, run: () => create('Untitled') },
    { id: 'quick-note', label: 'Note anywhere', words: 'quick note float', icon: <NotebookPen size={17}/>, run: () => { take(); void native('command-search-hide').then(() => native('quick-note-toggle')).catch(console.error); } },
    { id: 'inbox', label: 'Open inbox', words: 'notifications reminders mentions', icon: <Inbox size={17}/>, run: () => open('view:inbox') },
    { id: 'search', label: 'Search with filters in Notes', words: 'find advanced', icon: <Search size={17}/>, run: () => open('view:search') },
    { id: 'main', label: 'Show LocalFlow', words: 'window app open', icon: <AppWindow size={17}/>, run: () => { take(); void native('command-search-main').catch(console.error); } },
  ];
  return <main className="commandSearch">
    {opened > 0 && <Palette key={opened} items={items} commands={commands} close={close} open={ref => open(ref)} create={create}/>}
    {error && <p className="commandSearchError" role="alert">{error}</p>}
  </main>;
}
