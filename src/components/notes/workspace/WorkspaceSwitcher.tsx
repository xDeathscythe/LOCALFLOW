import { useState } from 'react';
import { Check, ChevronsUpDown, Layers3, Plus, Settings } from 'lucide-react';
import type { NotesWorkspace } from '../../../lib/features-workspace';
import { PageIcon, type IconValue } from '../PageIcon';
import { IconPicker } from '../IconPicker';
import { below, moveFocus, Popover, type Anchor } from '../blocks/Popover';
import { isMac, keyLabel } from '../blocks/platform';
import { errorText, showToast, useWorkspace, viewRef } from './data';
import { Dialog } from './parts';
import { createWorkspace, switchWorkspace, useWorkspaces } from './workspaces';

/** Keep custom marks and give unnamed workspaces the same icon as the switcher. */
export const WorkspaceMark = ({ value, size = 20 }: { value: IconValue & { name?: string }; size?: number }) => <span className="wsWorkspaceMark" aria-hidden style={{ width: size, height: size, fontSize: size * .58 }}>{value.icon || value.iconText ? <PageIcon value={value} size={size - 2}/> : <Layers3 size={size - 3} strokeWidth={1.7}/>}</span>;
export function WorkspaceSwitcher() {
  const state = useWorkspaces(), { settings } = useWorkspace(), [menu, setMenu] = useState<Anchor | null>(null), [making, setMaking] = useState(false), items = state?.items || [], name = settings.name || 'Notes';
  const go = (item: NotesWorkspace) => { setMenu(null); if (!item.active) void switchWorkspace(item.id).catch(error => showToast({ text: errorText(error), error: true })); };
  return <><button type="button" className="wsSwitcher" aria-haspopup="menu" aria-expanded={Boolean(menu)} aria-label={`Workspace ${name}`} title="Switch workspace" onClick={event => setMenu(below(event.currentTarget))}><WorkspaceMark value={{ ...settings, name }}/><strong dir="auto">{name}</strong><ChevronsUpDown size={12}/></button>
    {menu && <Popover anchor={menu} close={() => setMenu(null)} label="Workspaces" role="menu" className="wsMenu workspaceChoices"><div onKeyDown={moveFocus}>
      {items.map((item, at) => <button key={item.id} type="button" role="menuitemradio" aria-checked={item.active} onClick={() => go(item)}><WorkspaceMark value={{ ...item, name: item.name || 'Notes' }}/><span dir="auto">{item.name || 'Notes'}</span>{item.active ? <Check size={14}/> : at < 9 && <kbd>{keyLabel(`${isMac ? 'Ctrl' : 'Alt'}+Shift+${at + 1}`)}</kbd>}</button>)}
      <hr/><button type="button" role="menuitem" onClick={() => { setMenu(null); setMaking(true); }}><Plus size={15}/><span>New workspace…</span></button><button type="button" role="menuitem" onClick={() => { setMenu(null); window.dispatchEvent(new CustomEvent('localflow-open-section', { detail: { section: 'settings', tab: 'notes' } })); }}><Settings size={15}/><span>Manage workspaces</span></button></div></Popover>}
    {making && <NewWorkspace close={() => setMaking(false)}/>}</>;
}
export function NewWorkspace({ close }: { close: () => void }) {
  const [name, setName] = useState(''), [icon, setIcon] = useState<IconValue>({}), [picking, setPicking] = useState<Anchor | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  return <Dialog label="New workspace" close={close} busy={busy}><p>It has its own pages, databases, Trash, sidebar and backups. Your other notes stay as they are.</p>
    <form onSubmit={event => { event.preventDefault(); setBusy(true); setError(''); void createWorkspace({ name: name.trim(), ...icon }).then(close).catch(failure => { setError(errorText(failure)); setBusy(false); }); }}><div className="wsNamed"><button type="button" aria-label="Icon of the workspace" onClick={event => setPicking(below(event.currentTarget))}><WorkspaceMark value={{ ...icon, name: name.trim() || '?' }} size={26}/></button><input autoFocus aria-label="Workspace name" placeholder="Work, Family, Studies …" maxLength={60} value={name} onChange={event => setName(event.target.value)}/></div>{error && <p role="alert" className="wsError">{error}</p>}<button disabled={!name.trim() || busy}>{busy ? 'Making it…' : 'Create and open'}</button></form>
    {picking && <Popover anchor={picking} close={() => setPicking(null)} label="Icon"><IconPicker value={icon} onChange={value => setIcon({ icon: value.icon || undefined, iconText: value.iconText || undefined })} close={() => setPicking(null)}/></Popover>}</Dialog>;
}
