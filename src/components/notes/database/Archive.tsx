// The archive of a database, apart from the trash: archived rows leave every view and keep their pages. They come back from here.
import { useEffect, useMemo, useState } from 'react';
import { ArchiveRestore, PanelRight, Search } from 'lucide-react';
import { errorText, store, toast } from './api';
import { useDb, type LoadedApi } from './useDatabase';
import '../../../styles/database-parity.css';

type Archived = { id: string; pageId?: string; label: string; archivedAt: string };
/** Archives rows (with their sub-items) or brings them back, with undo. */
export async function archiveRows(db: LoadedApi, rowIds: string[], archived = true) {
  const id = db.database.id, run = (value: boolean) => store('databaseArchive', { id, rowIds, archived: value }).then(result => { db.schedule(0); return result; });
  db.setChecked(db.checked.filter(rowId => !rowIds.includes(rowId)));
  try {
    await run(archived); db.record({ label: archived ? 'Archive rows' : 'Restore rows', undo: () => run(!archived), redo: () => run(archived) });
    toast(archived ? rowIds.length === 1 ? 'Row archived' : `${rowIds.length} rows archived` : rowIds.length === 1 ? 'Row restored from the archive' : `${rowIds.length} rows restored from the archive`, false, { label: 'Undo', run: () => void db.undo() });
  } catch (error) { toast(errorText(error), true); }
}

export function ArchivePane() {
  const db = useDb(), id = db.database.id, [rows, setRows] = useState<Archived[] | null>(null), [needle, setNeedle] = useState('');
  const load = () => void store('databaseArchiveList', { id }).then(setRows, error => { setRows([]); toast(errorText(error), true); }); useEffect(load, [id, db.ready, db.data]);
  const shown = useMemo(() => (rows || []).filter(row => row.label.toLocaleLowerCase().includes(needle.trim().toLocaleLowerCase())), [rows, needle]);
  if (!rows) return <p className="dbHint">Loading…</p>;
  if (!rows.length) return <p className="dbHint">No archived rows. Archived rows leave every view but keep their pages; they are not in the trash.</p>;
  return <div className="dbArchiveList" role="list" aria-label="Archived rows">
    <span className="dbSearch"><Search size={14}/><input aria-label="Search the archive" placeholder="Search archived rows" value={needle} onChange={event => setNeedle(event.target.value)}/></span>
    {shown.map(row => <div key={row.id} role="listitem"><span>{row.label}<small> · {new Date(row.archivedAt).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
      {row.pageId && <button type="button" aria-label={`Open ${row.label}`} title="Open" onClick={() => db.openRow({ id: row.id, pageId: row.pageId, values: {} }, 'side')}><PanelRight size={13}/></button>}
      <button type="button" aria-label={`Restore ${row.label}`} onClick={() => void archiveRows(db, [row.id], false).then(load)}><ArchiveRestore size={13}/> Restore</button></div>)}
    {shown.length > 1 && <button type="button" onClick={() => void archiveRows(db, shown.map(row => row.id), false).then(load)}><ArchiveRestore size={13}/> Restore all {shown.length}</button>}
  </div>;
}
