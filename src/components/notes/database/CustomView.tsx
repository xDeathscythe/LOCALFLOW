// A view built with own HTML and script. It runs like the interactive block of a page: as a file of its own in a
// sandboxed frame whose rules (src-tauri/src/assets.rs) allow no network, storage or access to LocalFlow. It gets the
// rows of the view by message and may ask to edit them; nothing changes until the person allows it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import type { DatabaseRow, Property } from '../../../lib/database';
import { assetUrl } from '../../../lib/asset-url';
import { errorText, toast } from './api';
import { computedTypes, plainText, valueText } from './model';
import { useDb, type LoadedApi } from './useDatabase';
import '../../../styles/database-parity.css';

export const starterCode = `<style>
  body { font: 14px system-ui, sans-serif; margin: 12px; color: var(--text); background: var(--background); }
  li { padding: 3px 0; cursor: pointer; } li:hover { text-decoration: underline; }
  small { color: var(--faint); }
</style>
<h3 id="count"></h3>
<ul id="list"></ul>
<script>
  // localflow.rows, localflow.properties, localflow.onRows(callback), localflow.open(rowId),
  // localflow.edit(rowId, { "Property name": value }) asks before it changes anything.
  localflow.onRows(({ rows, properties }) => {
    const title = properties.find(property => property.type === 'title');
    document.getElementById('count').textContent = rows.length + (rows.length === 1 ? ' row' : ' rows');
    document.getElementById('list').replaceChildren(...rows.map(row => {
      const item = document.createElement('li');
      item.textContent = row.text[title.name] || 'Untitled';
      item.onclick = () => localflow.open(row.id);
      return item;
    }));
  });
</script>
`;
/** Runs before the code of the view: the small bridge to the rows. */
const bridge = `<style>:root { color-scheme: light dark; color: var(--text, CanvasText); background: var(--background, Canvas); font: 14px system-ui, sans-serif; }</style>
<script>(() => {
  let data = { rows: [], properties: [], view: {} }, next = 1; const listeners = [], waiting = new Map(), send = message => parent.postMessage(Object.assign({ localflowView: true }, message), '*');
  const theme = colors => { for (const [name, value] of Object.entries(colors || {})) document.documentElement.style.setProperty('--' + name, value); };
  window.localflow = Object.freeze({
    get rows() { return data.rows; }, get properties() { return data.properties; }, get view() { return data.view; },
    onRows(callback) { listeners.push(callback); if (data.rows.length || data.ready) callback(data); },
    open(rowId) { send({ type: 'open', rowId: String(rowId) }); },
    edit(rowId, values) { const id = next++; send({ type: 'edit', id, rowId: String(rowId), values: JSON.parse(JSON.stringify(values || {})) }); return new Promise((resolve, reject) => waiting.set(id, { resolve, reject })); },
    resize(height) { send({ type: 'resize', height: Number(height) }); },
  });
  addEventListener('message', event => { if (event.source !== parent || !event.data || !event.data.localflowView) return; const message = event.data;
    if (message.type === 'rows') { data = { rows: message.rows, properties: message.properties, view: message.view, ready: true }; theme(message.colors); for (const callback of listeners) try { callback(data); } catch (error) { console.error(error); } }
    else if (message.type === 'edited' && waiting.has(message.id)) { const entry = waiting.get(message.id); waiting.delete(message.id); if (message.ok) entry.resolve(true); else entry.reject(new Error(message.error || 'The edit was not allowed.')); } });
  send({ type: 'ready' });
})();</script>
`;
const uploads = new Map<string, Promise<string>>();
/** The code as a file of its own, which the asset protocol serves with the sandbox rules. Same code, same file. */
const fileOf = (code: string) => { let found = uploads.get(code); if (!found) { found = window.localflow.notesUploadAssets([{ name: 'view.html', data: new TextEncoder().encode(`<!doctype html><meta charset="utf-8">\n${bridge}${code}`) }]).then(([asset]) => asset.url); found.catch(() => uploads.delete(code)); uploads.set(code, found); } return found; };

