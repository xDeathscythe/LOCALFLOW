// A small field for text properties with styles, links and colours. Plain text stays a plain string.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bold, Code, Italic, Link, Palette, Strikethrough, Underline } from 'lucide-react';
import type { RichText } from '../../../lib/database';
import { colorLabel, colors, isRich, keyLabel, modKey, plainText, type RichPart } from './model';
import { anchorOf, Menu, type Anchor } from './ui';

const tags: Record<string, string> = { b: 'b', i: 'i', u: 'u', s: 's', c: 'code' };
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const partsOf = (value: unknown): RichPart[] => isRich(value) ? value.rich : plainText(value) ? [{ text: plainText(value) }] : [];
const toHtml = (parts: RichPart[]) => parts.map(part => { let html = escapeHtml(part.text).replace(/\n/g, '<br>'); for (const style of part.styles || []) html = tags[style] ? `<${tags[style]}>${html}</${tags[style]}>` : `<span data-style="${escapeHtml(style)}" class="dbText-${escapeHtml(style)}">${html}</span>`; return part.href ? `<a href="${escapeHtml(part.href)}">${html}</a>` : html; }).join('') || '<br>';
function readParts(root: HTMLElement): RichPart[] {
  const parts: RichPart[] = [], add = (text: string, styles: string[], href?: string) => { const last = parts.at(-1), key = [...styles].sort(); if (!text) return; if (last && last.href === href && JSON.stringify(last.styles || []) === JSON.stringify(key)) last.text += text; else parts.push({ text, ...(key.length ? { styles: key } : {}), ...(href ? { href } : {}) }); };
  const visit = (node: Node, styles: string[], href?: string) => {
    if (node.nodeType === Node.TEXT_NODE) { add((node.textContent || '').replace(/\u200b/g, ''), styles, href); return; } if (!(node instanceof HTMLElement)) return;
    if (node.tagName === 'BR') { add('\n', styles, href); return; } const style = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', CODE: 'c' }[node.tagName] || node.dataset.style;
    if ((node.tagName === 'DIV' || node.tagName === 'P') && parts.length && !parts.at(-1)!.text.endsWith('\n')) add('\n', styles, href);
    for (const child of node.childNodes) visit(child, style && !styles.includes(style) ? [...styles, style] : styles, node.tagName === 'A' ? node.getAttribute('href') || href : href);
  };
  for (const child of root.childNodes) visit(child, []); const last = parts.at(-1); if (last?.text.endsWith('\n')) { last.text = last.text.slice(0, -1); if (!last.text) parts.pop(); } return parts;
}
const compact = (parts: RichPart[]): string | RichText => parts.some(part => part.styles?.length || part.href) ? { rich: parts } : parts.map(part => part.text).join('');
function offsets(root: HTMLElement): [number, number] | null {
  const selection = getSelection(); if (!selection?.rangeCount || !root.contains(selection.anchorNode)) return null; const range = selection.getRangeAt(0);
  const length = (container: Node, offset: number) => { const before = document.createRange(); before.selectNodeContents(root); before.setEnd(container, offset); const box = document.createElement('div'); box.append(before.cloneContents()); return (box.textContent || '').length + box.querySelectorAll('br').length; };
  return [length(range.startContainer, range.startOffset), length(range.endContainer, range.endOffset)];
}
function select(root: HTMLElement, from: number, to: number) {
  const find = (target: number): [Node, number] => { let left = target; const walk = (node: Node): [Node, number] | null => { if (node.nodeType === Node.TEXT_NODE) { const size = node.textContent!.length; if (left <= size) return [node, left]; left -= size; return null; } if (node.nodeName === 'BR') { if (!left) return [node.parentNode!, [...node.parentNode!.childNodes].indexOf(node as ChildNode)]; left--; return null; } for (const child of node.childNodes) { const found = walk(child); if (found) return found; } return null; }; return walk(root) || [root, root.childNodes.length]; };
  const range = document.createRange(), [a, b] = [find(from), find(to)]; range.setStart(...a); range.setEnd(...b); const selection = getSelection()!; selection.removeAllRanges(); selection.addRange(range);
}
/** Turns a style of the characters from..to on or off. */
function restyle(parts: RichPart[], from: number, to: number, change: (part: RichPart) => RichPart): RichPart[] { let at = 0; return parts.flatMap(part => { const start = at, end = at += part.text.length, a = Math.max(from, start) - start, b = Math.min(to, end) - start; return a >= b ? [part] : [...(a ? [{ ...part, text: part.text.slice(0, a) }] : []), change({ ...part, text: part.text.slice(a, b) }), ...(b < part.text.length ? [{ ...part, text: part.text.slice(b) }] : [])]; }); }

