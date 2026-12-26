import Markdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Copy, FilePlus2, Pin } from 'lucide-react';
import { assetUrl } from '../lib/asset-url';
import { Sprout } from 'lucide-react';
import { placeNear, sizeOf } from '../garden/geometry.mjs';
import type { Garden, GardenSummary, Thought } from '../garden/types';
import { memo, useDeferredValue, useEffect, useRef, useState, type ReactNode } from 'react';

let highlighter: Promise<typeof import('rehype-highlight')> | undefined;

// Links to notes stay inside LocalFlow; every other address keeps the default safety rules.
const urlTransform = (url: string) => /^localflow-(note:\/\/[\w-]|asset:\/\/[a-f0-9]{32}\/|person:|date:)/.test(url) ? url : defaultUrlTransform(url);
const openNote = (event: React.MouseEvent, href: string) => { event.preventDefault(); const [, id, blockId] = href.match(/^localflow-note:\/\/([\w-]+)(?:#(?:block-)?([\w:.-]+))?/)!; window.dispatchEvent(new CustomEvent('localflow-open-page', { cancelable: true, detail: { id, blockId, newTab: event.metaKey || event.ctrlKey } })); };

function CodeBlock({ children }: { children?: ReactNode }) {
  return <div className="messageCode"><button aria-label="Copy code" title="Copy code" onClick={event => { const code = event.currentTarget.parentElement?.querySelector('pre')?.textContent || ''; void window.localflow.copyText(code); }}><Copy size={13} /></button><pre>{children}</pre></div>;
}
export const MarkdownContent = memo(function MarkdownContent({ content, streaming = false }: { content: string; streaming?: boolean }) {
  const deferred = useDeferredValue(content);
  const body = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState<typeof import('rehype-highlight')['default']>();
  useEffect(() => {
    if (streaming || highlight || !body.current?.querySelector('pre')) return;
    let live = true;
    highlighter ??= import('rehype-highlight');
    void highlighter.then(module => { if (live) setHighlight(() => module.default); }).catch(() => { highlighter = undefined; });
    return () => { live = false; };
  }, [streaming, deferred, highlight]);
  return <div className="markdownBody" ref={body}><Markdown urlTransform={urlTransform} remarkPlugins={[remarkGfm]} rehypePlugins={!streaming && highlight ? [highlight] : []} components={{ pre: CodeBlock, a: ({ children, href }) => /^localflow-(person|date):/.test(href || '') ? <span className="noteName">{children}</span> : href?.startsWith('localflow-note:') ? <a className="noteLink" href={href} onClick={event => openNote(event, href)}>{children}</a> : <a href={href} target="_blank" rel="noreferrer">{children}</a>, img: ({ src, alt }) => typeof src === 'string' && src.startsWith('localflow-asset://') ? <img className="markdownPicture" src={assetUrl(src)} alt={alt || 'Picture'} /> : <a href={typeof src === 'string' ? src : undefined} target="_blank" rel="noreferrer">{alt || 'Image'}</a> }}>{deferred}</Markdown></div>;
});
export function MessageActions({ content }: { content: string }) {
  const [status, setStatus] = useState('');
  const save = async () => {
    try { await window.localflow.notesCreate({ label: `Niwa · ${new Date().toLocaleString()}`, content }); setStatus('Saved to Notes'); }
    catch (error) { setStatus(String(error)); }
  };
  const plant = async () => {
    try {
      const { gardens } = await window.localflow.gardenCall<{ gardens: GardenSummary[] }>('list');
      const garden = await window.localflow.gardenCall<Garden>(gardens.length ? 'open' : 'create', gardens.length ? { id: gardens[0].id } : {});
      const thought: Thought = { id: crypto.randomUUID(), text: Array.from(content).slice(0, 4000).join(''), x: 0, y: 0, kind: 'thought', by: 'niwa', createdAt: Date.now() };
      await window.localflow.gardenCall('edit', { id: garden.id, ops: [{ type: 'put', thought: { ...thought, ...placeNear(garden.thoughts, garden.thoughts.at(-1) ?? thought, sizeOf(thought)) } }] });
      setStatus(garden.title ? `Planted in “${garden.title}”` : 'Planted in your garden');
    } catch (error) { setStatus(String(error)); }
  };
  return <div className="messageActions"><button aria-label="Copy message" title="Copy message" onClick={() => void window.localflow.copyText(content)}><Copy size={13} /></button><button aria-label="Save to Notes" title="Save to Notes" onClick={() => void save()}><FilePlus2 size={13} /></button><button aria-label="Plant in the garden" title="Plant in the garden" onClick={() => void plant()}><Sprout size={13} /></button><span role="status">{status}</span></div>;
}
