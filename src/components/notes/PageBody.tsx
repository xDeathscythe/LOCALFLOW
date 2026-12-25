import { useEffect, useRef } from 'react';
import { NoteEditor } from '../NoteEditor';
import { PageDesign } from './PageDesign';
import { PageMeta } from './PageMeta';
import { usePageDraft } from './blocks/use-page';
import './blocks/page.css';

/** One page that loads, edits and saves itself: title, icon, cover, comments and text. For row peeks, templates and side peeks.
 *  `header` goes between the title and the comments, for example <RowProperties>. */
export function PageBody({ noteId, editable = true, onOpenNote, compact = false, showTitle = true, blockTarget, header, onStatus }: { noteId: string; editable?: boolean; onOpenNote?: (id: string) => void; compact?: boolean; showTitle?: boolean; blockTarget?: string; header?: React.ReactNode; onStatus?: (state: 'saved' | 'saving' | 'error') => void }) {
  const page = usePageDraft(noteId), { note } = page, title = useRef<HTMLTextAreaElement>(null), root = useRef<HTMLDivElement>(null);
  const canEdit = editable && !note?.presentation?.locked, look = note?.presentation || {};
  useEffect(() => { onStatus?.(page.error ? 'error' : page.saved ? 'saved' : 'saving'); }, [page.saved, page.error]);
  useEffect(() => { if (note && canEdit && showTitle && /^Untitled( \d+)?$/.test(note.label) && !note.content.trim()) title.current?.select(); }, [note?.id]);
  const open = onOpenNote || ((id: string) => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })));
  if (page.missing) return <p className="notePageBodyState">This page was deleted or moved to Trash.</p>;
  if (!note) return <p className="notePageBodyState" role={page.error ? 'alert' : undefined}>{page.error || 'Loading page…'}</p>;
  return <div ref={root} className="notePageBody" data-compact={compact} data-page-font={look.font || 'default'} data-page-small={Boolean(look.small)} data-page-wide={Boolean(look.wide)}>
    {page.error && <div className="notePageBodyError" role="alert"><span>{page.error}</span><button type="button" onClick={() => void page.flush().catch(() => {})}>Try again</button><button type="button" onClick={() => void page.reload()}>Reload saved page</button></div>}
    {showTitle && <><PageDesign value={note.presentation} editable={canEdit} change={presentation => page.change({ presentation })}/>
      <header className="noteEditorHeader"><textarea ref={title} className="noteTitleInput" rows={1} aria-label="Page title" placeholder="Untitled" readOnly={!canEdit} value={note.label} onChange={event => page.change({ label: event.target.value.replace(/[\r\n]+/g, ' ').slice(0, 300) })}
        onKeyDown={event => { if ((event.key === 'Enter' && !event.nativeEvent.isComposing) || (event.key === 'ArrowDown' && event.currentTarget.selectionEnd === event.currentTarget.value.length)) { event.preventDefault(); root.current?.querySelector<HTMLElement>('.noteProse')?.focus(); } }}/></header></>}
    {header}
    {showTitle && <PageMeta noteId={noteId} value={note.presentation} revision={note.revision} editable={canEdit} change={presentation => page.change({ presentation })} onOpenNote={open}/>}
    <NoteEditor key={noteId} noteId={noteId} loadVersion={page.version} content={note.content} document={note.document} html={note.html} editable={canEdit} blockTarget={blockTarget} onOpenNote={open} onChange={page.edited}/>
  </div>;
}
