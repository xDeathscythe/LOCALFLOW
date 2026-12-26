import { useEffect, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Bookmark as BookmarkIcon, ExternalLink, Globe, RefreshCw } from 'lucide-react';
import { assetUrl } from '../../../lib/asset-url';
import { checkEmbed, embedFor, pageEmbed } from './embeds';
import type { EmbedCheck } from '../../../lib/features-editor';
import { openLink } from './image';
import { inControl, mediaAttributes, MediaFrame } from './MediaFrame';
import { registerBox, writeBox } from './markdown';
import { message } from './platform';
import { LiveLink } from './live-link';

const data = (name: string, number = false) => ({ default: null, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); return number ? Number(value) || null : value; }, renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: attrs[name] } : {} });
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
registerBox('bookmark', { node: 'bookmark', atom: true, attributes: ['url', 'title', 'description', 'image', 'icon', 'site', 'caption', 'align', 'width', 'blockId'] });
registerBox('embed', { node: 'embed', atom: true, attributes: ['url', 'width', 'height', 'caption', 'align', 'blockId'] });

/** Addresses added a moment ago. Older bookmarks without a title are not read again by themselves: opening a page changes nothing. */
const added = new Set<string>();
export const newBookmark = (url: string) => { added.add(url); return { type: 'bookmark', attrs: { url } }; };
function BookmarkView(props: NodeViewProps) {
  const { node, editor, updateAttributes } = props, attrs = node.attrs, [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); setError(''); try { const { url, ...found } = await window.localflow.notesCall('linkPreview', { url: attrs.url }); if (editor.isDestroyed) return; updateAttributes({ ...found, description: found.description || null, image: found.image || null, icon: found.icon || null }); } catch (failure) { if (editor.isDestroyed) return; setError(message(failure)); if (!attrs.title) updateAttributes({ title: host(attrs.url) }); } finally { setBusy(false); } };
  useEffect(() => { if (!attrs.title && added.delete(attrs.url) && editor.isEditable) void load(); }, [attrs.url]);
  const embed = embedFor(attrs.url), page = embed ? null : pageEmbed(attrs.url), pos = props.getPos;
  return <MediaFrame props={props} className="noteBookmark" minWidth={240} tools={<button type="button" aria-label="Reload bookmark" title="Reload" disabled={busy || !editor.isEditable} onClick={() => void load()}><RefreshCw size={14}/></button>}
    menu={(embed || (page && !page.closed)) && <button type="button" onClick={() => { const at = pos(); if (typeof at === 'number') editor.chain().insertContentAt({ from: at, to: at + node.nodeSize }, { type: 'embed', attrs: { url: attrs.url } }).run(); }}>{embed ? `Show ${embed.provider}` : 'Show as embed'}</button>}>
    <a href={attrs.url} className="noteBookmarkCard" draggable={false} data-drag-handle title={attrs.url} onClick={event => { event.preventDefault(); event.stopPropagation(); openLink(attrs.url); }}>
      <span className="noteBookmarkText"><strong>{attrs.title || (busy ? 'Reading the page…' : host(attrs.url))}</strong>{attrs.description && <span>{attrs.description}</span>}<LiveLink url={attrs.url}/><small>{attrs.icon ? <img src={assetUrl(attrs.icon)} alt="" data-asset-src={attrs.icon}/> : <Globe size={13}/>}<span>{attrs.url}</span></small>{error && <small role="status">{error}</small>}</span>
      {attrs.image && <img className="noteBookmarkImage" src={assetUrl(attrs.image)} data-asset-src={attrs.image} alt="" draggable={false}/>}</a>
  </MediaFrame>;
}
const sandbox = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation';
/** The files of a public GitHub gist, read through GitHub's API; shown as code, never run. */
function GistFiles({ check }: { check: EmbedCheck }) {
  return <div className="noteEmbedCode">{check.title && <strong dir="auto">{check.title}</strong>}{check.code!.map(file => <figure key={file.name}><figcaption><span>{file.name}</span>{file.language && <small>{file.language}</small>}</figcaption><pre><code>{file.content}</code></pre>{file.truncated && <small>Shortened. The whole file is on GitHub.</small>}</figure>)}</div>;
}
function EmbedView(props: NodeViewProps) {
  const { node, editor, updateAttributes, getPos } = props, attrs = node.attrs, url = attrs.url || '', embed = embedFor(url), page = embed ? null : pageEmbed(url), [height, setHeight] = useState<number | null>(attrs.height), [moving, setMoving] = useState(false), [near, setNear] = useState(false), [box, setBox] = useState<HTMLDivElement | null>(null);
  const [check, setCheck] = useState<EmbedCheck | null>(null), [forcing, setForcing] = useState(false);
  // Frames load when they come near the screen, and never before the page is read.
  useEffect(() => { if (!box) return; const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect(); } }, { rootMargin: '300px' }); observer.observe(box); return () => observer.disconnect(); }, [box]);
  // Other pages are asked about once they come near; the host reads whether the site allows frames.
  useEffect(() => { setCheck(null); if (!near || !page || page.closed) return; let live = true; void checkEmbed(page.url).then(result => { if (live) setCheck(result); }); return () => { live = false; }; }, [near, url]);
  const bookmark = () => { const at = getPos(); if (typeof at === 'number') editor.chain().insertContentAt({ from: at, to: at + node.nodeSize }, newBookmark(attrs.url)).run(); };
  const force = () => { if (!page) return; setForcing(true); void checkEmbed(page.url, true).then(setCheck).finally(() => setForcing(false)); };
  const resize = (event: React.PointerEvent) => { event.preventDefault(); event.stopPropagation(); const from = box!.offsetHeight, y = event.clientY; let next = from; setMoving(true); const move = (moved: PointerEvent) => { next = Math.max(100, Math.min(1400, from + moved.clientY - y)); setHeight(next); }; const end = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); setMoving(false); updateAttributes({ height: next }); }; document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); };
  const frame = embed ? { src: embed.src, provider: embed.provider, ratio: embed.ratio, height: embed.height } : check?.frame && check.src ? { src: check.src, provider: check.provider || page!.provider, ratio: check.ratio, height: check.ratio ? undefined : check.height || 480 } : null;
  const shape = height ? { height } : frame?.height ? { height: frame.height } : frame?.ratio ? { aspectRatio: String(frame.ratio) } : { height: 480 };
  const refused = page?.closed || (check && !check.frame && !check.code ? check.reason || 'The site does not allow it.' : '');
  return <MediaFrame props={props} className="noteEmbed" minWidth={220} tools={<button type="button" aria-label="Open in browser" title={attrs.url} onClick={() => openLink(attrs.url)}><ExternalLink size={14}/></button>} menu={<button type="button" aria-label="Show as bookmark" title="Show as bookmark" onClick={bookmark}><BookmarkIcon size={14}/></button>}>
    {check?.code ? <div ref={setBox}><GistFiles check={check}/></div>
      : (embed || page) && !refused ? <div ref={setBox} className="noteEmbedBox" data-moving={moving} data-checking={!frame || undefined} style={shape}>
        {near && frame ? <iframe src={frame.src} title={`${frame.provider} embed`} loading="lazy" sandbox={sandbox} allow="fullscreen; encrypted-media; picture-in-picture; clipboard-write" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/> : <span className="noteEmbedWait" role="status"><Globe size={16}/>Checking whether {page?.provider || host(url)} can be shown here…</span>}
        {editor.isEditable && <span data-note-ui className="noteMediaBottom" role="separator" aria-label="Resize height" onPointerDown={resize}/>}</div>
      : <div ref={setBox} className="noteFileCard"><Globe size={17}/><strong>{page?.provider || host(url)}</strong><small>This site cannot be shown inside a page.</small>{refused && <small className="noteEmbedReason">{refused}</small>}<button type="button" onClick={bookmark} disabled={!editor.isEditable}>Use a bookmark</button>{check?.retry && !page?.closed && <button type="button" onClick={force} disabled={forcing}>{forcing ? 'Trying…' : 'Try to show it anyway'}</button>}</div>}
  </MediaFrame>;
}
export const Bookmark = Node.create({
  name: 'bookmark', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ url: { default: '', parseHTML: element => element.getAttribute('data-url') }, title: data('title'), description: data('description'), image: data('image'), icon: data('icon'), site: data('site'), width: data('width', true), ...mediaAttributes }),
  parseHTML: () => [{ tag: 'div[data-type="bookmark"]' }, { tag: 'a.bookmark', priority: 2000, getAttrs: element => ({ url: element.getAttribute('href'), title: element.querySelector('.bookmark-title')?.textContent || null, description: element.querySelector('.bookmark-description')?.textContent || null }) }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'bookmark', 'data-url': node.attrs.url }), ['a', { href: node.attrs.url }, node.attrs.title || node.attrs.url]],
  renderMarkdown: node => writeBox('bookmark', node.attrs, `[${String(node.attrs?.title || node.attrs?.url).replace(/[[\]]/g, '\\$&')}](${node.attrs?.url})`),
  addNodeView: () => ReactNodeViewRenderer(BookmarkView, { stopEvent: inControl }),
});
export const EmbedBlock = Node.create({
  name: 'embed', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ url: { default: '', parseHTML: element => element.getAttribute('data-url') }, width: data('width', true), height: data('height', true), ...mediaAttributes }),
  parseHTML: () => [{ tag: 'div[data-type="embed"]' }, { tag: 'iframe[src]', getAttrs: element => { const src = element.getAttribute('src') || ''; return embedFor(src) || /^https:\/\//i.test(src) ? { url: src } : false; } }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'embed', 'data-url': node.attrs.url }), ['a', { href: node.attrs.url }, node.attrs.url]],
  renderMarkdown: node => writeBox('embed', node.attrs, `<${node.attrs?.url}>`),
  addNodeView: () => ReactNodeViewRenderer(EmbedView, { stopEvent: inControl }),
});
