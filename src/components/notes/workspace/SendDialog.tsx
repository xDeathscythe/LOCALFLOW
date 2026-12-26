import { useState } from 'react';
import { errorText } from './data';
import { Dialog } from './parts';
import { WorkspaceMark } from './WorkspaceSwitcher';
import { useWorkspaces } from './workspaces';

/** Copies or moves a page with everything inside into another workspace. */
export function SendDialog({ id, label, close, sent }: { id: string; label: string; close: () => void; sent: (result: { id: string; workspace: string; name: string }, moved: boolean) => Promise<void> }) {
  const others = (useWorkspaces()?.items || []).filter(item => !item.active), [to, setTo] = useState(others[0]?.id || ''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const send = (move: boolean) => { setBusy(true); setError(''); void window.localflow.notesCall('workspaceSend', { id, workspace: to, move }).then(result => sent(result, move)).catch(failure => { setError(errorText(failure)); setBusy(false); }); };
  return <Dialog label={`“${label}” to another workspace`} close={close} busy={busy}><div className="wsOptions" role="radiogroup" aria-label="Workspace">{others.map(item => <button key={item.id} type="button" role="radio" aria-checked={item.id === to} aria-selected={item.id === to} onClick={() => setTo(item.id)}><WorkspaceMark value={{ ...item, name: item.name || 'Notes' }}/><span><strong dir="auto">{item.name || 'Notes'}</strong></span></button>)}</div>
    <p className="wsSendNote">Pages inside, databases, files and comments go along. Links to pages that stay here open this workspace again.</p>{error && <p role="alert" className="wsError">{error}</p>}<div className="wsDialogActions"><button type="button" disabled={busy || !to} onClick={() => send(false)}>Copy</button><button type="button" disabled={busy || !to} onClick={() => send(true)}>{busy ? 'One moment…' : 'Move'}</button></div></Dialog>;
}
