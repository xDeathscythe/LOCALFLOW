import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppWindow, Archive, ArchiveRestore, Bell, BookOpen, Check, Copy, Database, Download, FilePlus2, FolderPlus, ArrowRight, Hash, History, Link, Merge, Monitor, Paintbrush, PanelLeft, Repeat2, Clock, PanelRight, PanelTop, Pencil, Search, Sparkles, Star, StarOff, Trash2, Upload } from 'lucide-react';
import type { NoteNode, PagePresentation } from '../../lib/workspace';
import { keyLabel } from './blocks/platform';
import { showMoment } from '../../lib/dates';

export type PageAppearance = Pick<PagePresentation, 'font' | 'small' | 'wide' | 'locked' | 'wiki'>;
export type PageAction = 'tab' | 'rename' | 'move' | 'duplicate' | 'delete' | 'note' | 'folder' | 'database' | 'copy' | 'link' | 'present' | 'customize' | 'history' | 'ai' | 'suggest' | 'suggesting' | 'translate' | 'import' | 'info' | 'favorite' | 'peek' | 'window' | 'reminder' | 'merge' | 'archive' | 'export' | 'id' | 'updates' | 'sidebar' | 'send';
export function PageMenu({ node, x, y, close, action, appearance, changeAppearance, words, favorite, developer, several, many = 1 }: { /** more than one workspace */ several?: boolean; node: NoteNode; favorite: boolean; developer?: boolean; /** how many pages are selected */ many?: number; x: number; y: number; close: () => void; action: (action: PageAction) => void; appearance: PageAppearance; changeAppearance: (patch: PageAppearance) => void; words?: number }) {
  const ref = useRef<HTMLDivElement>(null), [search, setSearch] = useState('');
  useEffect(() => {
    const pointer = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) close(); };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [])];
      if (!buttons.length) return;
      event.preventDefault(); const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(at + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus();
    };
    document.addEventListener('pointerdown', pointer); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', pointer); document.removeEventListener('keydown', key); };
  }, [close]);
  const command = (id: PageAction) => { close(); action(id); };
  const matches = (text: string) => text.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  const entry = (id: PageAction, title: string, Icon: typeof Copy, shortcut?: string) => matches(title) && <button key={id} aria-label={title} role="menuitem" className={id === 'delete' ? 'danger' : undefined} onClick={() => command(id)}><Icon size={15}/><span>{title}</span>{shortcut && <kbd>{keyLabel(shortcut)}</kbd>}</button>;
  const toggle = (key: 'small' | 'wide' | 'locked' | 'wiki', title: string) => matches(title) && <button role="menuitemcheckbox" aria-checked={Boolean(appearance[key])} disabled={Boolean(appearance.locked && key !== 'locked')} onClick={() => changeAppearance({ [key]: !appearance[key] })}><span>{title}</span><span className="noteMenuSwitch" data-on={Boolean(appearance[key])}/></button>;
  return createPortal(<div ref={ref} role="menu" aria-label="Page actions" tabIndex={-1} className="notesPageMenu" style={{ left: Math.max(8, Math.min(x, innerWidth - 290)), top: Math.max(8, Math.min(y, innerHeight - 620)), maxHeight: 'min(620px, calc(100vh - 16px))' }}>
    <label className="wsSearchField wsMenuSearch"><Search size={14}/><input autoFocus aria-label="Search page actions" placeholder="Search actions…" value={search} onChange={event => setSearch(event.target.value)}/></label>
    {many > 1 ? <>{entry('move', `Move ${many} pages to…`, ArrowRight)}{entry('export', `Export ${many} pages…`, Download)}{entry('delete', `Move ${many} pages to Trash`, Trash2)}</> : <>
    {node.kind === 'note' && !search && <div className="noteFontOptions">{(['default','serif','mono'] as const).map(font => <button key={font} disabled={appearance.locked} role="menuitemradio" aria-checked={(appearance.font || 'default') === font} style={{ fontFamily: font === 'serif' ? 'Georgia, serif' : font === 'mono' ? 'monospace' : undefined }} onClick={() => changeAppearance({ font })}>Ag<small>{font}</small></button>)}</div>}
    {entry('favorite', favorite ? 'Remove from Favorites' : 'Add to Favorites', favorite ? StarOff : Star)}{entry('sidebar', 'Add to the sidebar', PanelLeft)}{entry('link', 'Copy link', Link, 'Mod+L')}{node.kind === 'note' && entry('copy', 'Copy page contents', Copy)}{developer && entry('id', 'Copy ID', Hash)}
    <hr/>{entry('tab', 'Open in new tab', PanelTop, 'Mod+Click')}{entry('peek', 'Open at the side', PanelRight, 'Alt+Click')}{entry('window', 'Open in new window', AppWindow, 'Mod+Shift+N')}
    <hr/>{entry('rename', 'Rename', Pencil)}{entry('duplicate', 'Duplicate', Copy, 'Mod+D')}{entry('move', 'Move to…', ArrowRight, 'Mod+Shift+P')}{several && entry('send', 'To another workspace…', Repeat2)}{node.kind === 'note' && entry('merge', 'Merge with…', Merge)}{entry('delete', 'Move to Trash', Trash2)}
    <hr/>{node.kind === 'note' && <>{entry('present', 'Present', Monitor, 'Mod+Alt+P')}{toggle('small', 'Small text')}{toggle('wide', 'Full width')}{entry('customize', 'Customize page', Paintbrush)}{toggle('locked', 'Lock page')}{toggle('wiki', 'Turn into wiki')}{entry('suggesting', 'Suggest edits', Pencil)}<hr/>{entry('ai', 'Use with AI', Sparkles)}{entry('suggest', 'Suggest edits with AI…', Sparkles)}{entry('translate', 'Translate', BookOpen)}<hr/></>}
    {entry('reminder', 'Remind me…', Bell)}{node.kind === 'note' && entry('history', 'Version history', History)}{entry('updates', 'Updates', Clock)}{entry('info', 'Page information', BookOpen)}{entry('archive', node.presentation?.archived ? 'Bring back from the archive' : 'Archive', node.presentation?.archived ? ArchiveRestore : Archive)}
    <hr/>{entry('import', 'Import…', Upload)}{entry('export', 'Export…', Download)}
    <hr/>{entry('note', 'Add page inside', FilePlus2)}{node.kind !== 'database' && <>{entry('folder', 'Add folder inside', FolderPlus)}{entry('database', 'Add database inside', Database)}</>}</>}
    {!search && <footer className="noteMenuMetadata">{words !== undefined && <span>{words.toLocaleString()} words</span>}{node.updatedAt && <span>Last edited {showMoment(node.updatedAt)}</span>}<span><Check size={11}/> Stored on this computer, works offline</span></footer>}
  </div>, document.body);
}
