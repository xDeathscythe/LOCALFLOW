import { Fragment, useEffect, useState } from 'react';
import { CalendarDays, Check, Database, Plus, RefreshCw, Trash2, Unplug } from 'lucide-react';
import type { ConnectState, ServiceId, ServiceState, SyncKind, SyncSource, SyncedDatabase, TaskRule, WritableField } from '../../lib/features-connect';
import type { Property } from '../../lib/database';
import { errorText, useNotesTree, when } from '../ai/ai';
import { isMac } from '../notes/blocks/platform';
import '../../styles/ai.css';
import './connect.css';

const ORDER: ServiceId[] = ['github', 'gitlab', 'jira', 'linear', 'asana', 'trello', 'zendesk', 'salesforce', 'confluence', 'monday', 'clickup', 'granola', 'figma', 'dropbox', 'box', 'slack', 'mail'];
const GROUPS: { group: ServiceState['group']; label: string }[] = [{ group: 'work', label: 'Work and tickets' }, { group: 'files', label: 'Files and design' }, { group: 'messages', label: 'Messages and mail' }];
const KINDS: { kind: SyncKind; label: string; field: keyof SyncSource; placeholder: string; optional?: boolean }[] = [
  { kind: 'github', label: 'GitHub issues and pull requests', field: 'repos', placeholder: 'owner/name, owner/other' }, { kind: 'gitlab', label: 'GitLab issues', field: 'projects', placeholder: 'group/project' },
  { kind: 'jira', label: 'Jira issues', field: 'query', placeholder: 'TEAM or project = TEAM AND status != Done' }, { kind: 'linear', label: 'Linear issues', field: 'team', placeholder: 'ENG' },
  { kind: 'asana', label: 'Asana tasks of a project', field: 'project', placeholder: 'https://app.asana.com/…/project/…' }, { kind: 'trello', label: 'Trello cards of a board', field: 'board', placeholder: 'https://trello.com/b/…' },
  { kind: 'zendesk', label: 'Zendesk tickets', field: 'query', placeholder: 'status<solved (empty: all tickets)', optional: true }, { kind: 'salesforce', label: 'Salesforce records', field: 'query', placeholder: 'Opportunity or SELECT Id, Name FROM Account' },
  { kind: 'figma', label: 'Figma files of a project', field: 'project', placeholder: 'https://www.figma.com/files/…/project/…' }, { kind: 'table', label: 'CSV or JSON address', field: 'url', placeholder: 'https://example.org/data.csv' },
];
const FIELDS: Record<WritableField, string> = { state: 'Status', title: 'Name', assignees: 'Assignees', due: 'Due date', description: 'Description', priority: 'Priority', labels: 'Labels' };
const COLORS = ['blue', 'green', 'orange', 'purple', 'pink', 'red', 'yellow', 'brown', 'gray'];
const ago = (iso?: string) => iso ? when(Date.parse(iso)) : '';
const status = (service: ServiceState) => !service.configured ? 'Off' : service.ok === false ? service.error || 'Not working' : service.detail || (service.account ? `Connected as ${service.account}` : 'Saved');

