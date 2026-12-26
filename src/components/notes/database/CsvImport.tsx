// Reads a CSV file into the database: every column goes to a property, becomes a new one, or is left out.
import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { errorText, store, toast } from './api';
import type { Property } from '../../../lib/database';
import { editable, typeLabels } from './model';
import { Dialog, Field, Pick } from './ui';
import { PropertyIcon } from './values';
import { useDb } from './useDatabase';

type Preview = Awaited<ReturnType<typeof readPreview>>;
const readPreview = (value: { id: string; text: string; mapping?: Record<string, string>; key?: string }) => store('databaseImportCsv', { ...value, preview: true });
export function CsvImport({ close }: { close: () => void }) {
  const db = useDb(), id = db.database.id, input = useRef<HTMLInputElement>(null), [text, setText] = useState(''), [name, setName] = useState(''), [mapping, setMapping] = useState<Record<string, string>>({}), [key, setKey] = useState(''), [preview, setPreview] = useState<Preview | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (!text) return; let live = true; void readPreview({ id, text, mapping, ...(key ? { key } : {}) }).then(value => { if (live) { setPreview(value); setError(''); } }, failure => { if (live) setError(errorText(failure)); }); return () => { live = false; }; }, [text, mapping, key]);
  // Excel writes the text of older Windows programs; anything that is not UTF-8 is read that way.
  const read = async (file?: File) => { if (!file) return; const bytes = new Uint8Array(await file.arrayBuffer()); let content: string; try { content = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8', { fatal: true }).decode(bytes); } catch { content = new TextDecoder('windows-1252').decode(bytes); } setName(file.name); setMapping({}); setText(content); };
  const run = () => {
    setBusy(true); const properties = db.database.properties;
    void db.write(id, async revision => {
      const result = await store('databaseImportCsv', { id, revision, text, mapping, ...(key ? { key } : {}) }), { rowIds = [], before = [], after = [] } = result, grown = (result.columns || []).some(column => column.property && !properties.some(property => property.id === column.property));
      // The merge is one step to undo: its new rows go, updated values come back, new columns go again.
      const patch = (rows: typeof before) => rows.length ? db.write(id, next => window.localflow.notesDatabasePatch({ id, revision: next, rows })) : Promise.resolve();
      let added: Property[] = [];
      db.record({ label: 'Merge with CSV',
        undo: async () => { if (grown) added = (await window.localflow.notesDatabasePage({ id, metadataOnly: true })).database.properties.filter(property => !properties.some(item => item.id === property.id)); if (rowIds.length) await db.write(id, next => store('databaseRowsRemove', { id, revision: next, rowIds })); await patch(before); if (grown) await db.patchStructure(id, database => ({ properties: database.properties.filter(property => properties.some(item => item.id === property.id)) })); },
        redo: async () => { if (added.length) await db.patchStructure(id, database => ({ properties: [...database.properties, ...added.filter(property => !database.properties.some(item => item.id === property.id))] })); await patch(after); if (rowIds.length) await db.write(id, () => store('databaseRowsRestore', { id, rowIds })); } });
      toast(`${result.added} rows added${result.updated ? `, ${result.updated} updated` : ''}`, false, { label: 'Undo', run: () => void db.undo() }); return { revision: result.revision };
    }).then(close, failure => setError(errorText(failure))).finally(() => setBusy(false));
  };
  const targets = db.all.filter(property => editable(property) && property.type !== 'files');
  return <Dialog label="Merge with CSV" close={close} className="dbCsv"><header><strong>Merge with CSV</strong><button type="button" className="dbPrimary" disabled={!preview || busy} onClick={run}>{busy ? 'Reading…' : preview ? `Add ${preview.added}${preview.updated ? `, update ${preview.updated}` : ''}` : 'Add rows'}</button></header>
    <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv" hidden aria-label="CSV file" onChange={event => void read(event.target.files?.[0]).catch(failure => setError(errorText(failure)))}/><button type="button" data-autofocus className="dbAdd" onClick={() => input.current?.click()}><Upload size={14}/>{name || 'Choose a CSV file'}</button>{error && <p role="alert">{error}</p>}
    {preview && <><p className="dbHint">Choose where every column goes.</p><div className="dbCsvColumns">{preview.columns.map(column => { const value = mapping[column.name] ?? mapping[String(column.index)] ?? column.property ?? 'new'; return <div key={column.index}><div><strong>{column.name}</strong><small>{column.samples.slice(0, 3).join(' · ')}</small></div><Pick label={`Property for ${column.name}`} value={value} options={[{ value: 'new', label: `New ${typeLabels[column.type].toLowerCase()} property` }, { value: 'skip', label: 'Leave out' }, ...targets.map(property => ({ value: property.id, label: property.name, icon: <PropertyIcon property={property}/> }))]} change={next => setMapping({ ...Object.fromEntries(preview.columns.map(item => [String(item.index), mapping[String(item.index)] ?? item.property ?? 'new'])), [String(column.index)]: next })}/></div>; })}</div>
      <Field label="Update rows with the same"><Pick label="Match rows by" value={key} options={[{ value: '', label: 'Always add new rows' }, ...targets.map(property => ({ value: property.id, label: property.name }))]} change={setKey}/></Field></>}</Dialog>;
}
