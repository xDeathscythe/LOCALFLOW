import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { FilePlus2, NotebookPen, X } from 'lucide-react';
import { NoteEditor } from './NoteEditor';
import { startWindowDrag } from '../lib/desktop';
import { QuickNoteDraft, type NoteBody } from '../lib/quick-note';
import type { MarkdownNote } from '../lib/workspace';
import '../styles/quick-note.css';

const { Motion, springs } = window.LocalFlowSpring;
// The native glass behind the note follows each painted frame; only the newest one is sent.
const glass = { next: null as null | { scale: number; opacity: number }, sending: false };
async function moveGlass(scale: number, opacity: number) {
  glass.next = { scale, opacity };
  if (glass.sending) return;
  glass.sending = true;
  try { while (glass.next) { const next = glass.next; glass.next = null; await native('quick-note-shape', next); } }
  catch (error) { console.error(error); } finally { glass.sending = false; }
}
const native = <T = void,>(method: string, ...args: unknown[]) => invoke<T>('native_call', { method, args });
const isMac = navigator.platform.startsWith('Mac');
// After this pause the shortcut starts a new note instead of continuing the last one.
const CONTINUE_MS = 5 * 60_000;
// The folding note is invisible by then.
const FOLD_MS = 260;
const SAVE_MS = 650;

export function QuickNote() {
  const [body, setBody] = useState<NoteBody & { version: number }>({ content: '', version: 0 });
  const [status, setStatus] = useState(''), [error, setError] = useState('');
  const surface = useRef<HTMLElement>(null), content = useRef<HTMLDivElement>(null);
  const draft = useRef<QuickNoteDraft>(null!);
  draft.current ||= new QuickNoteDraft({
    read: id => window.localflow.notesRead(id),
    create: value => window.localflow.notesCreate(value) as Promise<MarkdownNote>,
    save: value => window.localflow.notesSave(value),
  });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const opened = useRef(0), open = useRef(false), closedAt = useRef(0);
  const motion = useRef<InstanceType<typeof Motion<'open' | 'content'>> | null>(null);

  const show = (next: NoteBody) => setBody(current => ({ ...next, version: current.version + 1 }));
  const report = (reason: unknown) => { setStatus(''); setError(reason instanceof Error ? reason.message : String(reason)); };
  const save = async () => {
    clearTimeout(timer.current);
    if (!draft.current.dirty) return;
    setStatus('Saving…');
    await draft.current.flush();
    setError(''); setStatus(draft.current.note ? 'Saved in Notes' : '');
  };
  const changed = (read: () => NoteBody) => {
    draft.current.change(read);
    clearTimeout(timer.current);
    // An image can finish loading after the note was closed.
    timer.current = setTimeout(() => void save().catch(report), open.current ? SAVE_MS : 0);
  };
  const focus = () => surface.current?.querySelector<HTMLElement>('.noteProse')?.focus();
  const startNew = async () => {
    try { await draft.current.startNew(); show({ content: '' }); setStatus(''); setError(''); } catch (reason) { report(reason); }
    focus();
  };
  const reveal = (sequence: number) => {
    if (sequence < opened.current) return;
    opened.current = sequence;
    const continued = open.current;
    open.current = true;
    motion.current!.to('open', 1, springs.grow);
    motion.current!.show('content', true);
    focus();
    if (continued) return;
    if (draft.current.note && Date.now() - closedAt.current > CONTINUE_MS) void startNew();
    else void draft.current.refresh().then(next => { if (next) show(next); }).catch(report);
  };
  const close = async () => {
    if (!open.current) return;
    open.current = false; closedAt.current = Date.now();
    const sequence = opened.current, saved = save();
    motion.current!.to('open', 0, springs.shrink);
    motion.current!.show('content', false);
    void native('quick-note-release').catch(console.error);
    try {
      await Promise.all([saved, new Promise(resolve => setTimeout(resolve, motion.current!.reduced() ? 0 : FOLD_MS))]);
      if (!open.current) await native('quick-note-hide', sequence);
    } catch (reason) {
      // Text that could not be saved stays on screen.
      if (!open.current) reveal(sequence);
      report(reason);
    }
  };
  const openInNotes = async () => {
    try { await save(); if (draft.current.note) { await native('quick-note-reveal', draft.current.note.id); await close(); } } catch (reason) { report(reason); }
  };
  const actions = { reveal, close, save, startNew, show, report };
  const latest = useRef(actions); latest.current = actions;

  useEffect(() => {
    const paint = (value: { open: number; content: number }) => {
      if (!surface.current || !content.current) return;
      const scale = .9 + .1 * value.open, opacity = Math.min(1, Math.max(0, value.open * 1.5));
      surface.current.style.transform = `scale(${scale})`;
      surface.current.style.opacity = String(opacity);
      content.current.style.opacity = String(value.content);
      void moveGlass(scale, opacity);
    };
    motion.current = new Motion({ open: 0, content: 0 }, paint);
    const listeners = [
      listen<number>('quick-note-open', ({ payload }) => latest.current.reveal(payload)),
      listen('quick-note-close', () => void latest.current.close()),
      listen<string>('appearance', ({ payload }) => { document.documentElement.dataset.theme = payload; paint(motion.current!.values()); }),
    ];
    void Promise.all(listeners).then(() => native<number | null>('quick-note-ready')).then(sequence => { if (sequence) latest.current.reveal(sequence); }).catch(console.error);
    const stopNotes = window.localflow.onNiwaEvent(event => {
      if (event.type === 'notes-changed') void draft.current.refresh(event.ids).then(next => { if (next) latest.current.show(next); }).catch(latest.current.report);
    });
    const saveBeforeQuit = (event: Event) => {
      event.preventDefault();
      const { resolve, reject } = (event as CustomEvent).detail;
      void latest.current.save().then(resolve, reject);
    };
    // Escape first belongs to an open menu or dialog of the editor, or to an input method.
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const command = (isMac ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey;
      if (event.key === 'Escape' && !document.querySelector('[role=menu], [role=dialog]')) { event.preventDefault(); void latest.current.close(); }
      else if (command && event.key.toLowerCase() === 'w') { event.preventDefault(); void latest.current.close(); }
      else if (command && event.key.toLowerCase() === 'n') { event.preventDefault(); void latest.current.startNew(); }
    };
    window.addEventListener('localflow-save-before-quit', saveBeforeQuit);
    window.addEventListener('keydown', key, true);
    return () => {
      stopNotes(); for (const listener of listeners) void listener.then(stop => stop());
      window.removeEventListener('localflow-save-before-quit', saveBeforeQuit);
      window.removeEventListener('keydown', key, true);
    };
  }, []);

  const command = isMac ? '⌘' : 'Ctrl+';
  return <main className="quickNote" ref={surface} aria-label="Quick note">
    <div className="quickNoteContent" ref={content}>
      <header onPointerDown={startWindowDrag}>
        <span role="status">{status}</span>
        <div className="notePageCommands">
          <button title={`New note (${command}N)`} aria-label="New note" onClick={() => void startNew()}><FilePlus2 size={15} /></button>
          <button title="Open in LocalFlow" aria-label="Open in LocalFlow" disabled={!status} onClick={() => void openInNotes()}><NotebookPen size={15} /></button>
          <button title="Close (Esc)" aria-label="Close" onClick={() => void close()}><X size={15} /></button>
        </div>
      </header>
      {error && <p className="quickNoteError" role="alert">{error}<button onClick={() => void save().catch(report)}>Try again</button></p>}
      <NoteEditor content={body.content} document={body.document} loadVersion={body.version} onChange={changed} />
    </div>
  </main>;
}
