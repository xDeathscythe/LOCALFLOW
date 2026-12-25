import { useEffect, useRef, useState } from 'react';
import Image from '@tiptap/extension-image';
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Crop, Download, ExternalLink, Link, Maximize2, MoreHorizontal, RefreshCw, Shapes, Type } from 'lucide-react';
import { assetUrl } from '../../../lib/asset-url';
import { bridgeOf, openPage } from './bridge';
import { Lightbox, saveAsset, type Picture } from './Lightbox';
import { inControl, mediaAttributes, MediaFrame } from './MediaFrame';
import { registerBox, writeBox } from './markdown';
import { below, moveFocus, Popover, type Anchor } from './Popover';

type CropBox = { x: number; y: number; w: number; h: number };
const full: CropBox = { x: 0, y: 0, w: 1, h: 1 };
export const masks: Record<string, string> = { rounded: 'inset(0 round 24px)', circle: 'ellipse(50% 50%)', arch: 'inset(0 round 999px 999px 0 0)', diamond: 'polygon(50% 0,100% 50%,50% 100%,0 50%)', hexagon: 'polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)', star: 'polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)' };
registerBox('image', { node: 'image', tag: 'figure', atom: true, attributes: ['src', 'alt', 'title', 'width', 'height', 'caption', 'align', 'link', 'crop', 'mask', 'blockId'] });

