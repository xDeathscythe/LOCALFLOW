// Discussions of rows in views: a mark with the number of open threads in cells and on cards, a popover to read and
// write them (on the row or on one property value), and reactions on the row itself for feed posts.
import { lazy, Suspense, useEffect, useState } from 'react';
import { MessageSquare, SmilePlus } from 'lucide-react';
import type { DatabaseRow, Property } from '../../../lib/database';
import { errorText, store, toast } from './api';
import { Popover, anchorOf, type Anchor } from './ui';
import '../../../styles/database-parity.css';

const PageComments = lazy(() => import('../Comments').then(module => ({ default: module.PageComments })));
/** Property types whose values take comments: not the name, computed values, buttons or IDs. */
export const commentable = (property: Property) => !['title', 'formula', 'rollup', 'button', 'unique_id', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by'].includes(property.type);

type Counts = { all: number; page: number; properties: Record<string, number> };
const counts = new Map<string, Counts>(), listeners = new Set<() => void>(); const seen = new Set<string>(); let wanted = new Set<string>(), timer: ReturnType<typeof setTimeout> | undefined;
const notify = () => listeners.forEach(listener => listener());
/** Reads the numbers of these pages again, together, a moment later. */
export function refreshComments(pageIds: string[]) { for (const id of pageIds) wanted.add(id); clearTimeout(timer); timer = setTimeout(() => { const ids = [...wanted]; wanted = new Set(); if (!ids.length) return; void store('rowComments', { pageIds: ids }).then(result => { for (const id of ids) { if (result[id]) counts.set(id, result[id]); else counts.delete(id); } notify(); }, () => {}); }, 60); }
if (typeof window !== 'undefined' && window.localflow?.onNiwaEvent) window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && event.ids?.length) { const known = event.ids.filter(id => counts.has(id) || seen.has(id)); if (known.length) refreshComments(known); } });
function useCounts(pageId?: string) {
  const [, tick] = useState(0);
  useEffect(() => { if (!pageId) return; const listener = () => tick(value => value + 1); listeners.add(listener); if (!seen.has(pageId)) { seen.add(pageId); refreshComments([pageId]); } return () => { listeners.delete(listener); }; }, [pageId]);
  return pageId ? counts.get(pageId) : undefined;
}

/** Shown only when there is an open discussion: on the row (no property) or on this property value. */
export function CommentMark({ pageId, property, label }: { pageId?: string; property?: Property; label?: string }) {
  const entry = useCounts(pageId), [anchor, setAnchor] = useState<Anchor | null>(null), count = !entry ? 0 : property ? entry.properties[property.id] || 0 : entry.page;
  if (!pageId || (!count && !anchor)) return null;
  return <><button type="button" className="dbCommentMark" tabIndex={-1} aria-label={`${count} ${count === 1 ? 'comment' : 'comments'}${property ? ` on ${property.name}` : ''}${label ? ` of ${label}` : ''}`} title={property ? `Comments on ${property.name}` : 'Comments'} onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setAnchor(anchorOf(event)); }}><MessageSquare size={11}/>{count}</button>
    {anchor && <CommentPopover pageId={pageId} property={property} anchor={anchor} close={() => setAnchor(null)}/>}</>;
}
export function CommentPopover({ pageId, property, anchor, close }: { pageId: string; property?: Property; anchor: Anchor; close: () => void }) {
  return <Popover label={property ? `Comments on ${property.name}` : 'Comments on this row'} anchor={anchor} close={() => { refreshComments([pageId]); close(); }} width={360} className="dbCommentPopover"><Suspense fallback={<p className="dbHint">Loading…</p>}><PageComments pageId={pageId} property={property?.id} focusNew/></Suspense></Popover>;
}

const choices = ['👍', '❤️', '🎉', '😄', '👀', '🚀', '✅', '🙏'];
/** Reactions on a row itself; a feed shows them below each post. */
export function RowReactions({ row, me }: { row: DatabaseRow; me: string }) {
  const [value, setValue] = useState<Record<string, string[]>>({}), [anchor, setAnchor] = useState<Anchor | null>(null), pageId = row.pageId;
  useEffect(() => { if (pageId) void store('rowReactions', { pageIds: [pageId] }).then(result => setValue(result[pageId] || {}), () => {}); }, [pageId]);
  if (!pageId) return null;
  const react = (emoji: string) => { setAnchor(null); void store('rowReact', { pageId, emoji, by: me }).then(setValue, error => toast(errorText(error), true)); };
  return <div className="dbReactions" role="group" aria-label="Reactions">{Object.entries(value).map(([emoji, people]) => <button key={emoji} type="button" aria-pressed={people.includes(me)} aria-label={`${emoji} ${people.length}`} title={people.join(', ')} onClick={() => react(emoji)}><span aria-hidden>{emoji}</span>{people.length}</button>)}
    <button type="button" aria-label="React to this post" title="Add reaction" onClick={event => setAnchor(anchorOf(event))}><SmilePlus size={13}/></button>
    {anchor && <Popover label="Reactions" anchor={anchor} close={() => setAnchor(null)}><div className="dbReactionPick">{choices.map(emoji => <button key={emoji} type="button" aria-label={`React with ${emoji}`} onClick={() => react(emoji)}>{emoji}</button>)}</div></Popover>}</div>;
}
