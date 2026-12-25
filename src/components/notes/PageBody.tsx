// STAND-IN for the page body of the editor area (same path, same props); take the owner's file when merging.
import { useEffect, useRef, useState } from 'react';
import type { MarkdownNote } from '../../lib/workspace';
import { NoteEditor } from '../NoteEditor';
export function PageBody({ noteId, onOpenNote, compact }: { noteId: string; editable?: boolean; onOpenNote?: (id: string) => void; compact?: boolean }) {
  const [note, setNote] = useState<MarkdownNote | null>(null), [error, setError] = useState(''), latest = useRef<MarkdownNote | null>(null), read = useRef<(() => Pick<MarkdownNote, 'content' | 'document'>) | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), saving = useRef<Promise<void>>(Promise.resolve());
  const flush = () => { clearTimeout(timer.current); saving.current = saving.current.then(async () => { const now = latest.current; if (!now || !read.current) return; const content = read.current(); read.current = null; const result = await window.localflow.notesSave({ ...now, ...content, html: undefined }); latest.current = result; }).catch(failure => setError(String(failure))); return saving.current; };
  useEffect(() => { let live = true; void window.localflow.notesRead(noteId).then(value => { if (live) { latest.current = value; setNote(value); } }, failure => { if (live) setError(String(failure)); }); return () => { live = false; void flush(); }; }, [noteId]);
  const title = async (label: string) => { await flush(); const now = latest.current; if (!now || !label.trim() || label === now.label) return; latest.current = await window.localflow.notesSave({ ...now, label: label.trim() }); };
  if (error) return <p role="alert">{error}</p>; if (!note) return <p className="noteFolderState">Loading…</p>;
  return <div className="notePageBody" data-compact={compact || undefined}><input className="notePageBodyTitle" aria-label="Page title" defaultValue={note.label} onBlur={event => void title(event.target.value).catch(failure => setError(String(failure)))}/>
    <NoteEditor key={note.id} noteId={note.id} loadVersion={0} content={note.content} document={note.document} html={note.html} onOpenNote={onOpenNote} onChange={next => { read.current = next; clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 650); }}/></div>;
}
