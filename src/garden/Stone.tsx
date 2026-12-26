import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { sizeOf } from './geometry.mjs';
import { Keep, Page } from './icons';
import type { Thought } from './types';

/** Worn corners, a little different for every thought and always the same for one. */
function corners(id: string): string {
  let seed = 7; for (const char of id) seed = (seed * 31 + char.codePointAt(0)!) % 9973;
  const next = (): number => { seed = (seed * 137 + 71) % 9973; return 19 + seed % 13; };
  const four = (): string => `${next()}px ${next()}px ${next()}px ${next()}px`;
  return `${four()} / ${four()}`;
}
const LEAF = '3px 24px 3px 24px';

export type StoneProps = {
  thought: Thought; picked: boolean; focusable: boolean; editing: boolean; settling: boolean; target: boolean; waning: boolean; echo: boolean; label: string;
  attach: (id: string, element: HTMLElement | null) => void;
  finishEdit: (id: string, text: string | null) => void;
  assetUrl: (url: string) => string;
  openNote: (id: string) => void;
};

export const Stone = memo(function Stone({ thought, picked, focusable, editing, settling, target, waning, echo, label, attach, finishEdit, assetUrl, openNote }: StoneProps) {
  const { w, h } = sizeOf(thought), leaf = thought.kind === 'leaf', input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (editing) { const element = input.current!; element.focus(); element.setSelectionRange(element.value.length, element.value.length); } }, [editing]);
  return <div ref={element => { attach(thought.id, element); return () => attach(thought.id, null); }} className="stone" data-id={thought.id} role="option" aria-selected={picked} aria-label={label} tabIndex={focusable ? 0 : -1}
    data-kind={thought.kind} data-strong={thought.strong || undefined} data-picked={picked || undefined} data-settling={settling || undefined} data-target={target || undefined} data-waning={waning || undefined} data-echo={echo || undefined}
    style={{ width: w, minHeight: h, borderRadius: leaf ? LEAF : corners(thought.id) } as CSSProperties}>
    {thought.image && <img src={assetUrl(thought.image)} alt="" draggable={false} />}
    {editing ? <textarea ref={input} dir="auto" aria-label="Edit thought" defaultValue={thought.text} maxLength={4000} onPointerDown={event => event.stopPropagation()}
      onBlur={event => finishEdit(thought.id, event.target.value)}
      onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') finishEdit(thought.id, null); if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); finishEdit(thought.id, event.currentTarget.value); } }} />
      : settling ? <span className="settling" aria-hidden="true"><i /><i /><i /></span>
      : thought.text && <p dir="auto">{thought.text}</p>}
    {thought.link && picked && <a href={thought.link} target="_blank" rel="noreferrer" onPointerDown={event => event.stopPropagation()}>{new URL(thought.link).hostname}</a>}
    {thought.source && <button type="button" className="stoneSource" tabIndex={-1} title={`Open “${thought.source.label}”`} onPointerDown={event => event.stopPropagation()} onClick={() => openNote(thought.source!.noteId)}><Page size={11} /><span dir="auto">{thought.source.label}</span></button>}
    {echo && <span className="stoneHint"><Keep size={11} />Touch to plant it</span>}
  </div>;
});
