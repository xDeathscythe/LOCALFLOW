import { lazy, Suspense, useEffect, useState } from 'react';
import { BadgeCheck, CornerUpLeft, MessageSquare } from 'lucide-react';
import type { PagePresentation } from '../../lib/workspace';
import { dateKey } from '../../lib/dates';
import { DatePicker } from './DatePicker';
import { PageIcon } from './PageIcon';
import { useComments } from './blocks/comment-store';
import { usePages, localUser, loadPeople } from './blocks/pages';
import { callNotes } from './blocks/platform';
import { below, moveFocus, Popover, type Anchor } from './blocks/Popover';
import './blocks/page.css';

const PageComments = lazy(() => import('./Comments').then(module => ({ default: module.PageComments })));

export type Backlink = { id: string; title: string; blockId?: string; text?: string; kind?: 'link' | 'mention' | 'relation' };
export const isVerified = (look?: PagePresentation) => look?.verification?.state === 'verified' && (!look.verification.until || look.verification.until >= dateKey(new Date()));

function BacklinkList({ links, open }: { links: Backlink[]; open: (id: string) => void }) {
  const pages = usePages();
  return <div className="noteBacklinks" role="list" onKeyDown={moveFocus}>{links.map((link, index) => <button key={`${link.id}-${link.blockId}-${index}`} type="button" role="listitem" onClick={() => open(link.blockId ? `${link.id}#block-${link.blockId}` : link.id)}><PageIcon value={pages.get(link.id)?.presentation} kind="note" size={15}/><span><strong>{link.title}</strong>{link.text && <small>{link.text}</small>}</span></button>)}</div>;
}

/** What belongs to a page but is not its text: verification, backlinks and the discussions at the top. */
export function PageMeta({ noteId, value = {}, revision, editable = true, change, onOpenNote }: { noteId: string; value?: PagePresentation; /** reloads the backlinks */ revision?: string; editable?: boolean; change: (value: PagePresentation) => void; onOpenNote: (id: string) => void }) {
  const [links, setLinks] = useState<Backlink[]>([]), [panel, setPanel] = useState<{ kind: 'links' | 'verify' | 'until'; anchor: Anchor } | null>(null), [writing, setWriting] = useState(false);
  const threads = useComments(noteId).filter(thread => thread.kind === 'page'), pages = usePages(), look = value, owner = look.owner || '';
  useEffect(() => { let live = true; void loadPeople(); void callNotes<Backlink[]>('backlinks', { id: noteId }).then(found => { if (live && Array.isArray(found)) setLinks(found); }).catch(() => { /* Without the workspace index there is no list. */ }); return () => { live = false; }; }, [noteId, pages, revision]);
  useEffect(() => { setWriting(false); const add = () => setWriting(true); window.addEventListener('localflow-page-comment', add); return () => window.removeEventListener('localflow-page-comment', add); }, [noteId]);
  const verified = isVerified(look), showWiki = look.wiki || look.verification || owner, showLinks = look.backlinks !== 'off' && links.length > 0;
  const verify = (until?: string) => { change({ ...look, owner: owner || localUser().name, verification: { state: 'verified', by: localUser().name, at: new Date().toISOString(), ...(until ? { until } : {}) } }); setPanel(null); };
  const inDays = (days: number) => { const date = new Date(); date.setDate(date.getDate() + days); return dateKey(date); };
  return <div className="notePageMeta">
    {(showWiki || (showLinks && look.backlinks !== 'expanded') || (look.comments !== 'off' && !threads.length && !writing)) && <div className="notePageMetaRow">
      {showWiki && <><button type="button" aria-label="Verification" data-verified={verified} disabled={!editable} onClick={event => setPanel({ kind: 'verify', anchor: below(event.currentTarget) })}><BadgeCheck size={14}/>{verified ? look.verification!.until ? `Verified until ${look.verification!.until}` : 'Verified' : look.verification?.state === 'verified' ? 'Verification expired' : 'Not verified'}</button>
        <label className="notePageOwner">Owner<input aria-label="Page owner" placeholder="Nobody" readOnly={!editable} defaultValue={owner} key={owner} maxLength={200} onBlur={event => { if (event.target.value.trim() !== owner) change({ ...look, owner: event.target.value.trim() }); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}/></label></>}
      {showLinks && look.backlinks !== 'expanded' && <button type="button" aria-haspopup="dialog" onClick={event => setPanel({ kind: 'links', anchor: below(event.currentTarget) })}><CornerUpLeft size={13}/>{links.length} {links.length === 1 ? 'backlink' : 'backlinks'}</button>}
      {look.comments !== 'off' && !threads.length && !writing && <button type="button" className="notePageMetaQuiet" onClick={() => setWriting(true)}><MessageSquare size={13}/>Add comment</button>}
    </div>}
    {showLinks && look.backlinks === 'expanded' && <section aria-label="Backlinks"><small>{links.length} {links.length === 1 ? 'backlink' : 'backlinks'}</small><BacklinkList links={links} open={onOpenNote}/></section>}
    {look.comments !== 'off' && (threads.length > 0 || writing) && <Suspense fallback={null}><PageComments pageId={noteId} focusNew={writing} onOpenNote={onOpenNote}/></Suspense>}
    {panel && <Popover anchor={panel.anchor} close={() => setPanel(null)} label={panel.kind === 'links' ? 'Backlinks' : 'Verification'} className={panel.kind === 'verify' ? 'noteSmallMenu' : ''}>
      {panel.kind === 'links' ? <BacklinkList links={links} open={id => { setPanel(null); onOpenNote(id); }}/> : panel.kind === 'until' ? <DatePicker options={{ range: false, time: false, timeZone: false, reminder: false, clear: false }} value={{ start: look.verification?.until || inDays(90) }} onChange={date => { if (date?.start) verify(date.start.slice(0, 10)); }} close={() => setPanel(null)}/>
        : <div onKeyDown={moveFocus}><small>Verify this page</small>{([['For 7 days', 7], ['For 30 days', 30], ['For 90 days', 90]] as const).map(([label, days]) => <button key={label} type="button" onClick={() => verify(inDays(days))}>{label}</button>)}<button type="button" onClick={() => setPanel({ ...panel, kind: 'until' })}>Until a date…</button><button type="button" onClick={() => verify()}>For ever</button>{look.verification && <><hr/><button type="button" onClick={() => { change({ ...look, verification: { state: 'unverified' } }); setPanel(null); }}>Remove verification</button></>}</div>}
    </Popover>}
  </div>;
}
