// What a new, empty database offers: ready setups, a CSV file, or the rows of another database.
import { useState } from 'react';
import { Database, FileSpreadsheet, Table2 } from 'lucide-react';
import type { DatabaseView } from '../../../lib/database';
import { call, errorText, store, toast } from './api';
import { CsvImport } from './CsvImport';
import { DatabaseList } from './menus';
import { suggestSetups, type Setup } from './setups';
import { anchorOf, Menu, type Anchor } from './ui';
import { ViewIcon } from './values';
import { useDb } from './useDatabase';

const dismissed = new Set<string>();
export function Start({ label, renamed }: { label: string; renamed: () => void }) {
  const db = useDb(), [, redraw] = useState(0), [csv, setCsv] = useState(false), [anchor, setAnchor] = useState<Anchor | null>(null), [source, setSource] = useState<{ id: string; label: string; views: DatabaseView[]; anchor: Anchor } | null>(null);
  const empty = !db.locked && db.holder === db.database.id && db.database.properties.length === 1 && !db.total && !db.loading && !db.search && db.container.views.length === 1 && !db.container.views[0].filter && !dismissed.has(db.holder); if (!empty && !csv) return null;
  const use = (setup: Setup) => { const { properties, views } = setup.build(); void db.patchStructure(db.holder, () => ({ properties: [{ ...properties[0], id: db.database.properties[0].id }, ...properties.slice(1)], views })).then(async () => { db.selectView(views[0].id); await call('databaseLook', { id: db.holder, look: { iconText: setup.icon } }); renamed(); }, () => {}); };
  /** The database becomes a window on another one: only the views of that one stay. */
  const link = (view?: DatabaseView) => { const { id, label } = source!, old = db.container.views[0].id; void db.write(db.holder, revision => store('databaseAddSource', { id: db.holder, revision, sourceId: id, name: view?.name || label })).then(async result => { const { id: gone, sourceId, defaultTemplate, ...look } = view || {} as DatabaseView; await db.patchStructure(db.holder, database => ({ views: database.views.filter(value => value.id !== old).map(value => value.id === result.viewId ? { ...value, ...look } : value), metadata: { linked: true } })); db.selectView(result.viewId); }).catch(error => toast(errorText(error), true)); };
  return <div className="dbStart" aria-label="Start this database"><div className="dbStartWays"><button type="button" onClick={() => { dismissed.add(db.holder); redraw(count => count + 1); }}><Table2 size={16}/>Empty table</button><button type="button" onClick={() => setCsv(true)}><FileSpreadsheet size={16}/>From a CSV file</button><button type="button" onClick={event => setAnchor(anchorOf(event))}><Database size={16}/>Show another database</button></div>
    <h4>Or start with a setup</h4><div className="dbSetups">{suggestSetups(label).map(setup => <button key={setup.id} type="button" onClick={() => use(setup)}><i aria-hidden>{setup.icon}</i><strong>{setup.name}</strong><span>{setup.text}</span></button>)}</div>{csv && <CsvImport close={() => setCsv(false)}/>}
    {anchor && <DatabaseList label="Show another database" anchor={anchor} close={() => setAnchor(null)} skip={db.holder} choose={(id, name) => { const at = anchor; void window.localflow.notesDatabasePage({ id, metadataOnly: true }).then(result => setSource({ id, label: name, views: result.database.views, anchor: at }), error => toast(errorText(error), true)); }}/>}
    {source && <Menu label={`Views of ${source.label}`} anchor={source.anchor} close={() => setSource(null)} items={[{ label: 'New table', icon: <ViewIcon type="table"/>, run: () => link() }, ...source.views.filter(view => !view.sourceId && !view.hidden && view.type !== 'dashboard').map((view, index) => ({ label: view.name, section: index ? undefined : 'Copy a view', icon: <ViewIcon type={view.type} icon={view.icon}/>, run: () => link(view) }))]}/>}</div>;
}