type Ask = { id: number; row: DatabaseRow; changes: { property: Property; value: unknown }[] };
const colorsOf = (element: HTMLElement) => { const style = getComputedStyle(element), read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback; return { text: read('--color-text', '#ddd'), faint: read('--color-text-faint', '#999'), background: read('--dbPaper', '#1e1e1e'), line: read('--dbLine', '#444'), accent: read('--dbSelect', '#4b8ed8') }; };
/** Turns values by property name or id into stored values of editable properties; throws on anything else. */
function readChanges(db: LoadedApi, values: unknown) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('An edit needs values by property name.');
  return Object.entries(values as Record<string, unknown>).map(([key, value]) => { const property = db.database.properties.find(item => item.id === key) || db.database.properties.find(item => item.name === key); if (!property) throw new Error(`There is no property "${key}".`); if (computedTypes.includes(property.type) || property.type === 'button' || property.readonly) throw new Error(`${property.name} cannot be edited.`); return { property, value: property.type === 'checkbox' ? Boolean(value) : value }; });
}

export function CustomView() {
  const db = useDb(), code = db.view.custom?.code ?? starterCode, height = db.view.custom?.height || 480, frame = useRef<HTMLIFrameElement>(null), box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState(''), [error, setError] = useState(''), [ask, setAsk] = useState<Ask | null>(null), [ownHeight, setOwnHeight] = useState<number | null>(null), loads = useRef(0), live = useRef(db); live.current = db;
  useEffect(() => { db.setOrder(db.rows); }, [db.rows]); useEffect(() => { if (db.total > db.rows.length && db.rows.length < 1000) db.setWanted(Math.min(1000, db.total)); }, [db.total, db.rows.length]);
  useEffect(() => { let gone = false; setUrl(''); setError(''); loads.current = 0; fileOf(code).then(value => { if (!gone) setUrl(assetUrl(value) || ''); }, failure => { if (!gone) setError(errorText(failure)); }); return () => { gone = true; }; }, [code]);
  const payload = useMemo(() => ({ localflowView: true, type: 'rows', view: { id: db.view.id, name: db.view.name }, properties: db.properties.map(({ id, name, type, options }) => ({ id, name, type, ...(options ? { options: options.map(option => ({ name: option.name, color: option.color })) } : {}) })),
    rows: db.rows.map(row => ({ id: row.id, values: Object.fromEntries(db.properties.map(property => [property.name, row.values[property.id] ?? null])), text: Object.fromEntries(db.properties.map(property => [property.name, property.type === 'title' ? plainText(row.values[property.id]) : valueText(property, row.values[property.id], db.related)])) })) }), [db.rows, db.properties, db.related, db.view.id]);
  const post = () => { const target = frame.current?.contentWindow; if (target && box.current) target.postMessage({ ...payload, colors: colorsOf(box.current) }, '*'); };
  useEffect(post, [payload]); const latest = useRef(post); latest.current = post;
  const reply = (id: number, ok: boolean, message?: string) => frame.current?.contentWindow?.postMessage({ localflowView: true, type: 'edited', id, ok, ...(message ? { error: message } : {}) }, '*');
  const apply = (request: Ask) => { void live.current.edit([{ rowId: request.row.id, values: Object.fromEntries(request.changes.map(change => [change.property.id, change.value])) }], 'Edit from the custom view').then(() => reply(request.id, true), failure => reply(request.id, false, errorText(failure))); };
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow || !event.data?.localflowView) return; const message = event.data, now = live.current;
      if (message.type === 'ready') latest.current();
      else if (message.type === 'open') { const row = now.rows.find(item => item.id === message.rowId); if (row) now.openRow(row); }
      else if (message.type === 'resize' && Number.isFinite(message.height)) setOwnHeight(Math.max(120, Math.min(4000, message.height)));
      else if (message.type === 'edit' && Number.isInteger(message.id)) {
        const row = now.rows.find(item => item.id === message.rowId); if (!row) { reply(message.id, false, 'This row is not in the view.'); return; }
        try { const request = { id: message.id, row, changes: readChanges(now, message.values) }; if (now.view.custom?.edits) apply(request); else setAsk(current => { if (current) { reply(message.id, false, 'Another edit is waiting for an answer.'); return current; } return request; }); } catch (failure) { reply(message.id, false, errorText(failure)); }
      }
    };
    window.addEventListener('message', receive); return () => window.removeEventListener('message', receive);
  }, []);
  // A frame that loads a second document tried to leave: it is closed at once.
  const loaded = () => { loads.current++; if (loads.current > 1) { setUrl(''); setError('This view tried to open another page and was stopped. Custom views run without network.'); } else post(); };
  const title = (row: DatabaseRow) => plainText(row.values[db.database.properties.find(property => property.type === 'title')!.id]) || 'Untitled';
  return <div className="dbCustom" ref={box}>
    {ask && <div className="dbCustomAsk" role="alertdialog" aria-label="The view asks to edit a row"><strong>This view asks to change “{title(ask.row)}”</strong><ul>{ask.changes.map(change => <li key={change.property.id}>{change.property.name}: {valueText(change.property, change.value, db.related) || 'empty'}</li>)}</ul>
      <div><button type="button" onClick={() => { reply(ask.id, false, 'The edit was not allowed.'); setAsk(null); }}>Don’t allow</button>{!db.locked && <button type="button" onClick={() => { apply(ask); setAsk(null); void db.saveView({ custom: { ...db.view.custom, code, edits: true } }); }}>Always allow in this view</button>}<button type="button" data-primary onClick={() => { apply(ask); setAsk(null); }}>Allow</button></div></div>}
    {error && <p className="errorBox" role="alert">{error}{!url && <button type="button" onClick={() => { setError(''); loads.current = 0; void fileOf(code).then(value => setUrl(assetUrl(value) || '')); }}><Play size={13}/> Run again</button>}</p>}
    {url && <iframe ref={frame} src={url} title={`${db.view.name} custom view`} sandbox="allow-scripts" referrerPolicy="no-referrer" style={{ height: ownHeight || height }} onLoad={loaded}/>}
  </div>;
}