export function RichInput({ label, value, save, done, autoFocus = true, initial, placeholder }: { label: string; value: unknown; save: (value: string | RichText) => void; done?: (move: 'none' | 'down' | 'left' | 'right') => void; autoFocus?: boolean; initial?: string; placeholder?: string }) {
  const ref = useRef<HTMLDivElement>(null), start = useRef(initial !== undefined ? [{ text: initial }] : partsOf(value)), cancelled = useRef(false), [selected, setSelected] = useState(false), [palette, setPalette] = useState<Anchor | null>(null), [link, setLink] = useState<{ range: [number, number]; url: string } | null>(null);
  const callbacks = useRef({ save, value }); callbacks.current = { save, value };
  useLayoutEffect(() => { const root = ref.current!; root.innerHTML = toHtml(start.current); if (autoFocus) { root.focus(); const size = start.current.reduce((sum, part) => sum + part.text.length, 0); select(root, size, size); } }, []);
  const commit = () => { if (cancelled.current || !ref.current) return; const next = compact(readParts(ref.current)); if (JSON.stringify(next) !== JSON.stringify(callbacks.current.value ?? '')) callbacks.current.save(next); };
  useEffect(() => { const root = ref.current; const change = () => { const range = root && offsets(root); setSelected(Boolean(range && range[0] !== range[1])); }; document.addEventListener('selectionchange', change); return () => document.removeEventListener('selectionchange', change); }, []);
  const apply = (range: [number, number] | null, change: (parts: RichPart[]) => (part: RichPart) => RichPart) => { const root = ref.current!; if (!range || range[0] === range[1]) return; const parts = readParts(root), next = restyle(parts, range[0], range[1], change(parts)); root.innerHTML = toHtml(next); root.focus(); select(root, ...range); };
  const covered = (parts: RichPart[], range: [number, number], style: string) => { let at = 0; return parts.every(part => { const from = at, to = at += part.text.length; return to <= range[0] || from >= range[1] || part.styles?.includes(style); }); };
  const toggle = (style: string) => { const range = offsets(ref.current!); if (!range) return; apply(range, parts => { const off = covered(parts, range, style); return part => ({ ...part, styles: off ? part.styles?.filter(value => value !== style) : [...new Set([...(part.styles || []), style])] }); }); };
  const paint = (color: string) => { const range = saved.current; apply(range, () => part => ({ ...part, styles: [...(part.styles || []).filter(value => tags[value] || value.endsWith('_background') !== color.endsWith('_background')), ...(color === 'default' || color === 'default_background' ? [] : [color])] })); };
  const saved = useRef<[number, number] | null>(null), remember = () => { saved.current = offsets(ref.current!); };
  const buttons: [string, string, typeof Bold, string][] = [['b', 'Bold', Bold, 'Mod+B'], ['i', 'Italic', Italic, 'Mod+I'], ['u', 'Underline', Underline, 'Mod+U'], ['s', 'Strikethrough', Strikethrough, 'Mod+Shift+S'], ['c', 'Code', Code, 'Mod+E']];
  return <div className="dbRich">
    <div ref={ref} className="dbRichField" role="textbox" aria-multiline aria-label={label} data-placeholder={placeholder} contentEditable suppressContentEditableWarning data-autofocus={autoFocus || undefined} onBlur={event => { if (!event.currentTarget.parentElement?.contains(event.relatedTarget as Node) && !palette && !link) commit(); }}
      onPaste={event => { event.preventDefault(); event.stopPropagation(); const text = event.clipboardData.getData('text/plain'), range = offsets(ref.current!); if (/^https?:\/\/\S+$/.test(text) && range && range[0] !== range[1]) apply(range, () => part => ({ ...part, href: text })); else document.execCommand('insertText', false, text); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return; const key = event.key.toLowerCase();
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelled.current = true; done?.('none'); }
        else if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); commit(); cancelled.current = true; if (done) done('down'); else { cancelled.current = false; event.currentTarget.blur(); } }
        else if (event.key === 'Enter') { event.preventDefault(); document.execCommand('insertLineBreak'); }
        else if (event.key === 'Tab' && done) { event.preventDefault(); commit(); cancelled.current = true; done(event.shiftKey ? 'left' : 'right'); }
        else if (modKey(event)) { const style = key === 'b' ? 'b' : key === 'i' ? 'i' : key === 'u' ? 'u' : key === 'e' ? 'c' : key === 's' && event.shiftKey ? 's' : ''; if (style) { event.preventDefault(); toggle(style); } else if (key === 'k') { event.preventDefault(); const range = offsets(ref.current!); if (range && range[0] !== range[1]) setLink({ range, url: '' }); } }
      }}/>
    {(selected || palette || link) && <div className="dbRichBar" role="toolbar" aria-label="Text style" onMouseDown={event => { if (!(event.target as Element).matches('input')) event.preventDefault(); }}>
      {link ? <form onSubmit={event => { event.preventDefault(); event.stopPropagation(); const url = link.url.trim(); apply(link.range, () => part => { const { href, ...rest } = part; return url ? { ...rest, href: /^[a-z]+:/i.test(url) ? url : `https://${url}` } : rest; }); setLink(null); }}><input autoFocus aria-label="Link address" placeholder="https://" value={link.url} onChange={event => setLink({ ...link, url: event.target.value })} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') { setLink(null); ref.current?.focus(); } }}/><button type="submit">Set link</button></form>
        : <>{buttons.map(([style, name, Icon, keys]) => <button key={style} type="button" aria-label={name} title={`${name} (${keyLabel(keys)})`} onClick={() => toggle(style)}><Icon size={14}/></button>)}
          <button type="button" aria-label="Link" title={`Link (${keyLabel('Mod+K')})`} onClick={() => { const range = offsets(ref.current!); if (range) setLink({ range, url: '' }); }}><Link size={14}/></button>
          <button type="button" aria-label="Text colour" title="Text colour" onClick={event => { remember(); setPalette(anchorOf(event)); }}><Palette size={14}/></button></>}
    </div>}
    {palette && <Menu label="Text colour" anchor={palette} close={() => setPalette(null)} items={['', '_background'].flatMap(kind => colors.filter(color => color !== 'gray' || true).map((color, index) => ({ label: `${colorLabel(color)}${kind ? ' background' : ''}`, section: index ? undefined : kind ? 'Background' : 'Colour', icon: <span className={`dbSwatch dbText-${color}${kind}`}>A</span>, run: () => paint(color + kind) })))}/>}
  </div>;
}
