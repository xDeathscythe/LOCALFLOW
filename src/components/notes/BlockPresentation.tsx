import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { targetBlocks } from './blocks/block-ops';

/** Full-screen slides made from the live page: a divider or a heading 1 starts the next one. Toggles and videos keep working. */
export function BlockPresentation({ editor, title, close }: { editor: Editor; title?: string; close: () => void }) {
  const [slides] = useState(() => {
    const [start = 0] = targetBlocks(editor.state), list: { from: number; to: number }[] = []; let from = -1; const { doc } = editor.state, top = doc.resolve(start).depth ? doc.resolve(start).before(1) : start;
    doc.forEach((node, offset) => { if (offset < top) return; const divider = node.type.name === 'horizontalRule', heading = node.type.name === 'heading' && node.attrs.level === 1; if (divider || heading) { if (from >= 0 && offset > from) list.push({ from, to: offset }); from = divider ? offset + node.nodeSize : offset; } else if (from < 0) from = offset; });
    if (from >= 0 && from < doc.content.size) list.push({ from, to: doc.content.size }); return list.filter(slide => doc.textBetween(slide.from, slide.to, '', '•').trim());
  });
  const cover = Boolean(title) && targetBlocks(editor.state)[0] === 0, total = slides.length + (cover ? 1 : 0), [index, setIndex] = useState(0), panel = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), slide = slides[cover ? index - 1 : index];
  useEffect(() => {
    panel.current?.focus(); const host = stage.current; if (!host) return; host.replaceChildren(); host.style.fontSize = ''; if (!slide) return;
    const { doc } = editor.state, body = document.createElement('div'); body.className = 'noteProse markdownBody'; doc.forEach((_node, offset) => { if (offset < slide.from || offset >= slide.to) return; const element = editor.view.nodeDOM(offset); if (!(element instanceof HTMLElement)) return; const copy = element.cloneNode(true) as HTMLElement; copy.querySelectorAll('[data-note-ui]').forEach(node => node.remove()); body.append(copy); });
    // Drawings on canvas are not part of a copy.
    const sources = editor.view.dom.querySelectorAll('canvas'); body.querySelectorAll('canvas').forEach((canvas, at) => { const from = sources[at]; if (from) { canvas.width = from.width; canvas.height = from.height; canvas.getContext('2d')?.drawImage(from, 0, 0); } });
    body.addEventListener('click', event => { const toggle = (event.target as HTMLElement).closest<HTMLElement>('[data-type=details] > button'); if (toggle) { toggle.parentElement!.classList.toggle('is-open'); fit(); } });
    host.append(body); const fit = () => { let size = Math.min(44, Math.max(20, innerWidth / 34)); do { body.style.fontSize = `${size}px`; size -= 2; } while (size >= 14 && body.scrollHeight > host.clientHeight); }; fit(); const observer = new ResizeObserver(fit); observer.observe(host); return () => observer.disconnect();
  }, [index]);
  const step = (by: number) => setIndex(value => Math.max(0, Math.min(total - 1, value + by)));
  return createPortal(<div ref={panel} className="notePresentation" role="dialog" aria-modal="true" aria-label="Block presentation" tabIndex={-1} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(event.key) && event.target === event.currentTarget) { event.preventDefault(); step(1); } if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(event.key)) { event.preventDefault(); step(-1); } if (event.key === 'Home') setIndex(0); if (event.key === 'End') setIndex(total - 1); }}>
    {cover && index === 0 ? <h1 className="notePresentationTitle">{title}</h1> : <div ref={stage} className="notePresentationStage"/>}
    <footer><button type="button" aria-label="Previous slide" disabled={!index} onClick={() => { step(-1); panel.current?.focus(); }}><ChevronLeft size={18}/></button><span>{index + 1} / {Math.max(1, total)}</span><button type="button" aria-label="Next slide" disabled={index >= total - 1} onClick={() => { step(1); panel.current?.focus(); }}><ChevronRight size={18}/></button><button type="button" aria-label="Exit presentation" onClick={close}><X size={17}/></button></footer>
  </div>, document.body);
}