/** The code editor in the layout settings of a custom view. */
export function CustomOptions() {
  const db = useDb(), saved = db.view.custom?.code ?? starterCode, [code, setCode] = useState(saved), changed = code !== saved;
  useEffect(() => setCode(saved), [db.view.id, saved]);
  const save = (more: Partial<NonNullable<LoadedApi['view']['custom']>> = {}) => void db.saveView({ custom: { ...db.view.custom, code, ...more } }).catch(failure => toast(errorText(failure), true));
  return <div className="dbCustomOptions"><textarea className="dbCustomCode" aria-label="Code of the custom view" spellCheck={false} disabled={db.locked} value={code} onChange={event => setCode(event.target.value)} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Tab' && !event.shiftKey) { event.preventDefault(); const field = event.currentTarget, at = field.selectionStart; setCode(code.slice(0, at) + '  ' + code.slice(field.selectionEnd)); requestAnimationFrame(() => field.setSelectionRange(at + 2, at + 2)); } }}/>
    <p className="dbHint">HTML, CSS and script. It runs in a sandbox without network and reads the rows of this view; edits are asked for first.</p>
    <div className="dbCustomActions"><button type="button" disabled={!changed || db.locked} onClick={() => save()}><Play size={13}/> Run</button>{changed && <button type="button" onClick={() => setCode(saved)}>Discard changes</button>}<button type="button" disabled={db.locked} onClick={() => setCode(starterCode)}>Start again</button></div></div>;
}
