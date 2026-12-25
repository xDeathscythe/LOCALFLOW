import { useEffect, useState } from 'react';
import { BookOpen, Laptop, Pause, Play, RefreshCw } from 'lucide-react';
import type { SyncConflict, SyncDevice, SyncState } from '../lib/features-sync';
import { displayValue } from '../../host/notes/database-values.mjs';
import { RemoteNotes } from './RemoteNotes';
import './SyncSettings.css';

type Props = { state: SyncState; busy: boolean; run: (action: string, value?: Record<string, unknown>) => Promise<void>; call: (action: string, value?: Record<string, unknown>) => Promise<unknown>; onOpenNote?: (id: string) => void };
const plural = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function ago(time: number, now: number) {
  const seconds = Math.round((time - now) / 1000); if (seconds > -45) return 'just now'; if (seconds > -3600) return relative.format(Math.round(seconds / 60), 'minute'); if (seconds > -86_400) return relative.format(Math.round(seconds / 3600), 'hour');
  return new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
function statusOf(device: SyncDevice, state: SyncState) {
  if (state.paused) return 'Paused'; switch (device.status) {
    case 'syncing': return device.progress ? `Receiving, ${plural(device.progress, 'entry', 'entries')} so far` : 'Syncing';
    case 'online': return device.waiting && device.waiting > 0 && device.keepsNotes ? 'Connected' : 'Up to date'; case 'connecting': return 'Connecting'; case 'other-off': return 'Sync is off or paused there'; case 'error': return 'Trying again'; case 'off': return 'Off'; default: return 'Not reachable now';
  }
}
const shown = (value: unknown): string => { if (value === undefined || value === null || value === '') return 'empty'; if (typeof value === 'object' && !Array.isArray(value) && !('start' in value) && !('rich' in value) && !('name' in value)) return JSON.stringify(value); return displayValue(value) || 'empty'; };

export function SyncSettings({ state, busy, run, call, onOpenNote }: Props) {
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]), [browsing, setBrowsing] = useState<SyncDevice | null>(null), [failure, setFailure] = useState(''), [now, setNow] = useState(() => Date.now());
  useEffect(() => { let live = true; if (!state.on) { setConflicts([]); return; } void window.localflow.notesCall('syncConflicts').then(list => { if (live) setConflicts(list); }).catch(error => { if (live) setFailure(String(error.message || error)); }); return () => { live = false; }; }, [state.on, state.conflicts, state.workspaces.find(item => item.open)?.id]);
  useEffect(() => { if (!state.on) return; const timer = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(timer); }, [state.on]);
  useEffect(() => setNow(Date.now()), [state]);
  const settle = async (value: { id?: string; ids?: string[]; use?: 'keep' | 'other' }) => { setFailure(''); try { setConflicts(await window.localflow.notesCall('syncConflictResolve', value)); } catch (error) { setFailure(error instanceof Error ? error.message : String(error)); } };
  const elsewhere = state.workspaces.filter(item => !item.open && item.conflicts > 0);
  const tunnel = state.connection === 'online' || state.connection === 'disabled' ? '' : state.connectionError;
  return <div className="syncSettings" role="group" aria-label="Sync between your computers">
    <div className="syncHeading"><h4><Laptop size={17} aria-hidden="true" /> Sync between your computers</h4>{state.on && <div className="syncActions">
      <button type="button" disabled={busy} onClick={() => void run('syncNow')}><RefreshCw size={14} aria-hidden="true" /> Sync now</button>
      <button type="button" disabled={busy} onClick={() => void run('syncSet', { paused: !state.paused })}>{state.paused ? <><Play size={14} aria-hidden="true" /> Resume</> : <><Pause size={14} aria-hidden="true" /> Pause</>}</button></div>}</div>
    <label className="syncToggle"><input type="checkbox" checked={state.on} disabled={busy} onChange={event => void run('syncSet', { on: event.target.checked })} /><span><strong>Sync my notes</strong><small>Pages, databases, comments, reminders and files stay the same on all your computers. They go from one to the other encrypted and are stored nowhere else.</small></span></label>
    {state.on && <>
      <label className="syncToggle"><input type="checkbox" checked={state.here} disabled={busy} onChange={event => void run('syncSet', { here: event.target.checked })} /><span><strong>Keep all notes on this computer</strong><small>{state.here ? 'Everything from your other computers is stored here and works without a connection.' : 'Notes from here go to your other computers. New notes from there are not stored here, but you can read them below while the other computer is on.'}</small></span></label>
      <label className="syncToggle"><input type="checkbox" checked={state.lan} disabled={busy} onChange={event => void run('syncSet', { lan: event.target.checked })} /><span><strong>Connect directly in the home network</strong><small>Faster, and works without the internet once both computers have met. Turn it on on both; the system may ask whether LocalFlow may use the local network.</small></span></label>
      <label className="syncToggle"><input type="checkbox" checked={state.ai} disabled={busy} onChange={event => void run('syncSet', { ai: event.target.checked })} /><span><strong>Also sync AI skills, agents and chats</strong><small>Goes to the computers where this is on as well. An agent keeps running on one computer only, and what it may do without asking stays there.</small></span></label>
      {state.workspaces.length > 1 && <p className="syncHint">All workspaces are synced: {state.workspaces.map(item => item.name).join(', ')}. Moving one to the Trash counts for this computer only.</p>}
      {state.paused === 'reset' && <p className="syncNotice" role="status">All notes{state.pausedIn ? ` of “${state.pausedIn}”` : ''} were deleted here, so the sync is paused. Resume to delete them on your other computers too.</p>}
      {state.paused === 'restored' && <p className="syncNotice" role="status">A backup{state.pausedIn ? ` of “${state.pausedIn}”` : ''} was restored here, so the sync is paused. Resume to bring your other computers to the restored state; pages made since the backup go from them as well.</p>}
      {state.paused === 'user' && <p className="syncNotice" role="status">The sync is paused. Changes are remembered and go out when you resume.</p>}
      <ul className="syncDevices" aria-label="Your other computers">{state.devices.map(device => <li key={device.id} data-status={state.paused ? 'paused' : device.status}><span className="syncDot" aria-hidden="true" /><div><strong>{device.name}</strong><small>{[statusOf(device, state), device.way === 'home' ? 'home network' : '', device.keepsNotes === false ? 'does not keep notes from here' : '', device.lastSync ? `last sync ${ago(device.lastSync, now)}` : 'not synced yet'].filter(Boolean).join(' · ')}</small>{device.error && !state.paused && <small className="syncProblem">{device.error}</small>}</div>
        {device.online && <button type="button" disabled={busy} onClick={() => setBrowsing(device)}><BookOpen size={14} aria-hidden="true" /> Read notes there</button>}</li>)}</ul>
      {!state.devices.length && <p className="syncHint">No other computer yet. Sign in to the same account in LocalFlow on your other computer and turn on the sync there too.</p>}
      {state.files > 0 && <p className="syncHint" role="status">{plural(state.files, 'file is', 'files are')} still on the way. Pages show {state.files === 1 ? 'it' : 'them'} as soon as a computer that has {state.files === 1 ? 'it' : 'them'} is on.</p>}
      {state.agents.length > 0 && <section className="syncConflicts" aria-label="Agents on other computers"><h5>Agents that run on another computer</h5><ul>{state.agents.map(agent => <li key={agent.id}><div><strong>{agent.name}</strong><small>Runs on {agent.computer}{agent.paused ? ', paused' : ''}</small></div><div className="syncActions"><button type="button" disabled={busy} onClick={() => void run('syncAgentHere', { id: agent.id }).then(() => window.localflow.notesCall('agentPause', { id: agent.id, paused: agent.paused })).catch(error => setFailure(error instanceof Error ? error.message : String(error)))}>Run here instead</button></div></li>)}</ul></section>}
      {(tunnel || state.error) && <p className="syncProblem" role="alert">{state.error || tunnel}</p>}
      {elsewhere.length > 0 && <p className="syncHint">Changes made on two computers at the same time also wait in {elsewhere.map(item => `“${item.name}”`).join(', ')}. Open the workspace to see them here.</p>}
      {conflicts.length > 0 && <section className="syncConflicts" aria-label="Changed on two computers"><div className="syncHeading"><h5>Changed on two computers at the same time</h5>{conflicts.length > 1 && <button type="button" onClick={() => void settle({ ids: conflicts.map(entry => entry.id) })}>Keep all as they are</button>}</div>
        <ul>{conflicts.slice(0, 50).map(entry => <li key={entry.id}><div><strong>{entry.title}</strong><small>{entry.kind === 'copy' ? `The text written on ${entry.by} is a page of its own beside it.` : <>{entry.field[0].toUpperCase() + entry.field.slice(1)} <b>{shown(entry.current)}</b> is in use. Changed to <b>{shown(entry.value)}</b> on {entry.by}.</>}</small></div><div className="syncActions">
          {entry.kind === 'copy' ? <>{onOpenNote && entry.pageId && <button type="button" onClick={() => onOpenNote(entry.pageId!)}>Open page</button>}{onOpenNote && entry.copyId && <button type="button" onClick={() => onOpenNote(entry.copyId!)}>Open copy</button>}<button type="button" onClick={() => void settle({ id: entry.id })}>Done</button></> : <><button type="button" onClick={() => void settle({ id: entry.id, use: 'other' })}>Use the other</button><button type="button" onClick={() => void settle({ id: entry.id })}>Keep</button></>}</div></li>)}</ul>
        {conflicts.length > 50 && <p className="syncHint">and {plural(conflicts.length - 50, 'more', 'more')}</p>}</section>}
    </>}
    {failure && <p className="syncProblem" role="alert">{failure}</p>}
    {browsing && <RemoteNotes device={browsing} call={call} close={() => setBrowsing(null)} />}
  </div>;
}
