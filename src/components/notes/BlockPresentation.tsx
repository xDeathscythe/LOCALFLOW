import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { ChevronLeft, ChevronRight, Heading, NotebookText, X } from 'lucide-react';
import { targetBlocks } from './blocks/block-ops';
import './presentation.css';

type Slide = { from: number; to: number; notes: string[] };
/** A toggle named "Notes" or "Speaker notes" holds what the speaker reads; it is not shown on the slide. */
const isNotes = (node: ProseNode) => node.type.name === 'details' && /^(speaker\s+)?notes?:?$/i.test(node.firstChild?.textContent.trim() || '');
const split = (mode: 'h1' | 'all') => (node: ProseNode) => node.type.name === 'horizontalRule' || (node.type.name === 'heading' && (mode === 'all' || node.attrs.level === 1));
const read = (key: string) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Only a preference. */ } };

/** Slides made from the live page, full size inside the window: a divider or a heading starts the next one. Toggles and videos keep working.
 *  `fromStart` presents the whole page with its title; otherwise it starts at the chosen block. */
export function BlockPresentation({ editor, title, close, fromStart = false }: { editor: Editor; title?: string; close: () => void; fromStart?: boolean }) {
  const [mode, setMode] = useState<'h1' | 'all'>(() => read('localflow.notes.slides-split') === 'all' ? 'all' : 'h1'), [notesShown, setNotesShown] = useState(() => read('localflow.notes.slides-notes') === 'on'), [help, setHelp] = useState(false);
  const [start] = useState(() => fromStart ? 0 : targetBlocks(editor.state)[0] ?? 0);
  const slides = useMemo(() => {
    const list: Slide[] = [], starts = split(mode), { doc } = editor.state, top = start && doc.resolve(start).depth ? doc.resolve(start).before(1) : start; let current: Slide | null = null;
    doc.forEach((node, offset) => {
      if (offset < top) return;
      if (starts(node)) { if (current && offset > current.from) list.push({ ...current, to: offset }); current = { from: node.type.name === 'horizontalRule' ? offset + node.nodeSize : offset, to: 0, notes: [] }; return; }
      current ||= { from: offset, to: 0, notes: [] }; if (isNotes(node)) current.notes.push(node.lastChild?.textBetween(0, node.lastChild.content.size, '\n', ' ') || '');
    });
    if (current && (current as Slide).from < doc.content.size) list.push({ ...(current as Slide), to: doc.content.size });
    return list.filter(slide => { let text = false; doc.forEach((node, offset) => { if (offset >= slide.from && offset < slide.to && !isNotes(node) && (node.textContent.trim() || node.isAtom || node.type.name === 'image')) text = true; }); return text; });
  }, [mode]);
  const cover = Boolean(title) && (fromStart || start === 0), total = slides.length + (cover ? 1 : 0), [index, setIndex] = useState(0), panel = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), at = Math.min(index, Math.max(0, total - 1)), slide = slides[cover ? at - 1 : at];
  useEffect(() => {
    panel.current?.focus(); const host = stage.current; if (!host) return; host.replaceChildren(); host.style.fontSize = ''; if (!slide) return;
    const { doc } = editor.state, body = document.createElement('div'); body.className = 'noteProse markdownBody'; doc.forEach((node, offset) => { if (offset < slide.from || offset >= slide.to || isNotes(node)) return; const element = editor.view.nodeDOM(offset); if (!(element instanceof HTMLElement)) return; const copy = element.cloneNode(true) as HTMLElement; copy.querySelectorAll('[data-note-ui]').forEach(item => item.remove()); body.append(copy); });
    // Drawings on canvas are not part of a copy.
    const sources = editor.view.dom.querySelectorAll('canvas'); body.querySelectorAll('canvas').forEach((canvas, position) => { const from = sources[position]; if (from) { canvas.width = from.width; canvas.height = from.height; canvas.getContext('2d')?.drawImage(from, 0, 0); } });
    body.addEventListener('click', event => { const toggle = (event.target as HTMLElement).closest<HTMLElement>('[data-type=details] > button'); if (toggle) { toggle.parentElement!.classList.toggle('is-open'); fit(); } });
    host.append(body); const fit = () => { let size = Math.min(44, Math.max(20, host.clientWidth / 30)); do { body.style.fontSize = `${size}px`; size -= 2; } while (size >= 14 && body.scrollHeight > host.clientHeight); }; fit(); const observer = new ResizeObserver(fit); observer.observe(host); return () => observer.disconnect();
  }, [at, slides, notesShown]);
  const step = (by: number) => setIndex(value => Math.max(0, Math.min(total - 1, value + by)));
  const toggleMode = () => { const next = mode === 'h1' ? 'all' : 'h1'; setMode(next); keep('localflow.notes.slides-split', next); setIndex(0); };
  const toggleNotes = () => { setNotesShown(value => { keep('localflow.notes.slides-notes', value ? 'off' : 'on'); return !value; }); };
  const notes = slide?.notes.filter(Boolean) || [];
  return createPortal(<div ref={panel} className="notePresentation" data-notes={notesShown || undefined} role="dialog" aria-modal="true" aria-label="Presentation" aria-roledescription="slides" tabIndex={-1} onKeyDown={event => {
    const key = event.key.toLowerCase(), typing = (event.target as HTMLElement).closest?.('input,textarea,select,[contenteditable=true]');
    if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); if (help) setHelp(false); else close(); return; } if (typing) return;
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(event.key) && (event.target === event.currentTarget || event.key.startsWith('Arrow') || event.key.startsWith('Page'))) { event.preventDefault(); step(1); }
    if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(event.key)) { event.preventDefault(); step(-1); } if (event.key === 'Home') setIndex(0); if (event.key === 'End') setIndex(total - 1);
    if (!event.metaKey && !event.ctrlKey && !event.altKey) { if (key === 'n') toggleNotes(); if (key === 'h') toggleMode(); if (event.key === '?') setHelp(value => !value); }
  }}>
    {cover && at === 0 ? <h1 className="notePresentationTitle">{title}</h1> : total ? <div ref={stage} className="notePresentationStage" aria-live="polite"/> : <p className="notePresentationEmpty">This page has nothing to show yet. Write something, then present again.</p>}
    {notesShown && <aside className="notePresentationNotes" aria-label="Speaker notes">{notes.length ? notes.map((text, position) => <p key={position}>{text}</p>) : <p className="notePresentationHint">No notes on this slide. Add a toggle named “Notes” to the slide; it is not shown to the audience.</p>}</aside>}
    {help && <div className="notePresentationHelp" role="note" aria-label="Keys"><dl><dt>→ Space Enter</dt><dd>Next slide</dd><dt>← Backspace</dt><dd>Previous slide</dd><dt>Home End</dt><dd>First, last slide</dd><dt>N</dt><dd>Speaker notes</dd><dt>H</dt><dd>New slide at every heading, or only at large headings and dividers</dd><dt>Esc</dt><dd>End the presentation</dd></dl></div>}
    <footer><button type="button" aria-label={mode === 'all' ? 'New slide only at large headings and dividers' : 'New slide at every heading'} aria-pressed={mode === 'all'} title={`${mode === 'all' ? 'Slides at every heading' : 'Slides at large headings and dividers'} (H)`} onClick={() => { toggleMode(); panel.current?.focus(); }}><Heading size={16}/></button><button type="button" aria-label="Speaker notes" aria-pressed={notesShown} title="Speaker notes (N)" onClick={() => { toggleNotes(); panel.current?.focus(); }}><NotebookText size={16}/></button><button type="button" aria-label="Keys" aria-pressed={help} title="Keys (?)" onClick={() => setHelp(value => !value)}>?</button>
      <button type="button" aria-label="Previous slide" disabled={!at} onClick={() => { step(-1); panel.current?.focus(); }}><ChevronLeft size={18}/></button><span>{Math.min(at + 1, Math.max(1, total))} / {Math.max(1, total)}</span><button type="button" aria-label="Next slide" disabled={at >= total - 1} onClick={() => { step(1); panel.current?.focus(); }}><ChevronRight size={18}/></button><button type="button" aria-label="Exit presentation" onClick={close}><X size={17}/></button></footer>
  </div>, document.body);
}
