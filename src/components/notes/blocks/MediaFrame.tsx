import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper } from '@tiptap/react';
import { AlignCenter, AlignLeft, AlignRight, Captions } from 'lucide-react';

/** Around every picture, file, embed and bookmark: alignment, width by dragging the edges, a caption and a small toolbar. */
export function MediaFrame({ props, resizable = true, minWidth = 80, tools, menu, children, className = '', width, onWidth }: { props: NodeViewProps; resizable?: boolean; minWidth?: number; tools?: ReactNode; menu?: ReactNode; children: ReactNode; className?: string; width?: number | null; onWidth?: (width: number) => void }) {
  const { node, editor, updateAttributes, selected } = props, attrs = node.attrs, frame = useRef<HTMLDivElement>(null), [live, setLive] = useState<number | null>(null), [captioning, setCaptioning] = useState(false), caption = useRef<HTMLTextAreaElement>(null);
  const editable = editor.isEditable, shown = live ?? width ?? attrs.width;
  useEffect(() => { if (captioning) caption.current?.focus(); }, [captioning]);
  const resize = (event: React.PointerEvent, side: -1 | 1) => {
    event.preventDefault(); event.stopPropagation(); const start = event.clientX, box = frame.current!, from = box.offsetWidth, limit = box.parentElement!.clientWidth, factor = (attrs.align || 'left') === 'center' ? 2 : 1; let next = from;
    const move = (moved: PointerEvent) => { next = Math.round(Math.max(minWidth, Math.min(limit, from + (moved.clientX - start) * side * factor))); setLive(next); };
    const end = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end); setLive(null); if (next !== from) { const value = next >= limit - 2 ? null : next; if (onWidth) onWidth(next); else updateAttributes({ width: value }); } };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  };
  return <NodeViewWrapper className={`noteMedia ${className}`} data-align={attrs.align || 'left'} data-resizing={live !== null} data-selected={selected}>
    <div ref={frame} className="noteMediaFrame" style={shown ? { width: shown } : undefined} contentEditable={false}>
      {children}
      {editable && resizable && <>{(['left', 'right'] as const).map(side => <span key={side} data-note-ui className="noteMediaEdge" data-side={side} role="separator" aria-label={`Resize from the ${side}`} onPointerDown={event => resize(event, side === 'left' ? -1 : 1)}/>)}</>}
      <div className="noteMediaTools" data-note-ui>
        {tools}
        {editable && <>{resizable && (['left', 'center', 'right'] as const).map(align => { const Icon = align === 'left' ? AlignLeft : align === 'center' ? AlignCenter : AlignRight; return (attrs.align || 'left') === align ? null : <button key={align} type="button" aria-label={`Align ${align}`} title={`Align ${align}`} onClick={() => updateAttributes({ align: align === 'left' ? null : align })}><Icon size={14}/></button>; })}
          <button type="button" aria-label="Caption" title="Caption" onClick={() => setCaptioning(true)}><Captions size={14}/></button>{menu}</>}
      </div>
    </div>
    {(attrs.caption || captioning) && <figcaption contentEditable={false} style={shown ? { width: shown } : undefined}>{editable ? <textarea ref={caption} rows={1} aria-label="Caption text" placeholder="Write a caption" value={attrs.caption || ''} onChange={event => updateAttributes({ caption: event.target.value.replace(/\n/g, ' ') || null })} onBlur={() => setCaptioning(false)} onKeyDown={event => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); const pos = props.getPos(); if (typeof pos === 'number') editor.chain().focus(pos + node.nodeSize).run(); } }}/> : attrs.caption}</figcaption>}
  </NodeViewWrapper>;
}
export const mediaAttributes = { caption: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('data-caption'), renderHTML: (attrs: Record<string, unknown>) => attrs.caption ? { 'data-caption': attrs.caption } : {} }, align: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('data-align'), renderHTML: (attrs: Record<string, unknown>) => attrs.align ? { 'data-align': attrs.align } : {} } };
/** The page behind keeps its own keys and pastes while a control inside a block has the focus. */
export const inControl = ({ event }: { event: Event }) => { const target = event.target as HTMLElement; return /^(mousedown|pointerdown|click|dragstart)$/.test(event.type) ? Boolean(target.closest('button,input,textarea,select,video,audio,iframe,a,.noteNested,[role=separator]')) && !target.closest('[data-drag-handle]') : Boolean(target.closest('button,input,textarea,select,video,audio,.noteNested')); };
