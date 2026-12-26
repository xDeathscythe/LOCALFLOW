import { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowRight, Copy, FilePlus2, History, Lock, MessageSquare, Paintbrush, Pencil, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { PageUpdate } from '../../../lib/features-workspace';
import { dateKey, showDay, showMoment, showTime } from '../../../lib/dates';
import { PageIcon } from '../PageIcon';
import { errorText } from './data';
import { Dialog } from './parts';

const top = 'the top level';
const text = (item: PageUpdate): string => ({
  created: item.to ? `made this page in “${item.to}”` : 'made this page', edited: 'wrote on this page', look: 'changed how the page looks', renamed: `renamed “${item.from}” to “${item.to}”`, moved: `moved it from ${item.from ? `“${item.from}”` : top} to ${item.to ? `“${item.to}”` : top}`, trashed: 'moved it to the Trash', returned: 'took it back from the Trash', duplicated: `made it as a copy of “${item.from}”`,
  restored: `went back to the version ${item.name ? `“${item.name}”` : `of ${showMoment(item.version)}`}`, merged: `added the text of “${item.from}”`, archived: 'archived it', unarchived: 'took it out of the archive', locked: 'locked it', unlocked: 'unlocked it', commented: 'commented', replied: 'replied to a comment', resolved: 'resolved a comment', reopened: 'opened a comment again', uncommented: 'deleted a comment', values: `changed ${item.names?.join(', ') || 'properties'}`, structure: 'changed the properties or views',
}[item.kind]);
const icons = { created: FilePlus2, duplicated: Copy, renamed: Pencil, edited: Pencil, look: Paintbrush, moved: ArrowRight, merged: ArrowRight, trashed: Trash2, returned: Trash2, restored: History, archived: Archive, unarchived: Archive, locked: Lock, unlocked: Lock, commented: MessageSquare, replied: MessageSquare, resolved: MessageSquare, reopened: MessageSquare, uncommented: MessageSquare, values: SlidersHorizontal, structure: SlidersHorizontal };
/** What happened to a page, or to it and the pages inside. */
export function UpdatesDialog({ id, label, close, open }: { id: string; label: string; close: () => void; open: (ref: string) => void }) {
  const [inside, setInside] = useState(false), [items, setItems] = useState<PageUpdate[] | null>(null), [more, setMore] = useState(false), [error, setError] = useState('');
  const load = (before?: number) => window.localflow.notesCall('pageUpdates', { id, subpages: inside, before }).then(value => { setItems(current => before ? [...current || [], ...value.items] : value.items); setMore(value.more); }).catch(failure => setError(errorText(failure)));
  useEffect(() => { void load(); }, [id, inside]);
  const days = useMemo(() => { const map = new Map<string, PageUpdate[]>(); for (const item of items || []) { const key = dateKey(new Date(item.at)); map.set(key, [...map.get(key) || [], item]); } return [...map]; }, [items]);
  return <Dialog label={`Updates of “${label}”`} close={close} wide className="wsUpdates"><label className="wsCheck"><input type="checkbox" checked={inside} onChange={event => setInside(event.target.checked)}/>Also the pages inside</label>{error && <p role="alert" className="wsError">{error}</p>}
    {days.map(([day, list]) => <section key={day}><h4>{showDay(day, { length: 'long', weekday: 'long' })}</h4>{list.map(item => { const Icon = icons[item.kind], place = item.blockId ? `${item.pageId}#block-${item.blockId}` : item.pageId; return <article key={item.id}><Icon size={14}/><p><strong dir="auto">{item.by}</strong> {text(item)}{item.count > 1 && <small> · {item.count} saves</small>}{inside && item.page && item.pageId !== id && <button type="button" onClick={() => { close(); open(place); }}><PageIcon value={item} kind="note" size={13}/>{item.page}</button>}{item.text && <q dir="auto">{item.text}</q>}</p><time title={showMoment(item.at)}>{item.at - item.since > 60_000 ? `${showTime(item.since)} – ${showTime(item.at)}` : showTime(item.at)}</time></article>; })}</section>)}
    {items && !items.length && <p className="wsEmpty">Nothing is written down yet. LocalFlow notes from now on what happens to this page.</p>}{more && <button type="button" onClick={() => void load(items!.at(-1)!.id)}>Show earlier updates</button>}</Dialog>;
}
