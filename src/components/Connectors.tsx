import { useState } from 'react';
import type { NiwaSnapshot } from '../lib/niwa';

// MCP servers Niwa may use: a web address, or a program on this computer.
export function Connectors({ items, disabled, change }: { items: NiwaSnapshot['connectors']; disabled: boolean; change: (items: NiwaSnapshot['connectors']) => void }) {
  const [form, setForm] = useState({ id: '', target: '', secrets: '' }), [error, setError] = useState(''), [saved, setSaved] = useState('');
  const run = async (work: () => Promise<NiwaSnapshot['connectors']>) => { setError(''); setSaved(''); try { change(await work()); return true; } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); return false; } };
  const add = async () => {
    const target = form.target.trim(), remote = /^https?:\/\//i.test(target);
    // Arguments may be quoted, as in a terminal.
    const parts = [...target.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(match => match[1] ?? match[2] ?? match[3]);
    const values: Record<string, string> = {};
    for (const line of form.secrets.split('\n').map(value => value.trim()).filter(Boolean)) {
      const at = line.search(remote ? /[:=]/ : /=/);
      if (at < 1) { setError(`Write each line as ${remote ? 'Header: value' : 'NAME=value'}.`); return; }
      values[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    if (await run(() => window.localflow.niwaSaveConnector({ id: form.id.trim(), enabled: true, ...(remote ? { url: target, headers: values } : { command: parts[0], args: parts.slice(1), env: values }) }))) { setSaved(`${form.id.trim()} added`); setForm({ id: '', target: '', secrets: '' }); }
  };
  return <details className="connectorSettings"><summary>MCP connectors ({items.filter(item => item.enabled).length})</summary>
    {items.map(item => <div className="niwaFact" key={item.id}><label><input type="checkbox" checked={item.enabled} disabled={disabled} onChange={event => { const enabled = event.target.checked; void run(() => window.localflow.niwaToggleConnector(item.id, enabled)); }} /> {item.id} <small>{item.transport === 'http' ? 'Web address' : 'Program'}</small></label><button disabled={disabled} aria-label={`Remove ${item.id}`} onClick={() => void run(() => window.localflow.niwaRemoveConnector(item.id))}>Remove</button></div>)}
    <form onSubmit={event => { event.preventDefault(); void add(); }}>
      <label>Name<input required pattern="[a-zA-Z0-9_\-]{1,64}" title="Letters, numbers, - and _" value={form.id} onChange={event => setForm({ ...form, id: event.target.value })} /></label>
      <label>Address or command<input required placeholder="https://… or npx -y server-name" value={form.target} onChange={event => setForm({ ...form, target: event.target.value })} /></label>
      <label>Headers or environment (optional)<textarea placeholder="One per line: NAME=value" value={form.secrets} onChange={event => setForm({ ...form, secrets: event.target.value })} /></label>
      <button disabled={disabled || !form.id.trim() || !form.target.trim()}>Add connector</button>
    </form>
    {saved && <p role="status">{saved}</p>}{error && <p role="alert" className="errorBox">{error}</p>}
  </details>;
}
