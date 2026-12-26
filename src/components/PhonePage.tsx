import { useEffect, useRef, useState } from 'react';
import { Check, RefreshCw, Smartphone } from 'lucide-react';
import { encode } from 'uqr';
import type { PairedPhone, PairingCode, PhoneAction, PhoneState } from '../lib/phone';
import '../styles/phone.css';

const MODULE = 5; // Whole pixels per square keep the code sharp.
const platforms = { ios: 'iPhone', android: 'Android', '': 'Phone' };
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function lastSeen(at: number, now: number) {
  const minutes = Math.round((at - now) / 60_000);
  if (now - at < 60_000) return 'Connected now';
  return `Last seen ${minutes > -60 ? relative.format(minutes, 'minute') : minutes > -1440 ? relative.format(Math.round(minutes / 60), 'hour') : relative.format(Math.round(minutes / 1440), 'day')}`;
}
function useNow(milliseconds: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), milliseconds); return () => clearInterval(timer); }, [milliseconds]);
  return now;
}

function QrCode({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { border: 0 });
  const path = data.map((row, y) => row.map((dark, x) => dark && !row[x - 1] ? `M${x} ${y}H${row.indexOf(false, x) < 0 ? size : row.indexOf(false, x)}v1H${x}z` : '').join('')).join('');
  return <svg className="phoneQr" role="img" aria-label={label} width={size * MODULE} height={size * MODULE} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges"><path d={path} /></svg>;
}
/** Raked sand around one thing: a phone that is waiting, or one that has arrived. */
function Rings({ done }: { done?: boolean }) {
  return <div className="phoneRings" data-done={done || undefined} aria-hidden="true">
    <svg viewBox="-150 -150 300 300">{[46, 64, 82, 100, 118, 136].map((radius, index) => <circle key={radius} r={radius} pathLength={1} style={{ animationDelay: `${index * 70}ms` }} />)}</svg>
    {done ? <Check size={34} strokeWidth={1.75} /> : <Smartphone size={34} strokeWidth={1.25} />}
  </div>;
}
function Expiry({ at, onEnd }: { at: number; onEnd: () => void }) {
  const left = Math.max(0, Math.ceil((at - useNow(1000)) / 1000)), ended = !left;
  useEffect(() => { if (ended) onEnd(); }, [ended]);
  return <>Works once. Expires in <time>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</time>.</>;
}