/** Settings → Connections: services reached with the user's own keys, synced databases and calendar subscriptions. */
export function ServicesCard() {
  const [state, setState] = useState<ConnectState | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState('');
  const [editing, setEditing] = useState<ServiceId | null>(null), [values, setValues] = useState<Record<string, string>>({});
  const [writing, setWriting] = useState<SyncedDatabase | null>(null);
  const [adding, setAdding] = useState<{ kind: SyncKind; source: SyncSource; label: string } | null>(null), [calendar, setCalendar] = useState<{ url: string; name: string; color: string } | null>(null), [rule, setRule] = useState<{ sync: SyncedDatabase; value: TaskRule } | null>(null);
  const tree = useNotesTree();
  const act = async (name: string, work: () => Promise<ConnectState | void>, done?: string) => { setBusy(name); setError(''); setNotice(''); try { const next = await work(); if (next) setState(next); if (done) setNotice(done); } catch (failure) { setError(errorText(failure)); } finally { setBusy(''); } };
  useEffect(() => { void act('load', () => window.localflow.notesCall('connectState')); }, []);
  if (!state) return error ? <div className="errorBox" role="alert">{error}</div> : <p>Loading services…</p>;
  const service = editing && state.services[editing], label = (id?: string) => (id && tree.byId.get(id)?.title) || 'a new database';
  const form = service && editing ? <form className="aiForm connectForm" aria-label={`${service.name} connection`} onSubmit={event => { event.preventDefault(); void save(); }}>
      <p>{service.help}</p>
      {service.fields.map(field => <label key={field.key}>{field.label}{field.optional ? ' (optional)' : ''}
        {field.options ? <select value={values[field.key] || ''} onChange={event => setValues({ ...values, [field.key]: event.target.value })}>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
          : <input type={field.secret ? 'password' : 'text'} autoComplete="off" spellCheck={false} placeholder={field.secret && field.set ? 'Saved. Type to replace it' : field.placeholder} value={values[field.key] || ''} onChange={event => setValues({ ...values, [field.key]: event.target.value })}/>}</label>)}
      <div className="aiButtons"><button className="primary" disabled={!!busy}>{busy === 'save' ? 'Testing…' : 'Save and test'}</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div>
    </form> : null;
  const save = () => editing && act('save', async () => { const result = await window.localflow.notesCall('connectSave', { service: editing, values }); setNotice(result.test.ok ? `${state.services[editing].name}: ${result.test.detail || 'connected'}` : ''); if (!result.test.ok) setError(`${state.services[editing].name}: ${result.test.error}`); else setEditing(null); return result.state; });
  return <div className="settingsGroup localAccess connectServices">
    <div className="settingsGroupHeading"><strong>Services</strong><span>Reach your trackers, files, Slack, your mail server and calendars with your own keys, straight from this computer. Nothing is on until you enter a key; Zoom links are read from the address alone. Keys stay in the {isMac ? 'macOS Keychain' : 'Windows credential protection'} and never go into notes, backups, logs or sync.</span></div>
    {error && <div className="errorBox" role="alert">{error}</div>}{notice && <p role="status" className="connectNotice"><Check size={13}/>{notice}</p>}
    {GROUPS.map(({ group, label: heading }) => <Fragment key={group}><h5 className="connectGroup">{heading}</h5>{ORDER.filter(id => state.services[id]?.group === group).map(id => { const item = state.services[id]; return <Fragment key={id}><article data-service={id}>
      <div><strong>{item.name}</strong><small data-state={!item.configured ? 'off' : item.ok === false ? 'error' : 'ok'}>{status(item)}{item.testedAt ? ` · checked ${ago(item.testedAt)}` : ''}</small></div>
      {item.configured && <button type="button" className="connectText" disabled={!!busy} onClick={() => void act(`test-${id}`, async () => { const result = await window.localflow.notesCall('connectTest', { service: id }); if (!result.ok) setError(`${item.name}: ${result.error}`); else setNotice(`${item.name}: ${result.detail}`); return window.localflow.notesCall('connectState'); })}>{busy === `test-${id}` ? 'Testing…' : 'Test'}</button>}
      <button type="button" className="connectText" onClick={() => { setEditing(editing === id ? null : id); setValues(Object.fromEntries(item.fields.filter(field => !field.secret).map(field => [field.key, field.value || '']))); }}>{item.configured ? 'Edit' : 'Set up'}</button>
      {item.configured && <button type="button" aria-label={`Disconnect ${item.name}`} title="Disconnect: forget the key" onClick={() => { if (window.confirm(`Disconnect ${item.name}? LocalFlow forgets its key.`)) void act(`remove-${id}`, () => window.localflow.notesCall('connectRemove', { service: id })); }}><Unplug size={14}/></button>}
    </article>{editing === id && form}</Fragment>; })}</Fragment>)}

    <h4>Synced databases</h4><p>Issues, pull requests, tasks, cards, tickets, records or files, or the rows of a table address, as a database in Notes. Jira, GitHub and Asana can also take changes back (Two-way…, off at first). Refreshed when LocalFlow starts and every 15 minutes; rows removed at the source are archived, properties you add stay yours.</p>
    {state.syncs.map(sync => { const writable = sync.kind === 'table' ? undefined : state.services[sync.kind]?.writable; return <Fragment key={sync.id}><article data-sync={sync.kind}><Database size={15}/><div><strong>{sync.label || label(sync.databaseId)}</strong><small>{KINDS.find(kind => kind.kind === sync.kind)?.label} · {sync.source.repos || sync.source.projects || sync.source.project || sync.source.board || sync.source.query || sync.source.team || sync.source.url || 'all'}{sync.counts ? ` · ${sync.counts.rows} rows` : ''}{sync.error ? ` · ${sync.error}` : sync.lastSync ? ` · refreshed ${ago(sync.lastSync)}` : ''}{sync.rule ? ` · moves tasks in ${label(sync.rule.databaseId)}` : ''}{sync.writeBack ? ` · two-way: ${sync.writeBack.fields.map(field => FIELDS[field]).join(', ')}${sync.writeBack.create ? ' · creates new rows' : ''}` : ''}</small>
        {sync.writeError && <small data-state="error" role="status">Not sent: {sync.writeError}</small>}</div>
      {writable && <button type="button" className="connectText" onClick={() => setWriting(writing?.id === sync.id ? null : sync)}>Two-way…</button>}
      {sync.kind === 'github' && <button type="button" className="connectText" onClick={() => setRule(rule?.sync.id === sync.id ? null : { sync, value: sync.rule || { databaseId: '', idProperty: '', statusProperty: '', open: '', merged: '' } })}>Move tasks…</button>}
      <button type="button" aria-label={`Refresh ${sync.label || 'synced database'}`} title="Refresh now" disabled={!!busy} onClick={() => void act(`sync-${sync.id}`, async () => { const result = await window.localflow.notesCall('connectSyncRun', { id: sync.id }); setNotice(`${result.rows} rows: ${result.added} new, ${result.updated} updated, ${result.archived} archived`); return window.localflow.notesCall('connectState'); })}><RefreshCw size={14} className={busy === `sync-${sync.id}` ? 'connectSpin' : undefined}/></button>
      <button type="button" aria-label={`Stop syncing ${sync.label || 'database'}`} title="Stop syncing. The database stays" onClick={() => void act('stop', () => window.localflow.notesCall('connectSyncRemove', { id: sync.id }), 'The database stays in Notes and is no longer refreshed.')}><Trash2 size={14}/></button>
    </article>{writing?.id === sync.id && writable && <WriteBackForm sync={sync} name={state.services[sync.kind as ServiceId].name} fields={writable} close={() => setWriting(null)} save={(fields, create, destination) => act('two-way', async () => { const result = await window.localflow.notesCall('connectSyncWriteBack', { id: sync.id, fields, create, destination }); setWriting(null); return result; }, fields.length ? `Changes of ${fields.map(field => FIELDS[field].toLowerCase()).join(', ')} now go back to ${state.services[sync.kind as ServiceId].name}.` : `${state.services[sync.kind as ServiceId].name} is synced one way again.`)}/>}</Fragment>; })}
    {rule && <RuleForm sync={rule.sync} value={rule.value} databases={tree.entries.filter(entry => entry.kind === 'database')} close={() => setRule(null)} save={next => act('rule', async () => { const result = await window.localflow.notesCall('connectSyncRule', { id: rule.sync.id, rule: next }); setRule(null); return result; }, next ? 'Pull requests now move the tasks they name.' : 'Tasks are no longer moved.')}/>}
    {adding ? <form className="aiForm connectForm" aria-label="New synced database" onSubmit={event => { event.preventDefault(); void act('add', async () => { const result = await window.localflow.notesCall('connectSyncAdd', { kind: adding.kind, source: adding.source, label: adding.label || undefined }); setAdding(null); setNotice(`Synced ${result.rows} rows into Notes.`); return result.state; }); }}>
      <label>Source<select value={adding.kind} onChange={event => setAdding({ ...adding, kind: event.target.value as SyncKind, source: {} })}>{KINDS.map(kind => <option key={kind.kind} value={kind.kind}>{kind.label}</option>)}</select></label>
      {(() => { const kind = KINDS.find(item => item.kind === adding.kind)!, help = adding.kind === 'table' ? 'Any https address of a CSV file or a JSON list. A column named id or key identifies a row.' : state.services[adding.kind as ServiceId]?.sourceHelp; return <><label>{adding.kind === 'table' ? 'Address' : help}{kind.optional ? ' (optional)' : ''}<input required={!kind.optional} autoFocus spellCheck={false} placeholder={kind.placeholder} value={String(adding.source[kind.field] || '')} onChange={event => setAdding({ ...adding, source: { ...adding.source, [kind.field]: event.target.value } })}/></label>{adding.kind === 'table' && <p>{help}</p>}</>; })()}
      {adding.kind === 'github' && <label>Show<select value={adding.source.only || ''} onChange={event => setAdding({ ...adding, source: { ...adding.source, only: (event.target.value || undefined) as SyncSource['only'] } })}><option value="">Issues and pull requests</option><option value="issues">Issues only</option><option value="pulls">Pull requests only</option></select></label>}
      {adding.kind === 'table' && <label>Column that identifies a row (optional)<input placeholder="id" value={adding.source.key || ''} onChange={event => setAdding({ ...adding, source: { ...adding.source, key: event.target.value } })}/></label>}
      <label>Name in Notes (optional)<input maxLength={200} value={adding.label} onChange={event => setAdding({ ...adding, label: event.target.value })}/></label>
      {adding.kind !== 'table' && adding.kind !== 'github' && !state.services[adding.kind].configured && <p className="connectWarn">Set up {state.services[adding.kind].name} above first.</p>}
      <div className="aiButtons"><button className="primary" disabled={!!busy}>{busy === 'add' ? 'Reading…' : 'Create and sync'}</button><button type="button" onClick={() => setAdding(null)}>Cancel</button></div>
    </form> : <button type="button" className="localAdd" onClick={() => setAdding({ kind: 'github', source: {}, label: '' })}><Plus size={14}/>New synced database</button>}

    <h4>Calendar subscriptions</h4><p>Calendars by address, shown in the Notes calendar beside Google: the public or secret address of an iCloud calendar (Calendar → Share → Public Calendar), a published Outlook calendar (Settings → Calendar → Shared calendars → Publish, the ICS link) or any https .ics address.</p>
    {state.calendars.map(item => <article key={item.id}><CalendarDays size={15} className="connectSwatch" data-color={item.color}/><div><strong>{item.name}</strong><small>{item.address} · {item.count} events{item.error ? ` · ${item.error}` : item.lastSync ? ` · refreshed ${ago(item.lastSync)}` : ''}</small></div>
      <select aria-label={`Color of ${item.name}`} value={item.color} onChange={event => void act('color', () => window.localflow.notesCall('connectCalendarSave', { id: item.id, color: event.target.value }))}>{COLORS.map(color => <option key={color} value={color}>{color[0].toUpperCase() + color.slice(1)}</option>)}</select>
      <button type="button" aria-label={`Refresh ${item.name}`} title="Refresh now" disabled={!!busy} onClick={() => void act(`cal-${item.id}`, async () => { await window.localflow.notesCall('connectCalendarRefresh', { id: item.id }); return window.localflow.notesCall('connectState'); })}><RefreshCw size={14} className={busy === `cal-${item.id}` ? 'connectSpin' : undefined}/></button>
      <button type="button" aria-label={`Remove ${item.name}`} title="Remove" onClick={() => void act('cal-remove', () => window.localflow.notesCall('connectCalendarRemove', { id: item.id }))}><Trash2 size={14}/></button>
    </article>)}
    {calendar ? <form className="aiForm connectForm" aria-label="New calendar subscription" onSubmit={event => { event.preventDefault(); void act('cal-add', async () => { const result = await window.localflow.notesCall('connectCalendarAdd', { url: calendar.url, name: calendar.name || undefined, color: calendar.color }); setCalendar(null); setNotice(`${result.name || 'The calendar'}: ${result.count} events`); return result.state; }); }}>
      <label>Calendar address<input required autoFocus type="text" spellCheck={false} placeholder="webcal://… or https://….ics" value={calendar.url} onChange={event => setCalendar({ ...calendar, url: event.target.value })}/></label>
      <div className="aiFormRow"><label>Name (optional)<input maxLength={100} value={calendar.name} onChange={event => setCalendar({ ...calendar, name: event.target.value })}/></label><label>Color<select value={calendar.color} onChange={event => setCalendar({ ...calendar, color: event.target.value })}>{COLORS.map(color => <option key={color} value={color}>{color[0].toUpperCase() + color.slice(1)}</option>)}</select></label></div>
      <div className="aiButtons"><button className="primary" disabled={!!busy}>{busy === 'cal-add' ? 'Reading…' : 'Subscribe'}</button><button type="button" onClick={() => setCalendar(null)}>Cancel</button></div>
    </form> : <button type="button" className="localAdd" onClick={() => setCalendar({ url: '', name: '', color: COLORS[state.calendars.length % COLORS.length] })}><Plus size={14}/>Subscribe to a calendar</button>}
  </div>;
}

