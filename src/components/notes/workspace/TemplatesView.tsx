import { useMemo, useState } from 'react';
import { Database, FileText } from 'lucide-react';
import type { NoteNode } from '../../../lib/workspace';
import { errorText, findNode } from './data';
import { PagePicker, ViewHeading } from './parts';
import { starterTemplates, useTemplate as makeTemplate, type StarterTemplate } from './templates';

export function TemplatesView({ items, open }: { items: NoteNode[]; open: (id: string) => Promise<void> | void }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [parent, setParent] = useState<string>(), [choosing, setChoosing] = useState(false), [query, setQuery] = useState('');
  const groups = useMemo(() => { const map = new Map<string, StarterTemplate[]>(); for (const template of starterTemplates) if (`${template.name} ${template.description}`.toLowerCase().includes(query.toLowerCase())) map.set(template.group, [...(map.get(template.group) || []), template]); return [...map]; }, [query]);
  const make = async (template: StarterTemplate) => { setBusy(template.id); setError(''); try { await open(await makeTemplate(template, parent)); } catch (failure) { setError(errorText(failure)); } finally { setBusy(''); } };
  return <div className="wsView"><ViewHeading title="Templates" note="Pages and databases to start from. Change them as you like."><button type="button" onClick={() => setChoosing(true)}>Place: {parent ? findNode(items, parent)?.label || 'Page' : 'top level'}</button></ViewHeading>
    <div className="wsToolbar"><label className="wsSearchField"><input aria-label="Search templates" placeholder="Search templates" value={query} onChange={event => setQuery(event.target.value)}/></label></div>{error && <p role="alert" className="wsError">{error}</p>}
    {groups.map(([group, list]) => <section key={group} className="wsTemplates"><h3>{group}</h3><div className="wsCards">{list.map(template => <button key={template.id} type="button" aria-label={`Use template ${template.name}`} disabled={Boolean(busy)} onClick={() => void make(template)}><span className="wsTemplateIcon">{template.icon}</span><strong>{template.name}</strong><small>{busy === template.id ? 'Making it…' : template.description}</small><i>{template.databases ? <Database size={12}/> : <FileText size={12}/>}{template.databases ? template.bare ? 'Database' : 'Page with database' : 'Page'}</i></button>)}</div></section>)}{!groups.length && <p className="wsEmpty">No template matches.</p>}
    {choosing && <PagePicker items={items} label="Place of the new page" root="Top level" kinds={['note', 'folder']} close={() => setChoosing(false)} choose={id => { setParent(id); setChoosing(false); }}/>}
  </div>;
}