function PhoneRow({ phone, now, busy, onRemove }: { phone: PairedPhone; now: number; busy: boolean; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  return <li>
    <Smartphone size={18} strokeWidth={1.5} aria-hidden="true" />
    <div><strong>{phone.name}</strong><small>{asking ? 'It needs a new code to connect again.' : <>{platforms[phone.platform]}<span data-online={now - phone.lastSeen < 60_000 || undefined}>{lastSeen(phone.lastSeen, now)}</span></>}</small></div>
    {asking ? <><button className="phoneDanger" disabled={busy} onClick={onRemove}>Remove phone</button><button autoFocus disabled={busy} onClick={() => setAsking(false)}>Keep</button></>
      : <button aria-label={`Remove ${phone.name}`} disabled={busy} onClick={() => setAsking(true)}>Remove</button>}
  </li>;
}

function Firewall({ state, busy, run }: { state: PhoneState; busy: boolean; run: (action: PhoneAction) => void }) {
  const port = state.address.split(':').at(-1), again = <button disabled={busy} onClick={() => run('firewall')}>Check again</button>;
  if (state.firewall === 'closed') return <div className="phoneNotice" role="status"><div><strong>Windows Firewall may keep phones out</strong><p>There is no rule for LocalFlow yet. LocalFlow can add one for this program and port {port}, open to your local network only. Windows will ask you to approve it.</p></div><button className="phonePrimary" disabled={busy} onClick={() => run('allowFirewall')}>Allow phones</button></div>;
  if (state.firewall === 'blocked') return <div className="phoneNotice" role="status"><div><strong>Windows Firewall blocks LocalFlow</strong><p>LocalFlow can remove the rules that block it and add one for port {port}, open to your local network only. Windows will ask you to approve it.</p></div><button className="phonePrimary" disabled={busy} onClick={() => run('allowFirewall')}>Allow phones</button>{again}</div>;
  return null;
}
const firewallText = { none: '', checking: 'Checking Windows Firewall…', open: 'Windows Firewall lets phones in.', unknown: 'Windows Firewall could not be checked.', closed: 'Windows Firewall has no rule for LocalFlow.', blocked: 'Windows Firewall blocks LocalFlow.' };

function awayText({ enabled, status, account, error }: PhoneState['away']) {
  if (!enabled) return 'Lets the phone reach this computer over mobile data, through an encrypted Cloudflare tunnel.';
  if (error) return error;
  if (status !== 'online') return 'Opening the tunnel…';
  return account ? 'Ready, at the address of your LocalFlow account.' : 'Ready. The address changes when LocalFlow restarts; the phone picks up the new one the next time it connects at home.';
}

export function PhonePage() {
  const [state, setState] = useState<PhoneState | null>(null), [code, setCode] = useState<PairingCode | null>(null), [paired, setPaired] = useState<PairedPhone | null>(null);
  const [busy, setBusy] = useState<PhoneAction | ''>(''), [error, setError] = useState(''), now = useNow(20_000);
  const known = useRef<Set<string> | null>(null);
  const receive = (next: PhoneState) => {
    if (next.status === 'on') {
      const arrived = known.current && next.devices.find(device => !known.current!.has(device.id));
      if (arrived) { setPaired(arrived); setCode(null); }
      known.current = new Set(next.devices.map(device => device.id));
    }
    setState(next);
  };
  const run = async (action: PhoneAction, value?: unknown) => {
    setBusy(action); setError('');
    try { receive(await window.localflow.linkCall(action, value)); } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(''); }
  };
  const newCode = async () => { setError(''); try { setCode(await window.localflow.linkCall<PairingCode>('code')); setPaired(null); } catch (failure) { setError(String(failure)); } };
  useEffect(() => { const stop = window.localflow.onLinkState(receive); void run('state').then(() => run('firewall')); return stop; }, []);
  const on = state?.status === 'on';
  useEffect(() => { if (on) void newCode(); else { setCode(null); setPaired(null); known.current = null; } }, [on]);

  const alive = Boolean(code && state?.pairingUntil === code.expiresAt), waiting = busy === 'enable' || state?.status === 'starting';
  return <section className="phonePage" aria-label="Phone" aria-busy={!state}>
    <header className="phoneHeading"><div><h1>Phone</h1><p>Dictate, read and edit your notes in the LocalFlow app, with the speech model on this computer.</p></div>
      <label className="phoneSwitch"><span>{waiting ? 'Starting…' : on ? 'On' : 'Off'}</span><input type="checkbox" role="switch" aria-label="Phone" checked={on || waiting} disabled={!state || Boolean(busy)} onChange={event => void run(event.target.checked ? 'enable' : 'disable')} /></label></header>
    {(error || state?.error) && <p className="phoneError" role="alert">{error || state?.error}</p>}
    {state && !on && <div className="phoneOff"><Rings /><p>{waiting ? 'Starting…' : 'Phone is off. This computer accepts no connections from phones.'}</p></div>}
    {state && on && <>
      <div className="phonePairing">
        <div className="phoneTile" data-code={alive || undefined}>{paired ? <Rings done /> : code ? <><QrCode text={code.text} label={`Pairing code for ${state.name}`} />{!alive && <button className="phonePrimary" onClick={() => void newCode()}>New code</button>}</> : <Rings />}</div>
        <div className="phoneSteps" aria-live="polite">{paired ? <>
          <h2>{paired.name} is paired</h2>
          <p>You can use the app now. This page can be closed.</p>
          <button onClick={() => void newCode()}>Pair another phone</button>
        </> : <>
          <h2>Pair with {state.name}</h2>
          <ol><li>Open LocalFlow on your phone.</li><li>Connect it to the same network as this computer.</li><li>Scan this code in the app.</li></ol>
          <div className="phoneExpiry" aria-live="off"><span>{alive && code ? <Expiry key={code.expiresAt} at={code.expiresAt} onEnd={() => void run('state')} /> : code ? code.expiresAt <= Date.now() ? 'This code has expired.' : 'This code no longer works.' : 'Preparing the code…'}</span>{alive && <button onClick={() => void newCode()}><RefreshCw size={14} aria-hidden="true" />New code</button>}</div>
        </>}</div>
      </div>
      <Firewall state={state} busy={Boolean(busy)} run={action => void run(action)} />
      <section className="phoneSection"><h2>Paired phones</h2>
        {state.devices.length ? <ul>{state.devices.map(phone => <PhoneRow key={phone.id} phone={phone} now={now} busy={Boolean(busy)} onRemove={() => void run('remove', { id: phone.id })} />)}</ul> : <p>No phones yet.</p>}
      </section>
      <section className="phoneSection phoneAway"><div><h2 id="phone-away">Use away from home</h2><p role="status" data-error={Boolean(state.away.enabled && state.away.error) || undefined}>{awayText(state.away)}</p></div>
        <label className="phoneSwitch"><input type="checkbox" role="switch" aria-labelledby="phone-away" checked={state.away.enabled} disabled={Boolean(busy)} onChange={event => void run('away', { enabled: event.target.checked })} /></label></section>
      <footer className="phoneDetails"><p>{state.address ? <>Home address <code>{state.address}</code></> : 'This computer is not connected to a network.'}</p>{state.firewall !== 'none' && <p>{firewallText[state.firewall]}{state.firewall === 'unknown' && <button disabled={Boolean(busy)} onClick={() => void run('firewall')}>Check again</button>}</p>}</footer>
    </>}
  </section>;
}
