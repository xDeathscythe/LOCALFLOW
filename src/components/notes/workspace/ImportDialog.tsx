import { useEffect, useState } from 'react';
import { Check, FileUp, FolderUp, TriangleAlert } from 'lucide-react';
import type { NoteNode } from '../../../lib/workspace';
import type { ImportJob } from '../../../lib/features-workspace';
import { bytes, count, errorText, findNode } from './data';
import { Dialog, PagePicker } from './parts';

export function Progress({ value }: { value?: { phase: string; done: number; total: number; label?: string } }) { return value ? <div className="wsProgress"><progress max={Math.max(1, value.total)} value={value.done}/><p role="status">{value.phase}{value.total > 1 ? ` · ${value.done.toLocaleString()} of ${value.total.toLocaleString()}` : ''}{value.label && <small dir="auto">{value.label}</small>}</p></div> : null; }
export function ReportList({ report }: { report: NonNullable<ImportJob['report']> }) {
  return <><dl className="wsStats">{([['Pages', report.pages], ['Databases', report.databases], ['Rows', report.rows], ['Files', report.assets], ['Links', report.links], ['Comments', report.comments]] as const).filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value.toLocaleString()}</dd></div>)}</dl>
    {(report.updated > 0 || report.unchanged > 0) && <p>{report.added.toLocaleString()} new, {report.updated.toLocaleString()} updated, {report.unchanged.toLocaleString()} unchanged{report.rowsKept ? `, ${count(report.rowsKept, 'row')} only here` : ''}.</p>}
    {report.kept.length > 0 && <details><summary>{count(report.kept.length, 'page')} you changed here {report.kept.length === 1 ? 'was' : 'were'} left alone</summary><ul>{report.kept.slice(0, 200).map((label, at) => <li key={at} dir="auto">{label}</li>)}</ul></details>}
    {(report.lost?.length ?? 0) > 0 && <details open className="wsLost"><summary><TriangleAlert size={13}/>Not taken over</summary><ul>{report.lost!.slice(0, 500).map((line, at) => <li key={at} dir="auto">{line}</li>)}</ul></details>}
    {report.warnings.length > 0 && <details open={report.warnings.length < 8}><summary><TriangleAlert size={13}/>{count(report.warnings.length, 'thing')} to know</summary><ul>{report.warnings.slice(0, 500).map((warning, at) => <li key={at} dir="auto">{warning}</li>)}</ul></details>}
    {report.missingLinks.length > 0 && <details><summary>Links without a target</summary><ul>{report.missingLinks.slice(0, 200).map((link, at) => <li key={at} dir="auto">{link.page.split('/').at(-1)}: {link.target}</li>)}</ul></details>}</>;
}
type Picked = { path: string; name: string; size: number; directory: boolean };
type FromService = 'asana' | 'trello' | 'jira' | 'monday' | 'confluence';
const SERVICES: { id: FromService; name: string; field: 'query' | 'project' | 'board' | 'space'; ask: string; placeholder: string }[] = [
  { id: 'asana', name: 'Asana', field: 'project', ask: 'Link of the project', placeholder: 'https://app.asana.com/…/project/…' },
  { id: 'trello', name: 'Trello', field: 'board', ask: 'Link of the board', placeholder: 'https://trello.com/b/…' },
  { id: 'jira', name: 'Jira', field: 'query', ask: 'Project key or JQL query', placeholder: 'TEAM or project = TEAM AND created > -90d' },
  { id: 'monday', name: 'monday.com', field: 'board', ask: 'Link of the board', placeholder: 'https://your-team.monday.com/boards/…' },
  { id: 'confluence', name: 'Confluence', field: 'space', ask: 'Space key or link of a page', placeholder: 'TEAM, or the link of a page with everything below it' },
];
/** Choose files, see progress, answer the question about an earlier import, read the report. It can be closed meanwhile. */
export function ImportDialog({ items, parentId, job, close, open }: { items: NoteNode[]; parentId?: string; job: ImportJob | null; close: () => void; open: (id: string) => void }) {
  const [from, setFrom] = useState<FromService | null>(null), [what, setWhat] = useState(''), [connected, setConnected] = useState<Partial<Record<FromService, boolean>>>({});
  useEffect(() => { let live = true; window.localflow.notesCall('connectState').then(state => { if (live) setConnected(Object.fromEntries(SERVICES.map(item => [item.id, Boolean(state.services[item.id]?.configured)]))); }, () => {}); return () => { live = false; }; }, []);
  const [picked, setPicked] = useState<Picked[]>([]), [parent, setParent] = useState(parentId), [choosing, setChoosing] = useState(false), [storage, setStorage] = useState<string | null>(null), [replace, setReplace] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [fresh, setFresh] = useState(true);
  useEffect(() => { if (job && ['running', 'question', 'saving'].includes(job.status)) setFresh(false); }, [job?.id]);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); setError(''); try { await work(); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); } };
  const pick = (kind: 'files' | 'folder') => run(async () => { const files = await window.localflow.notesCall('importPick', { kind }); if (files.length) setPicked(files); });
  const current = fresh ? null : job, active = current && ['running', 'question', 'saving'].includes(current.status);
  if (choosing) return <PagePicker items={items} label="Import into" root="Top level" kinds={['note', 'folder']} close={() => setChoosing(false)} choose={id => { setParent(id); setChoosing(false); }}/>;
  return <Dialog label="Import" close={close} wide>
    {!current && <><p>Bring your notes from Notion or other apps. Choose the ZIP that Notion exports (as HTML, or Markdown &amp; CSV) as it is; you do not have to unpack it.</p>
      <div className="wsImportChoice"><button type="button" disabled={busy} onClick={() => void pick('files')}><FileUp size={18}/><strong>Choose files</strong><small>Notion ZIP, Markdown, Word, HTML, CSV, Excel, PDF, Evernote, Trello, EPUB, OPML, text</small></button><button type="button" disabled={busy} onClick={() => void pick('folder')}><FolderUp size={18}/><strong>Choose a folder</strong><small>For example an Obsidian vault or an unpacked export</small></button></div>
      {picked.length > 0 && <><ul className="wsPicked">{picked.slice(0, 6).map(file => <li key={file.path} dir="auto">{file.name}{!file.directory && <small>{bytes(file.size)}</small>}</li>)}{picked.length > 6 && <li>and {picked.length - 6} more</li>}</ul>
        <div className="wsFields"><span>Into</span><button type="button" onClick={() => setChoosing(true)}>{parent ? findNode(items, parent)?.label || 'Page' : 'Top level'}</button><span>Pictures and files</span><button type="button" onClick={() => void run(async () => { const folder = await window.localflow.notesCall('importPickStorage'); if (folder) setStorage(folder); })}>{storage || 'Inside LocalFlow'}</button></div>
        <div className="wsDialogActions"><button type="button" onClick={close}>Cancel</button><button type="button" disabled={busy} onClick={() => void run(async () => { await window.localflow.notesCall('importStart', { paths: picked.map(file => file.path), parentId: parent, ...(storage ? { storage } : {}) }); setFresh(false); })}>Import</button></div></>}
      {!picked.length && <section className="wsFromService" aria-label="Import from a service"><h3>From a service, with your key</h3><p>Straight from the service into a database or a page tree. The keys of Settings → Connections are used; nothing goes through LocalFlow servers.</p>
        <div className="wsServiceChoice" role="group" aria-label="Service">{SERVICES.map(item => <button key={item.id} type="button" aria-pressed={from === item.id} onClick={() => { setFrom(from === item.id ? null : item.id); setWhat(''); }}>{item.name}{connected[item.id] === false && <small>not set up</small>}</button>)}</div>
        {from && (() => { const item = SERVICES.find(entry => entry.id === from)!; return connected[from] === false ? <p role="status">Set up {item.name} in Settings → Connections first: the import uses its key.</p> : <form className="wsServiceForm" onSubmit={event => { event.preventDefault(); void run(async () => { await window.localflow.notesCall('importService', { service: from, source: { [item.field]: what }, parentId: parent }); setFresh(false); }); }}>
          <label>{item.ask}<input required autoFocus spellCheck={false} value={what} placeholder={item.placeholder} onChange={event => setWhat(event.target.value)}/></label>
          <div className="wsFields"><span>Into</span><button type="button" onClick={() => setChoosing(true)}>{parent ? findNode(items, parent)?.label || 'Page' : 'Top level'}</button></div>
          <div className="wsDialogActions"><button type="button" onClick={() => setFrom(null)}>Cancel</button><button disabled={busy || !what.trim()}>Import from {item.name}</button></div></form>; })()}
      </section>}</>}
    {current?.status === 'running' && <><Progress value={current.progress}/><p>You can keep working. The result appears here when it is ready.</p><div className="wsDialogActions"><button type="button" onClick={() => void run(() => window.localflow.notesCall('importCancel', { job: current.id }))}>Cancel import</button><button type="button" onClick={close}>Continue in background</button></div></>}{current?.status === 'saving' && <Progress value={current.progress}/>}
    {current?.status === 'question' && current.question && <><p><strong>{count(current.question.existing, 'page')}</strong> of this import {current.question.existing === 1 ? 'is' : 'are'} already here from an earlier one. ({count(current.question.pages, 'page')}, {count(current.question.databases, 'database')} in total)</p>
      {current.question.edited.length > 0 && <label className="wsCheck"><input type="checkbox" checked={replace} onChange={event => setReplace(event.target.checked)}/><span>Also replace the {count(current.question.edited.length, 'page')} I changed in LocalFlow<small dir="auto">{current.question.edited.slice(0, 5).join(', ')}{current.question.edited.length > 5 ? '…' : ''}. My version stays in the version history.</small></span></label>}
      <div className="wsDialogActions"><button type="button" onClick={() => void run(() => window.localflow.notesCall('importCancel', { job: current.id }))}>Cancel</button><button type="button" disabled={busy} onClick={() => void run(() => window.localflow.notesCall('importDecide', { job: current.id, mode: 'copy' }))}>Import as a copy</button><button type="button" disabled={busy} onClick={() => void run(() => window.localflow.notesCall('importDecide', { job: current.id, mode: 'update', replaceEdited: replace }))}>Update the existing pages</button></div></>}
    {current?.status === 'done' && current.report && <><p className="wsDone"><Check size={15}/>The import is complete.</p><ReportList report={current.report}/><div className="wsDialogActions"><button type="button" onClick={() => { setFresh(true); setPicked([]); }}>Import more</button><button type="button" onClick={() => { close(); const root = current.report!.roots[0]; if (root) open(root.id); }}>Open</button></div></>}
    {(current?.status === 'failed' || current?.status === 'cancelled') && <><p role="alert">{current.status === 'cancelled' ? 'The import was cancelled. Nothing was added.' : current.error}</p><div className="wsDialogActions"><button type="button" onClick={() => setFresh(true)}>Try again</button></div></>}
    {error && <p role="alert">{error}</p>}{active && busy && null}
  </Dialog>;
}
