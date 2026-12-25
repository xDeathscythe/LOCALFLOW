import { useEffect, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Code, Eye } from 'lucide-react';
import { assetUrl } from '../../../lib/asset-url';
import { inControl, mediaAttributes, MediaFrame } from './MediaFrame';
import { registerBox, writeBox } from './markdown';
import { message } from './platform';

// A small program in the page: calculator, quiz, chart. It runs in its own frame without network, files or access to
// LocalFlow; src-tauri/src/assets.rs sends the rules with the file.
const start = '<style>\n  body { font: 15px system-ui; padding: 16px; }\n</style>\n<button onclick="count.textContent++">Clicked <b id="count">0</b> times</button>\n';
registerBox('html', { node: 'htmlBlock', atom: true, attributes: ['src', 'height', 'width', 'caption', 'align', 'blockId'] });
function HtmlView(props: NodeViewProps) {
  const { node, editor, updateAttributes } = props, attrs = node.attrs, [code, setCode] = useState<string | null>(attrs.src ? null : start), [error, setError] = useState(''), [height, setHeight] = useState<number>(attrs.height || 280), [near, setNear] = useState(false), [box, setBox] = useState<HTMLDivElement | null>(null);
  useEffect(() => { if (!box) return; const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect(); } }, { rootMargin: '300px' }); observer.observe(box); return () => observer.disconnect(); }, [box]);
  const save = async () => { setError(''); try { const [asset] = await window.localflow.notesUploadAssets([{ name: 'block.html', data: new TextEncoder().encode(`<!doctype html><meta charset="utf-8">\n${code}`) }]); if (editor.isDestroyed) return; updateAttributes({ src: asset.url }); setCode(null); setNear(true); } catch (failure) { setError(message(failure)); } };
  const edit = async () => { setError(''); try { setCode((await (await fetch(assetUrl(attrs.src)!)).text()).replace(/^<!doctype html><meta charset="utf-8">\n/, '')); } catch (failure) { setError(message(failure)); } };
  const resize = (event: React.PointerEvent) => { event.preventDefault(); event.stopPropagation(); const from = height, y = event.clientY; let next = from; const move = (moved: PointerEvent) => { next = Math.max(80, Math.min(1400, from + moved.clientY - y)); setHeight(next); }, end = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); updateAttributes({ height: next }); }; document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); };
  return <MediaFrame props={props} className="noteHtml" minWidth={220} tools={code === null && editor.isEditable ? <button type="button" aria-label="Edit HTML" onClick={() => void edit()}><Code size={14}/>Edit</button> : undefined}>
    {code !== null && editor.isEditable ? <div className="noteHtmlEditor"><textarea autoFocus aria-label="HTML code" spellCheck={false} value={code} onChange={event => setCode(event.target.value)}/><footer>{attrs.src && <button type="button" onClick={() => setCode(null)}>Cancel</button>}<button type="button" className="primary" disabled={!code.trim()} onClick={() => void save()}><Eye size={14}/>Run</button></footer></div>
      : <div ref={setBox} className="noteEmbedBox" style={{ height }}>{near && attrs.src && <iframe src={assetUrl(attrs.src)} title="Interactive block" sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer"/>}{editor.isEditable && <span data-note-ui className="noteMediaBottom" role="separator" aria-label="Resize height" onPointerDown={resize}/>}</div>}{error && <p role="alert">{error}</p>}
  </MediaFrame>;
}
export const HtmlBlock = Node.create({
  name: 'htmlBlock', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ src: { default: null, parseHTML: element => element.getAttribute('data-src'), renderHTML: attrs => attrs.src ? { 'data-src': attrs.src } : {} }, height: { default: null, parseHTML: element => Number(element.getAttribute('data-height')) || null, renderHTML: attrs => attrs.height ? { 'data-height': attrs.height } : {} }, width: { default: null, parseHTML: element => Number(element.getAttribute('data-width')) || null, renderHTML: attrs => attrs.width ? { 'data-width': attrs.width } : {} }, ...mediaAttributes }),
  parseHTML: () => [{ tag: 'div[data-type="html"]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'html' }), 'Interactive block'],
  renderMarkdown: node => writeBox('html', node.attrs, node.attrs?.src ? `[Interactive block](${node.attrs.src})` : ''), addNodeView: () => ReactNodeViewRenderer(HtmlView, { stopEvent: inControl }),
});
