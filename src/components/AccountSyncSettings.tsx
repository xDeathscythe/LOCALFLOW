import { useEffect, useState } from 'react';
import type { SyncPeer, SyncStatus } from '../types';

const configured = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const stateLabels: Record<SyncPeer['state'], string> = { connecting: 'Connecting', syncing: 'Syncing', online: 'Up to date', offline: 'Offline', idle: 'Not syncing', error: 'Sync error' };
const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

export function AccountSyncSettings() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    void window.localflow.getSyncStatus().then(next => { setStatus(next); setName(next.name); }).catch(failure => setError(message(failure)));
    return window.localflow.onSyncStatus(next => { setStatus(next); setName(current => current || next.name); });
  }, []);
  const run = async (action: () => Promise<unknown>) => {
    try { setError(''); await action(); } catch (failure) { setError(message(failure)); }
  };
  const rename = () => { if (status && name.trim() && name.trim() !== status.name) void run(async () => setStatus(await window.localflow.setSyncOptions({ name: name.trim() }))); };

  return <div className="settingsGroup accountSyncSettings">
    <div className="settingsGroupHeading">
      <strong>Account & sync</strong>
      <span>Your notes stay on your own computers. Signed-in computers sync directly through an encrypted connection; no cloud copy is kept.</span>
    </div>
    {!configured && <p role="status">Account sign-in is not configured in this build.</p>}
    {status?.enabled ? <>
      <div className="accountSyncProfile">
        {status.account?.imageUrl ? <img src={status.account.imageUrl} alt="" /> : <span aria-hidden="true">{(status.account?.name || status.account?.email || '?').slice(0, 1).toUpperCase()}</span>}
        <div><strong>{status.account?.name || status.account?.email || 'Signed in'}</strong>{status.account?.email && status.account?.name && <small>{status.account.email}</small>}</div>
        <button type="button" onClick={() => void run(() => window.localflow.openAccount())}>Manage</button>
        <button type="button" onClick={() => void run(() => window.localflow.signOutAccount())}>Sign out</button>
      </div>
      <label className="accountSyncField">Computer name
        <input value={name} maxLength={60} onChange={event => setName(event.target.value)} onBlur={rename} onKeyDown={event => { if (event.key === 'Enter') rename(); }} />
      </label>
      <label className="accountSyncToggle">
        <input type="checkbox" checked={status.syncHere} onChange={event => void run(async () => setStatus(await window.localflow.setSyncOptions({ syncHere: event.target.checked })))} />
        <span><strong>Sync notes here</strong><small>{status.syncHere
          ? 'This computer keeps the notes of all your computers and syncs them whenever it is on.'
          : 'This computer sends its own notes to your computers that sync notes, but keeps no notes from other computers.'}</small></span>
      </label>
      <div className="accountSyncDevices">
        <strong>Other computers</strong>
        {status.peers?.length ? status.peers.map(peer => <div key={peer.id} className={`accountSyncDevice ${peer.state}`}>
          <span className="accountSyncDot" />
          <div><strong>{peer.name}</strong><small>{stateLabels[peer.state]}{peer.syncHere ? ' · syncs notes' : ''}{peer.lastSyncAt ? ` · ${new Date(peer.lastSyncAt).toLocaleString()}` : ''}{peer.error && peer.state !== 'online' ? ` · ${peer.error}` : ''}</small></div>
        </div>) : <small>No other computer is signed in to this account yet.</small>}
      </div>
      {status.error && <p role="alert">{status.error}</p>}
    </> : <div className="accountSyncSignedOut">
      <p>Sign in with the same account on each computer to sync notes between them.</p>
      <button type="button" disabled={!configured} onClick={() => void run(() => window.localflow.openAccount())}>Sign in</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
