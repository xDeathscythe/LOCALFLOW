import { signInArt } from '../../services/account/sign-in-art.mjs';
import { ProfileAvatar } from './ProfileAvatar';
import { useEffect, useState } from 'react';
import { CalendarDays, Check, Cloud, LogOut, Monitor, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AccountSettingsProps, AccountState } from './AccountSettings.types';
import { SyncSettings } from './SyncSettings';
import './AccountSettings.css';
export type { AccountState, AccountSettingsProps } from './AccountSettings.types';

export function AccountSettings({ call, onState, onOpenNote }: AccountSettingsProps) {
  const [state, setState] = useState<AccountState | null>(null), [busy, setBusy] = useState(''), [error, setError] = useState('');
  const [service, setService] = useState(''), [executable, setExecutable] = useState(''), [name, setName] = useState('');
  useEffect(() => {
    let active = true, initialized = false, latest: AccountState | null = null;
    const unsubscribe = onState?.(next => { latest = next; if (active && initialized) setState(next); });
    void call('status').then(value => { if (active) { const next = latest || value as AccountState; initialized = true; setState(next); setService(next.serviceUrl); setExecutable(next.remote.cloudflaredPath); setName(next.name); } }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; unsubscribe?.(); };
  }, [call, onState]);
  const run = async (action: string, value?: Record<string, unknown>) => {
    setBusy(action); setError('');
    try { setState(await call(action, value) as AccountState); } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(''); }
  };
  if (!state) return <section className="accountSettings settingsBlock" aria-busy="true"><h3>Account & connections</h3>{error ? <p role="alert">{error}</p> : <p>Loading account settings…</p>}</section>;
  const disabled = Boolean(busy), signedIn = Boolean(state.user);
  return <section className="accountSettings settingsBlock" aria-label="Account and connections" aria-busy={disabled}>
    <div className="accountHeading"><div><h3>Account & connections</h3><p>Manage your Google account, devices and calendar.</p></div><ShieldCheck size={22} aria-hidden="true" /></div>
    <div className="accountProfile">
      {!signedIn && <img className="signInArt" alt="" src={`data:image/svg+xml,${encodeURIComponent(signInArt)}`}/>}
      <div className="accountIdentity"><ProfileAvatar user={state.user}/><div><strong>{state.user?.name || state.user?.email || 'Your LocalFlow account'}</strong><p>{state.user?.email || 'Local dictation and Notes work without an account.'}</p></div>
      {signedIn ? <button disabled={disabled} onClick={() => void run('logout')}><LogOut size={15} /> Sign out</button> : <button className="accountPrimary" disabled={disabled || !state.configured || state.status === 'connecting'} onClick={() => void run('login')}>Continue with Google</button>}
    </div>
    </div>
    {state.status === 'connecting' && <p role="status">Complete Google sign-in in your browser. {state.canReopenLogin && <button disabled={disabled} onClick={() => void run('openLogin')}>Open browser again</button>} <button disabled={disabled} onClick={() => void run('cancelLogin')}>Cancel</button></p>}
    {state.status === 'sign-in-required' && <button disabled={disabled} onClick={() => void run('login')}>Reconnect Google</button>}
    {!state.configured && <p className="accountHint">The LocalFlow account service has not been configured for this build. Add its HTTPS address below to enable Google sign-in.</p>}
    {signedIn && <>
      <div className="accountSectionHeading"><h4><CalendarDays size={17} /> Meeting calendar</h4><button disabled={disabled || !state.calendar.available} onClick={() => void run('calendarSync')} aria-label="Refresh calendar"><RefreshCw size={15} /></button></div>
      <label className="accountToggle"><input type="checkbox" checked={state.calendar.enabled && state.calendar.available} disabled={disabled || !state.calendar.available} onChange={event => void run('calendarEnable', { enabled: event.target.checked })} /> Use calendar for meeting reminders</label>
      {!state.calendar.available && <p className="accountHint">Your profile is connected. Google Calendar still needs to be configured on the LocalFlow service.</p>}
      {state.calendar.calendars.map(calendar => <label className="accountToggle" key={calendar.id}><input type="checkbox" checked={state.calendar.selected.includes(calendar.id)} disabled={disabled || !state.calendar.enabled} onChange={event => void run('calendarSelect', { ids: event.target.checked ? [...state.calendar.selected, calendar.id] : state.calendar.selected.filter(id => id !== calendar.id) })} /><span>{calendar.summary}{calendar.primary ? ' · Primary' : ''}</span></label>)}
      {state.calendar.status === 'permission-required' && <p>Calendar permission needs to be renewed. <button disabled={disabled} onClick={() => void run('login')}>Reconnect Google</button></p>}
      {state.calendar.error && <p className="accountError" role="status">{state.calendar.error}</p>}
      {!!state.upcoming.length && <ul className="accountUpcoming">{state.upcoming.slice(0, 4).map(event => <li key={`${event.calendarId}:${event.id}`}><span>{event.summary || 'Scheduled meeting'}</span><time dateTime={event.start.dateTime}>{new Date(event.start.dateTime).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</time></li>)}</ul>}
      <SyncSettings state={state.sync} busy={disabled} run={run} call={call} onOpenNote={onOpenNote} />
      <div className="accountSectionHeading"><h4><Cloud size={17} /> Remote Notes</h4><span className={state.remote.status === 'online' ? 'accountOnline' : ''}>{state.remote.status === 'online' && <Check size={13} />}{state.remote.status}</span></div>
      <label className="accountToggle"><input type="checkbox" checked={state.remote.enabled} disabled={disabled || (!state.remote.enabled && !state.remote.available)} onChange={event => void run(event.target.checked ? 'remoteEnable' : 'remoteDisable')} /> Allow my signed-in devices to access Notes on this computer</label>
      {!state.remote.available && <p className="accountHint">Remote access needs to be activated on the LocalFlow account service.</p>}
      <p className="accountHint">Your computer must be awake and LocalFlow running. Devices are checked on every request. Mobile apps will connect to this same workspace.</p>
      {state.remote.error && <p className="accountError" role="alert">{state.remote.error}</p>}
      <div className="accountSectionHeading"><h4><Monitor size={17} /> Computers & devices</h4>{state.devices.some(device => !device.revoked && !device.current) && <button disabled={disabled} onClick={() => void run('revokeOthers')}>Sign out all others</button>}<button disabled={disabled} onClick={() => void run('refresh')} aria-label="Refresh devices"><RefreshCw size={15} /></button></div>
      <ul className="accountDevices">{state.computers.map(computer => <li key={computer.id}><span>{computer.name}{computer.id === state.hostId ? ' · This computer' : ''}</span><span>{computer.online ? 'Online' : 'Offline'}</span></li>)}{state.devices.filter(device => !device.revoked && !device.current).map(device => <li key={device.id}><span>{device.name}</span><button disabled={disabled} onClick={() => void run('revokeDevice', { deviceId: device.id })}>Revoke access</button></li>)}</ul>
    </>}
    <details className="accountSetup" open={!state.configured}><summary>Connection setup</summary><label>Computer name<input value={name} maxLength={150} disabled={disabled} onChange={event => setName(event.target.value)} /></label><label>Account service<input type="url" value={service} placeholder="https://accounts.example.com" disabled={disabled || signedIn} onChange={event => setService(event.target.value)} /></label><label>cloudflared executable <span>(optional)</span><input value={executable} placeholder="Use the one that comes with LocalFlow" disabled={disabled} onChange={event => setExecutable(event.target.value)} /></label><div className="accountSetupActions"><button disabled={disabled || !name.trim()} onClick={() => void run('configure', { serviceUrl: service.trim(), cloudflaredPath: executable.trim(), name: name.trim() })}>Save connection settings</button><button disabled={disabled || !state.configured || service.trim() !== state.serviceUrl} onClick={() => void run('checkConnection')}>Check connection</button></div>{state.serviceVerified && <p role="status">LocalFlow account service is available.</p>}</details>
    {(error || state.error) && <p className="accountError" role="alert">{error || state.error}</p>}
  </section>;
}
