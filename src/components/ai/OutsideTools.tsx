import type { AiStatus } from '../../lib/features-ai';

/** Switches for what lies outside the notes: the user's connectors and a separate browser. Used by the chat and by agents. */
export function OutsideTools({ status, connectors, browser, change, onSettings }: { status: AiStatus | null; connectors: string[]; browser: boolean; change: (value: { connectors?: string[]; browser?: boolean }) => void; onSettings?: () => void }) {
  const known = (status?.connectors || []).filter(item => item.enabled || connectors.includes(item.id));
  return <>
    <label><input type="checkbox" checked={browser} onChange={event => change({ browser: event.target.checked })} />Browser <small>separate, without your sign-ins; asks for every site</small></label>
    {known.map(item => <label key={item.id}><input type="checkbox" checked={connectors.includes(item.id)} onChange={event => change({ connectors: event.target.checked ? [...connectors, item.id] : connectors.filter(id => id !== item.id) })} />{item.id} <small>connector; asks for every tool</small></label>)}
    {!known.length && <p>No connector is set up.</p>}{onSettings && <button type="button" onClick={onSettings}>Connectors…</button>}
  </>;
}
