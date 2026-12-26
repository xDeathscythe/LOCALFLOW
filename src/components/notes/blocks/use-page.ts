import { useEffect, useRef, useState } from 'react';
import type { MarkdownNote } from '../../../lib/workspace';
import { message } from './platform';
import { afterSave } from '../../../lib/saved-page';
import { draftJournal, restoredDraft, type DraftEntry } from '../../../lib/features-drafts';

type Body = Pick<MarkdownNote, 'content' | 'document'>;
const SAVE_MS = 650;
/** Loads one page, saves its changes in order, follows changes from elsewhere and keeps the text when a save fails. */
export function usePageDraft(noteId: string) {
  const [note, setNote] = useState<MarkdownNote | null>(null), [version, setVersion] = useState(0), [saved, setSaved] = useState(true), [error, setError] = useState(''), [missing, setMissing] = useState(false);
  const draft = useRef<MarkdownNote | null>(null), editor = useRef<(() => Body) | null>(null), dirty = useRef(false), saving = useRef<Promise<void> | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), id = useRef(noteId);
  const journal = useRef(draftJournal()).current, keep = () => { const at = draft.current?.id; if (at) journal.keep(() => draft.current?.id === at ? { ...draft.current, ...editor.current?.() } as DraftEntry : null); };
  const materialize = () => { if (editor.current && draft.current) { draft.current = { ...draft.current, ...editor.current(), html: undefined }; editor.current = null; } };
  const show = (value: MarkdownNote | null) => { editor.current = null; draft.current = value; dirty.current = false; setNote(value); setSaved(true); setVersion(current => current + 1); };
  const flush = async (): Promise<void> => {
    clearTimeout(timer.current); if (saving.current) { await saving.current; return dirty.current ? flush() : undefined; }
    if (!dirty.current || !draft.current) return;
    const task = (async () => {
      while (dirty.current && draft.current) {
        materialize(); const before = draft.current; if (!before.label.trim()) return;
        const result = await window.localflow.notesSave(before);
        if (draft.current?.id !== before.id) return;
        const unchanged = draft.current === before && !editor.current;
        draft.current = afterSave(draft.current, before, result, unchanged); dirty.current = !unchanged; setNote(draft.current); setSaved(unchanged); if (unchanged) journal.drop(before.id);
      }
      setError('');
    })();
    saving.current = task; try { await task; } catch (failure) { materialize(); setError(message(failure)); throw failure; } finally { saving.current = null; }
  };
  const latest = useRef(flush); latest.current = flush;
  const schedule = () => { clearTimeout(timer.current); timer.current = setTimeout(() => void latest.current().catch(() => {}), SAVE_MS); };
  const edited = (read: () => Body) => { editor.current = read; dirty.current = true; setSaved(false); schedule(); keep(); };
  const change = (patch: Partial<Pick<MarkdownNote, 'label' | 'presentation'>>) => { if (!draft.current) return; draft.current = { ...draft.current, ...patch }; dirty.current = true; setNote(draft.current); setSaved(false); schedule(); keep(); };
  const reload = async () => { show(await window.localflow.notesRead(noteId)); setError(''); };
  useEffect(() => {
    let live = true; id.current = noteId; setMissing(false); setError('');
    void window.localflow.notesRead(noteId).then(async value => { const kept = await restoredDraft(value); if (!live) return; show(kept || value); if (kept) { dirty.current = true; setSaved(false); schedule(); } }).catch(failure => { if (live) { if (/Note not found/.test(String(failure))) setMissing(true); else setError(message(failure)); } });
    const off = window.localflow.onNiwaEvent(event => {
      if (event.type !== 'notes-changed' || (event.ids?.length && !event.ids.includes(noteId)) || dirty.current || saving.current) return;
      const before = draft.current;
      void window.localflow.notesRead(noteId).then(next => { if (live && draft.current === before && !dirty.current && next.revision !== before?.revision) show(next); }).catch(failure => { if (live && /Note not found/.test(String(failure))) { show(null); setMissing(true); } });
    });
    // Several open pages save before the window closes; the last answer counts, so each one waits for the others.
    const quit = (event: Event) => {
      if (!dirty.current && !saving.current) return;
      event.preventDefault();
      const detail = (event as CustomEvent).detail, { resolve, reject } = detail, mine = latest.current(), finish = () => void mine.then(resolve, reject); let shared = false;
      Object.defineProperty(detail, 'resolve', { configurable: true, get: () => { shared = true; return finish; } });
      setTimeout(() => { if (!shared) finish(); });
    };
    window.addEventListener('localflow-save-before-quit', quit, true);
    return () => { live = false; off(); window.removeEventListener('localflow-save-before-quit', quit, true); void latest.current().catch(console.error); };
  }, [noteId]);
  return { note: note?.id === noteId ? note : null, version, saved, error, missing, edited, change, flush, reload };
}
