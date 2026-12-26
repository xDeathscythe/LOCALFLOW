import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { assetUrl } from '../../../lib/asset-url';
import { plainCaption } from './caption';
import { useOutsideEscape } from './escape';

export type Picture = { src: string; alt?: string; caption?: string };
export const saveAsset = (url: string, name?: string) => url.startsWith('localflow-asset:') ? window.localflow.notesCall('assetSaveAs', { url, name }) : Promise.resolve(null);
export function Lightbox({ pictures, start, close }: { pictures: Picture[]; start: number; close: () => void }) {
  const [index, setIndex] = useState(start), [zoom, setZoom] = useState(1), panel = useRef<HTMLDivElement>(null), picture = pictures[index]; useOutsideEscape(panel, close);
  const step = (by: number) => { setIndex(value => (value + by + pictures.length) % pictures.length); setZoom(1); };
  useEffect(() => { const before = document.activeElement as HTMLElement | null; panel.current?.focus(); return () => before?.focus?.({ preventScroll: true }); }, []);
  return createPortal(<div ref={panel} className="noteLightbox" role="dialog" aria-modal="true" aria-label="Picture viewer" tabIndex={-1} onKeyDown={event => {
    event.stopPropagation(); if (event.key === 'Escape' || event.key === ' ') { event.preventDefault(); close(); } if (event.key === 'ArrowRight') step(1); if (event.key === 'ArrowLeft') step(-1); if (event.key === '+' || event.key === '=') setZoom(value => Math.min(6, value * 1.3)); if (event.key === '-') setZoom(value => Math.max(1, value / 1.3));
  }} onClick={event => { if (!(event.target as HTMLElement).closest('img,button')) close(); }}>
    <header><span>{pictures.length > 1 ? `${index + 1} / ${pictures.length}` : ''}</span><button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(Math.max(1, zoom / 1.3))}><ZoomOut size={17}/></button><button type="button" aria-label="Zoom in" onClick={() => setZoom(Math.min(6, zoom * 1.3))}><ZoomIn size={17}/></button>{picture.src.startsWith('localflow-asset:') && <button type="button" aria-label="Download picture" onClick={() => void saveAsset(picture.src, picture.alt)}><Download size={17}/></button>}<button type="button" aria-label="Close picture viewer" onClick={close}><X size={17}/></button></header>
    <div className="noteLightboxStage" onWheel={event => { if (event.ctrlKey || event.metaKey) setZoom(value => Math.max(1, Math.min(6, value * (event.deltaY < 0 ? 1.1 : 1 / 1.1)))); }}><img src={assetUrl(picture.src)} alt={picture.alt || ''} style={zoom > 1 ? { maxWidth: 'none', maxHeight: 'none', height: `${zoom * 82}vh` } : undefined} onDoubleClick={() => setZoom(zoom > 1 ? 1 : 2)}/></div>
    {pictures.length > 1 && <><button type="button" className="noteLightboxStep" data-side="left" aria-label="Previous picture" onClick={() => step(-1)}><ChevronLeft size={24}/></button><button type="button" className="noteLightboxStep" data-side="right" aria-label="Next picture" onClick={() => step(1)}><ChevronRight size={24}/></button></>}
    {picture.caption && <footer>{plainCaption(picture.caption)}</footer>}
  </div>, document.body);
}
