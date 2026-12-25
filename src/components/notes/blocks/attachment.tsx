import { lazy, Suspense, useEffect, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Download, FileText, FolderOpen, Pencil, RefreshCw } from 'lucide-react';
import { assetUrl } from '../../../lib/asset-url';
import { bridgeOf } from './bridge';
import { saveAsset } from './Lightbox';
import { inControl, mediaAttributes, MediaFrame } from './MediaFrame';
import { registerBox, writeBox } from './markdown';
const PdfView = lazy(() => import('./PdfView').then(module => ({ default: module.PdfView })));

export type FileKind = 'file' | 'video' | 'audio' | 'pdf';
export const fileKind = (name: string, mime = ''): FileKind => /^video\//.test(mime) || /\.(mp4|m4v|mov|webm|ogv)$/i.test(name) ? 'video' : /^audio\//.test(mime) || /\.(mp3|m4a|aac|flac|ogg|oga|wav|opus)$/i.test(name) ? 'audio' : mime === 'application/pdf' || /\.pdf$/i.test(name) ? 'pdf' : 'file';
export const fileSize = (bytes?: number | null) => !bytes ? '' : bytes < 1000 ? `${bytes} B` : bytes < 1_000_000 ? `${Math.round(bytes / 1000)} KB` : bytes < 1_000_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${(bytes / 1_000_000_000).toFixed(1)} GB`;
registerBox('attachment', { node: 'attachment', atom: true, attributes: ['href', 'title', 'kind', 'size', 'width', 'height', 'caption', 'align', 'blockId'] });

function AttachmentView(props: NodeViewProps) {
  const { node, editor, getPos, updateAttributes } = props, attrs = node.attrs, kind = (attrs.kind || 'file') as FileKind, src = assetUrl(attrs.href) || '', local = attrs.href?.startsWith('localflow-asset:'), [renaming, setRenaming] = useState(false), [failed, setFailed] = useState(false), [size, setSize] = useState<number | null>(attrs.size), [height, setHeight] = useState<number>(attrs.height || 520);
  useEffect(() => { setFailed(false); if (kind === 'file' && !attrs.size && local) { let live = true; void window.localflow.notesCall('assetInfo', { url: attrs.href }).then(info => { if (live) setSize(info.size); }).catch(() => {}); return () => { live = false; }; } }, [attrs.href]);
  const open = () => { if (local) void window.localflow.notesOpenAsset(attrs.href); else { const link = document.createElement('a'); link.href = attrs.href; document.body.append(link); link.click(); link.remove(); } };
  const tools = <><button type="button" aria-label="Show file" title={local ? 'Show in folder' : 'Open'} onClick={open}><FolderOpen size={14}/></button>{local && <button type="button" aria-label="Download file" title="Download" onClick={() => void saveAsset(attrs.href, attrs.title)}><Download size={14}/></button>}</>;
  const menu = <><button type="button" aria-label="Rename file" title="Rename" onClick={() => setRenaming(true)}><Pencil size={14}/></button><button type="button" aria-label="Replace file" title="Replace" onClick={() => bridgeOf(editor).request?.({ type: 'media', kind, pos: getPos() })}><RefreshCw size={14}/></button></>;
  const resizeHeight = (event: React.PointerEvent) => { event.preventDefault(); event.stopPropagation(); const from = height, y = event.clientY; let next = from; const move = (moved: PointerEvent) => { next = Math.max(180, Math.min(1400, from + moved.clientY - y)); setHeight(next); }; const end = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); updateAttributes({ height: next }); }; document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); };
  const name = renaming ? <input autoFocus aria-label="File name" defaultValue={attrs.title} onBlur={event => { updateAttributes({ title: event.target.value.trim() || attrs.title }); setRenaming(false); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.stopPropagation(); setRenaming(false); } }}/> : <strong>{attrs.title || 'File'}</strong>;
  if (kind === 'file' || failed) return <MediaFrame props={props} className="noteFile" resizable={false} tools={tools} menu={menu}><div className="noteFileCard" role="button" tabIndex={0} aria-label={`Open ${attrs.title}`} onClick={event => { if (!(event.target as HTMLElement).closest('input')) open(); }} onKeyDown={event => { if (event.key === 'Enter' && event.target === event.currentTarget) open(); }}><FileText size={18}/>{name}<small>{fileSize(size)}</small>{failed && <small role="status">This format cannot be played here.</small>}</div></MediaFrame>;
  return <MediaFrame props={props} className={`note-${kind}`} resizable={kind !== 'audio'} minWidth={200} tools={tools} menu={menu}>
    {renaming && <div className="noteFileRename">{name}</div>}
    {kind === 'video' && <video src={src} controls preload="metadata" playsInline aria-label={attrs.title} onError={() => setFailed(true)}/>}
    {kind === 'audio' && <div className="noteAudio">{!renaming && <span>{attrs.title}</span>}<audio src={src} controls preload="metadata" aria-label={attrs.title} onError={() => setFailed(true)}/></div>}
    {kind === 'pdf' && <><Suspense fallback={<p className="notePdfScroll">Loading PDF…</p>}><PdfView src={src} height={height}/></Suspense>{editor.isEditable && <span data-note-ui className="noteMediaBottom" role="separator" aria-label="Resize height" onPointerDown={resizeHeight}/>}</>}
  </MediaFrame>;
}
export const Attachment = Node.create({
  name: 'attachment', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ href: { default: '' }, title: { default: 'Attachment' }, ...Object.fromEntries(['kind', 'size', 'width', 'height'].map(name => [name, { default: null, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); return name === 'kind' ? value : Number(value) || null; }, renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: attrs[name] } : {} }])), ...mediaAttributes }),
  parseHTML: () => [{ tag: 'a[data-type="attachment"]', priority: 2000, getAttrs: element => ({ href: element.getAttribute('href'), title: element.textContent }) }],
  renderHTML: ({ node, HTMLAttributes }) => ['a', mergeAttributes(HTMLAttributes, { 'data-type': 'attachment', href: node.attrs.href, title: null }), node.attrs.title],
  renderMarkdown: node => {
    const { kind, size, width, height, caption, align, title, href } = node.attrs || {}, link = `[${String(title).replace(/[[\]]/g, '\\$&')}](${href})`;
    return kind || size || width || height || caption || align ? writeBox('attachment', node.attrs, link) : link;
  },
  addNodeView: () => ReactNodeViewRenderer(AttachmentView, { stopEvent: inControl }),
});