/** Pull requests that name a task ID (TASK-12) in their title set the status of that task. */
function RuleForm({ sync, value, databases, close, save }: { sync: SyncedDatabase; value: TaskRule; databases: { id: string; title: string }[]; close: () => void; save: (rule: TaskRule | null) => void }) {
  const [rule, setRule] = useState(value), [properties, setProperties] = useState<Property[]>([]), [error, setError] = useState('');
  useEffect(() => { if (!rule.databaseId) { setProperties([]); return; } window.localflow.notesCall('databaseSource', { id: rule.databaseId }).then(source => setProperties(source.properties), failure => setError(errorText(failure))); }, [rule.databaseId]);
  const ids = properties.filter(property => property.type === 'unique_id'), statuses = properties.filter(property => property.type === 'status' || property.type === 'select'), links = properties.filter(property => property.type === 'url');
  const options = (statuses.find(property => property.id === rule.statusProperty)?.options || []).map(option => option.name);
  const pick = (key: 'open' | 'merged' | 'closed', text: string) => <label>{text}<select value={rule[key] || ''} onChange={event => setRule({ ...rule, [key]: event.target.value || undefined })}><option value="">Leave as it is</option>{options.map(name => <option key={name} value={name}>{name}</option>)}</select></label>;
  return <form className="aiForm connectForm" aria-label="Move tasks by ID" onSubmit={event => { event.preventDefault(); save(rule); }}>
    <p>A pull request in {sync.source.repos} whose title names a task ID, such as {ids[0] && 'prefix' in ids[0] && ids[0].prefix ? `${ids[0].prefix}-12` : 'TASK-12'}, moves that task. The task database needs an ID property with a prefix.</p>
    {error && <div className="errorBox" role="alert">{error}</div>}
    <label>Task database<select required value={rule.databaseId} onChange={event => setRule({ ...rule, databaseId: event.target.value, idProperty: '', statusProperty: '' })}><option value="">Choose…</option>{databases.filter(item => item.id !== sync.databaseId).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
    {rule.databaseId && <div className="aiFormRow">
      <label>ID<select required value={rule.idProperty} onChange={event => setRule({ ...rule, idProperty: event.target.value })}><option value="">Choose…</option>{ids.map(property => <option key={property.id} value={property.id}>{property.name}</option>)}</select></label>
      <label>Status<select required value={rule.statusProperty} onChange={event => setRule({ ...rule, statusProperty: event.target.value })}><option value="">Choose…</option>{statuses.map(property => <option key={property.id} value={property.id}>{property.name}</option>)}</select></label>
      <label>Link to the pull request<select value={rule.linkProperty || ''} onChange={event => setRule({ ...rule, linkProperty: event.target.value || undefined })}><option value="">None</option>{links.map(property => <option key={property.id} value={property.id}>{property.name}</option>)}</select></label>
    </div>}
    {rule.statusProperty && <div className="aiFormRow">{pick('open', 'Pull request open')}{pick('merged', 'Merged')}{pick('closed', 'Closed without merge')}</div>}
    {rule.databaseId && <label className="connectCheck"><input type="checkbox" checked={Boolean(rule.activity)} onChange={event => setRule({ ...rule, activity: event.target.checked || undefined })}/><span>Comments and reviews of the pull request as comments on the task<small>Read when the pull request changes, each one once.</small></span></label>}
    {rule.databaseId && !ids.length && <p className="connectWarn">This database has no ID property. Add one of the type ID with a prefix first.</p>}
    <div className="aiButtons"><button className="primary" disabled={!rule.databaseId || !rule.idProperty || !rule.statusProperty}>Save</button>{sync.rule && <button type="button" onClick={() => save(null)}>Switch off</button>}<button type="button" onClick={close}>Cancel</button></div>
  </form>;
}

/** Two-way: the fields changed in LocalFlow that go back to Jira, GitHub or Asana. */
function WriteBackForm({ sync, name, fields, close, save }: { sync: SyncedDatabase; name: string; fields: WritableField[]; close: () => void; save: (fields: WritableField[], create?: boolean, destination?: string) => void }) {
  const [create, setCreate] = useState(Boolean(sync.writeBack?.create));
  const canCreate = sync.kind !== 'github' || sync.source.only !== 'pulls';
  const projectNeeded = sync.kind === 'jira' && !/^[A-Z][A-Z0-9_]+$/.test(sync.source.query || '');
  const repos = sync.kind === 'github' ? (sync.source.repos || '').split(/[,\n]/).map(repo => repo.trim()).filter(Boolean).slice(0, 20) : [];
  const [destination, setDestination] = useState(sync.writeBack?.destination || '');
  const [chosen, setChosen] = useState<WritableField[]>(sync.writeBack?.fields || fields);
  return <form className="aiForm connectForm" aria-label={`Two-way ${name}`} onSubmit={event => { event.preventDefault(); save(chosen, create, destination); }}>
    <p>Changes you make here go back to {name} a few seconds later{sync.kind === 'jira' ? '; a new status goes through the steps of the Jira workflow' : ''}. When {name} changed the same field meanwhile, its value is kept and yours is written as a comment on the row. A change {name} refuses stays here, and the inbox says why.</p>
    <div className="connectChecks">{fields.map(field => <label key={field} className="connectCheck"><input type="checkbox" checked={chosen.includes(field)} onChange={event => setChosen(event.target.checked ? [...chosen, field] : chosen.filter(item => item !== field))}/><span>{FIELDS[field]}</span></label>)}</div>
    {canCreate ? <>
      <label className="connectCheck"><input type="checkbox" checked={create} onChange={event => setCreate(event.target.checked)}/><span>Create {sync.kind === 'asana' ? 'tasks' : 'issues'} from new rows</span></label>
      {create && projectNeeded && <label>Jira project key for new issues<input required pattern="[A-Z][A-Z0-9_]+" value={destination} onChange={event => setDestination(event.target.value.toUpperCase())}/></label>}
      {create && repos.length > 1 && <label>Repository for new issues<select required value={destination} onChange={event => setDestination(event.target.value)}><option value="">Choose a repository</option>{repos.map(repo => <option key={repo}>{repo}</option>)}</select></label>}
      {create && <p>New rows with a name and an empty ID are sent once, including the name and selected fields.{sync.kind === 'jira' && ' Type defaults to Task.'} Check {name} after an error. LocalFlow won’t retry creation.</p>}
    </> : <p>This source includes only pull requests.</p>}
    <div className="aiButtons"><button className="primary" disabled={!chosen.length}>Send changes back</button>{sync.writeBack && <button type="button" onClick={() => save([])}>Switch off</button>}<button type="button" onClick={close}>Cancel</button></div>
  </form>;
}