function CropDialog({ src, value, done, close }: { src: string; value: CropBox; done: (crop: CropBox | null) => void; close: () => void }) {
  const [box, setBox] = useState(value), stage = useRef<HTMLDivElement>(null);
  const drag = (event: React.PointerEvent, handle: string) => {
    event.preventDefault(); event.stopPropagation(); const rect = stage.current!.getBoundingClientRect(), from = box, x = event.clientX, y = event.clientY;
    const move = (moved: PointerEvent) => {
      const dx = (moved.clientX - x) / rect.width, dy = (moved.clientY - y) / rect.height; let { x: left, y: top } = from, right = from.x + from.w, bottom = from.y + from.h;
      if (handle === 'move') { left = Math.max(0, Math.min(1 - from.w, left + dx)); top = Math.max(0, Math.min(1 - from.h, top + dy)); right = left + from.w; bottom = top + from.h; }
      if (handle.includes('w')) left = Math.max(0, Math.min(right - .05, left + dx)); if (handle.includes('e')) right = Math.min(1, Math.max(left + .05, right + dx)); if (handle.includes('n')) top = Math.max(0, Math.min(bottom - .05, top + dy)); if (handle.includes('s')) bottom = Math.min(1, Math.max(top + .05, bottom + dy));
      setBox({ x: left, y: top, w: right - left, h: bottom - top });
    };
    const end = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); }; document.addEventListener('pointermove', move); document.addEventListener('pointerup', end);
  };
  const nudge = (event: React.KeyboardEvent) => { const step = { ArrowLeft: [-.01, 0], ArrowRight: [.01, 0], ArrowUp: [0, -.01], ArrowDown: [0, .01] }[event.key]; if (!step) return; event.preventDefault(); setBox(event.shiftKey ? { ...box, w: Math.max(.05, Math.min(1 - box.x, box.w + step[0])), h: Math.max(.05, Math.min(1 - box.y, box.h + step[1])) } : { ...box, x: Math.max(0, Math.min(1 - box.w, box.x + step[0])), y: Math.max(0, Math.min(1 - box.h, box.y + step[1])) }); };
  return <Popover anchor={{ x: innerWidth / 2 - 320, y: 70 }} label="Crop picture" className="noteCropDialog" close={close}>
    <div ref={stage} className="noteCropStage"><img src={assetUrl(src)} alt="" draggable={false}/><div className="noteCropBox" role="group" tabIndex={0} aria-label="Crop area. Arrow keys move it, Shift and arrow keys resize it." onKeyDown={nudge} style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} onPointerDown={event => drag(event, 'move')}>{['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(handle => <span key={handle} data-handle={handle} onPointerDown={event => drag(event, handle)}/>)}</div></div>
    <footer><button type="button" onClick={() => { done(null); close(); }}>Reset</button><button type="button" onClick={close}>Cancel</button><button type="button" className="primary" onClick={() => { done(box.w > .995 && box.h > .995 ? null : box); close(); }}>Apply crop</button></footer>
  </Popover>;
}

function ImageView(props: NodeViewProps) {
  const { node, editor, getPos, updateAttributes } = props, attrs = node.attrs, crop: CropBox | null = attrs.crop && Number.isFinite(attrs.crop.w) ? attrs.crop : null;
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null), [broken, setBroken] = useState(false), [cropping, setCropping] = useState(false), [panel, setPanel] = useState<{ kind: 'menu' | 'alt' | 'link' | 'mask'; anchor: Anchor } | null>(null), [viewer, setViewer] = useState<{ pictures: Picture[]; start: number } | null>(null);
  useEffect(() => setBroken(false), [attrs.src]);
  const view = () => { const pictures: Picture[] = [], own = getPos(); let start = 0; editor.state.doc.descendants((child, pos) => { if (child.type.name !== 'image') return; if (pos === own) start = pictures.length; pictures.push({ src: child.attrs.src, alt: child.attrs.alt, caption: child.attrs.caption }); }); if (pictures.length) setViewer({ pictures, start }); };
  useEffect(() => { const open = (event: Event) => { if ((event as CustomEvent).detail === getPos()) view(); }; editor.view.dom.addEventListener('note-view-image', open); return () => editor.view.dom.removeEventListener('note-view-image', open); }, [editor]);
  const follow = () => { if (attrs.link.startsWith('localflow-note:')) openPage(editor, attrs.link.slice('localflow-note://'.length)); else openLink(attrs.link); };
  const box = crop || full, ratio = natural ? natural.width * box.w / (natural.height * box.h) : undefined;
  const source = assetUrl(attrs.src) || '', image = <img src={source || undefined} data-asset-src={attrs.src} alt={attrs.alt || ''} title={attrs.title || undefined} draggable={false} data-drag-handle onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} onError={() => setBroken(true)}
    style={crop && natural ? { position: 'absolute', maxWidth: 'none', width: `${100 / box.w}%`, left: `${-box.x / box.w * 100}%`, top: `${-box.y / box.h * 100}%` } : undefined}/>;
  const width = attrs.width || (crop && natural ? Math.round(natural.width * box.w) : null), item = (label: string, Icon: typeof Crop, run: () => void) => <button type="button" role="menuitem" onClick={() => { setPanel(null); run(); }}><Icon size={14}/><span>{label}</span></button>;
  return <><MediaFrame props={props} className="noteImage" width={width} onWidth={value => updateAttributes({ width: value, height: null })}
    tools={<><button type="button" aria-label="View picture" title="Full screen · Space" onClick={view}><Maximize2 size={14}/></button>{attrs.link && <button type="button" aria-label="Open link" title={attrs.link} onClick={follow}><ExternalLink size={14}/></button>}</>}
    menu={<><button type="button" aria-label="Crop picture" title="Crop" onClick={() => setCropping(true)}><Crop size={14}/></button><button type="button" aria-label="Picture options" title="More" onClick={event => setPanel({ kind: 'menu', anchor: below(event.currentTarget) })}><MoreHorizontal size={14}/></button></>}>
    {broken ? <div className="noteImageMissing">{image}<span>This picture could not be shown.</span></div> : <div className="noteImageCrop" style={{ ...(crop && ratio ? { position: 'relative', overflow: 'hidden', aspectRatio: String(ratio) } : {}), ...(attrs.mask && masks[attrs.mask] ? { clipPath: masks[attrs.mask] } : {}) }} onDoubleClick={view} onClick={() => { if (attrs.link && !editor.isEditable) follow(); }}>{image}</div>}
  </MediaFrame>
  {cropping && <CropDialog src={attrs.src} value={crop || full} close={() => setCropping(false)} done={value => updateAttributes({ crop: value, height: null })}/>}
  {viewer && <Lightbox {...viewer} close={() => setViewer(null)}/>}
  {panel && <Popover anchor={panel.anchor} close={() => setPanel(null)} label="Picture options" role={panel.kind === 'menu' ? 'menu' : 'dialog'} className="noteSmallMenu"><div onKeyDown={moveFocus}>
    {panel.kind === 'menu' && <>{item('Replace…', RefreshCw, () => bridgeOf(editor).request?.({ type: 'media', kind: 'image', pos: getPos() }))}<button type="button" role="menuitem" onClick={() => setPanel({ ...panel, kind: 'alt' })}><Type size={14}/><span>Alternative text</span></button><button type="button" role="menuitem" onClick={() => setPanel({ ...panel, kind: 'link' })}><Link size={14}/><span>Link</span></button><button type="button" role="menuitem" onClick={() => setPanel({ ...panel, kind: 'mask' })}><Shapes size={14}/><span>Shape</span></button>{attrs.src?.startsWith('localflow-asset:') && item('Download', Download, () => void saveAsset(attrs.src, attrs.alt))}{/^https?:/.test(attrs.src || '') && item('View original', ExternalLink, () => openLink(attrs.src))}</>}
    {(panel.kind === 'alt' || panel.kind === 'link') && <form className="noteInlineForm" onSubmit={event => { event.preventDefault(); const value = String(new FormData(event.currentTarget).get('value') || '').trim(); if (panel.kind === 'link' && value && !/^(https?:\/\/|mailto:|localflow-note:\/\/)/.test(value)) return; updateAttributes({ [panel.kind]: value || null }); setPanel(null); }}><input name="value" autoFocus aria-label={panel.kind === 'alt' ? 'Alternative text' : 'Picture link'} placeholder={panel.kind === 'alt' ? 'Describe the picture' : 'https:// or a page link'} defaultValue={attrs[panel.kind] || ''}/><button>Save</button></form>}
    {panel.kind === 'mask' && [['none', 'No shape'], ...Object.keys(masks).map(name => [name, name[0].toUpperCase() + name.slice(1)])].map(([name, label]) => <button key={name} type="button" role="menuitemradio" aria-checked={(attrs.mask || 'none') === name} onClick={() => { updateAttributes({ mask: name === 'none' ? null : name }); setPanel(null); }}><i className="noteMaskSample" style={{ clipPath: masks[name] }}/><span>{label}</span></button>)}
  </div></Popover>}</>;
}
export function openLink(href: string) { const link = document.createElement('a'); link.href = href; link.target = '_blank'; link.rel = 'noreferrer'; document.body.append(link); link.click(); link.remove(); }

export const NoteImage = Image.extend({
  addAttributes() {
    const json = (name: string) => ({ default: null, parseHTML: (element: HTMLElement) => { try { return JSON.parse(element.getAttribute(`data-${name}`) || 'null'); } catch { return null; } }, renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: JSON.stringify(attrs[name]) } : {} });
    const text = (name: string) => ({ default: null, parseHTML: (element: HTMLElement) => element.getAttribute(`data-${name}`), renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: attrs[name] } : {} });
    return { ...this.parent?.(), src: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('data-asset-src') || element.getAttribute('src'), renderHTML: (attrs: Record<string, string>) => ({ src: assetUrl(attrs.src), 'data-asset-src': attrs.src }) }, ...mediaAttributes, link: text('link'), mask: text('mask'), crop: json('crop') };
  },
  renderMarkdown(node, helpers) {
    const { caption, align, link, crop, mask, width } = node.attrs || {}, plain = (Image.config.renderMarkdown as (node: unknown, helpers: unknown) => string)(node, helpers);
    return caption || align || link || crop || mask || width ? writeBox('image', node.attrs, plain) : plain;
  },
  addNodeView() { return ReactNodeViewRenderer(ImageView, { stopEvent: inControl }); },
});
