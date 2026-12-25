import { LayoutTemplate, Upload } from 'lucide-react';
import type { DatabasePatch, DatabaseView, NotesDatabase } from '../../../lib/database';
import { viewIcon } from './view-icon';

const kinds = [['table', 'Table'], ['board', 'Board'], ['list', 'List'], ['gallery', 'Gallery'], ['calendar', 'Calendar'], ['timeline', 'Timeline'], ['form', 'Form']] as const;
export type StartKind = typeof kinds[number][0];
/** The first view of a new database, with the one property that view needs. */
export function startDatabase(type: StartKind, database: NotesDatabase): Pick<DatabasePatch, 'properties' | 'views'> {
  const view = database.views[0], make = (patch: Partial<DatabaseView>) => [{ ...view, name: kinds.find(([id]) => id === type)![1], type, ...patch }];
  if (type === 'board') return { properties: [...database.properties, { id: 'status', name: 'Status', type: 'status', options: [{ name: 'To do', color: 'gray', group: 'todo' }, { name: 'Doing', color: 'blue', group: 'in_progress' }, { name: 'Done', color: 'green', group: 'complete' }] }], views: make({ groupBy: 'status', group: { property: 'status' } }) };
  if (type === 'calendar' || type === 'timeline') return { properties: [...database.properties, { id: 'date', name: 'Date', type: 'date' }], views: make({ dateProperty: 'date' }) };
  return { views: make({}) };
}
/** True for a page with nothing in it yet: no text and no blocks such as tables, images or embeds. */
export function blankPage(note: { content: string; document?: { content?: { type?: string; content?: unknown[] }[] } | null }) { return !note.content.trim() && !(note.document?.content || []).some(node => node.type !== 'paragraph' || node.content?.length); }
/** What an empty page can become. It disappears with the first word. */
export function Starter({ label, choose, run, templates, startImport }: { label: string; choose: (kind: StartKind) => Promise<void>; run: (work: () => Promise<unknown>) => Promise<void>; templates: () => void; startImport: () => void }) {
  return <div className="wsStarter" role="group" aria-label={`Start ${label || 'this page'} with`}><span>Write below, or start with</span>{kinds.map(([id, name]) => { const Icon = viewIcon(id); return <button key={id} type="button" onClick={() => void run(() => choose(id))}><Icon size={14}/>{name}</button>; })}<button type="button" onClick={templates}><LayoutTemplate size={14}/>Template</button><button type="button" onClick={startImport}><Upload size={14}/>Import</button></div>;
}
