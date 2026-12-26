import { CaptionField } from './caption';
import { useEffect, useId, useRef, useState } from 'react';
import CodeBlock from '@tiptap/extension-code-block';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { Captions, Check, Copy, ListOrdered, MoreHorizontal, WandSparkles, WrapText } from 'lucide-react';
import { codeLanguages, formatCode, formatters, grammarOf, languageId, languageName } from './code-languages';
import { registerBox, writeBox } from './markdown';
import { message } from './platform';
import { below, moveFocus, Popover, type Anchor } from './Popover';

type Low = ReturnType<typeof import('lowlight')['createLowlight']>;
let low: Low | null = null, loading: Promise<void> | null = null;
const loadGrammars = () => loading ||= Promise.all([import('lowlight'), import('./code-grammars')]).then(([{ all, createLowlight }, { ownGrammars }]) => { low = createLowlight({ ...all, ...ownGrammars }); });
type Part = { from: number; to: number; className: string };
const cache = new WeakMap<ProseNode, Part[]>();
/** Colors of one block; an unchanged block is never read again. */
function partsOf(node: ProseNode) {
  const known = cache.get(node); if (known) return known;
  const parts: Part[] = [], grammar = grammarOf(node.attrs.language), code = node.textContent;
  if (low && grammar && low.registered(grammar) && code.length < 60_000) {
    let at = 0;
    const visit = (nodes: { type: string; value?: string; properties?: { className?: string[] }; children?: unknown[] }[], names: string[]) => { for (const child of nodes) { if (child.type === 'text') { const length = child.value!.length; if (names.length) parts.push({ from: at, to: at + length, className: names.join(' ') }); at += length; } else visit((child.children || []) as never, [...names, ...(child.properties?.className || [])]); } };
    visit(low.highlight(grammar, code).children as never, []);
  }
  if (low) cache.set(node, parts); return parts;
}
const key = new PluginKey<DecorationSet>('codeColors');
const decorate = (doc: ProseNode) => { const list: Decoration[] = []; doc.descendants((node, pos) => { if (node.type.name === 'codeBlock') { for (const part of partsOf(node)) list.push(Decoration.inline(pos + 1 + part.from, pos + 1 + part.to, { class: part.className })); return false; } return !node.isTextblock; }); return DecorationSet.create(doc, list); };
const hasCode = (doc: ProseNode) => { let found = false; doc.descendants(node => { if (node.type.name === 'codeBlock') found = true; return !found && !node.isTextblock; }); return found; };
const codeColors = () => new Plugin<DecorationSet>({
  key,
  state: {
    init: (_config, state) => decorate(state.doc),
    apply: (tr, value, before, after) => {
      if (tr.getMeta(key)) return decorate(after.doc); if (!tr.docChanged) return value;
      // Typing in normal text only moves the colors along.
      let touched = false; const near = (doc: ProseNode, from: number, to: number) => doc.nodesBetween(Math.max(0, from), Math.min(doc.content.size, to), node => { if (node.type.name === 'codeBlock') touched = true; return !touched && !node.isTextblock; });
      tr.mapping.maps.forEach((map, index) => map.forEach((from, to, newFrom, newTo) => { near(tr.docs[index], from, to); near(index + 1 < tr.docs.length ? tr.docs[index + 1] : after.doc, newFrom, newTo); }));
      return touched ? decorate(after.doc) : value.map(tr.mapping, tr.doc);
    },
  },
  props: { decorations: state => key.getState(state) },
  view: (view: EditorView) => { const start = (doc: ProseNode) => { if (!low && hasCode(doc)) void loadGrammars().then(() => { if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(key, true)); }); }; start(view.state.doc); return { update: (next, before) => { if (!low && next.state.doc !== before.doc) start(next.state.doc); } }; },
});

let drawing: Promise<typeof import('mermaid')['default']> | undefined;
export function Diagram({ code }: { code: string }) {
  const id = 'diagram' + useId().replace(/\W/g, ''), box = useRef<HTMLDivElement>(null), [error, setError] = useState(''), [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark');
  useEffect(() => { const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme || 'dark')); observer.observe(document.documentElement, { attributeFilter: ['data-theme'] }); return () => observer.disconnect(); }, []);
  useEffect(() => {
    let live = true; const timer = setTimeout(() => {
      if (!code.trim()) { setError('Write a Mermaid diagram, for example: graph TD; A-->B'); return; }
      drawing ||= import('mermaid').then(module => module.default);
      void drawing.then(async mermaid => { mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: /light|white/.test(theme) ? 'neutral' : 'dark', fontFamily: 'inherit', suppressErrorRendering: true } as never); const { svg } = await mermaid.render(id, code); if (live && box.current) { box.current.innerHTML = svg; setError(''); } }).catch(failure => { document.getElementById('d' + id)?.remove(); if (live) setError(message(failure)); });
    }, 200); return () => { live = false; clearTimeout(timer); };
  }, [code, theme, id]);
  return <div className="noteDiagram" contentEditable={false}><div ref={box} role="img" aria-label="Diagram" hidden={Boolean(error)}/>{error && <p role="status">{error}</p>}</div>;
}

function CodeView({ node, editor, updateAttributes }: NodeViewProps) {
  const attrs = node.attrs, name = languageName(attrs.language), mermaid = name === 'Mermaid', view = mermaid ? attrs.view || 'split' : 'code';
  const [picker, setPicker] = useState<Anchor | null>(null), [menu, setMenu] = useState<Anchor | null>(null), [query, setQuery] = useState(''), [copied, setCopied] = useState(false), [error, setError] = useState(''), [captioning, setCaptioning] = useState(false), editable = editor.isEditable;
  const wrapped = Boolean(attrs.wrap), lines = attrs.lineNumbers ? node.textContent.split('\n').length : 0;
  const names = [...new Set([...recent(), ...Object.keys(codeLanguages)])].filter(value => value.toLowerCase().includes(query.toLowerCase()));
  const choose = (value: string) => { updateAttributes({ language: languageId(value) }); remember(value); setPicker(null); setQuery(''); editor.commands.focus(); };
  const tidy = () => { setMenu(null); setError(''); const code = node.textContent; void formatCode(code, name).then(next => { let at = -1; editor.state.doc.descendants((child, pos) => { if (child === node) at = pos; return at < 0; }); if (at < 0 || next === code) return; const tr = editor.state.tr; if (next) tr.replaceWith(at + 1, at + 1 + code.length, editor.schema.text(next)); editor.view.dispatch(tr); }).catch(failure => setError(message(failure).split('\n')[0])); };
  return <NodeViewWrapper className="noteCode" data-wrap={wrapped} data-view={view} data-lines={Boolean(lines)}>
    <div className="noteCodeTools" contentEditable={false} data-note-ui>
      <button type="button" aria-label="Code language" aria-haspopup="listbox" disabled={!editable} onClick={event => setPicker(below(event.currentTarget))}>{name}</button>
      {mermaid && editable && <span role="group" aria-label="Diagram view">{(['code', 'preview', 'split'] as const).map(value => <button key={value} type="button" aria-pressed={view === value} onClick={() => updateAttributes({ view: value })}>{value[0].toUpperCase() + value.slice(1)}</button>)}</span>}
      <button type="button" aria-label="Copy code" title="Copy" onClick={() => { void window.localflow.copyText(node.textContent); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check size={14}/> : <Copy size={14}/>}</button>
      {editable && <button type="button" aria-label="Code options" title="More" onClick={event => setMenu(below(event.currentTarget))}><MoreHorizontal size={14}/></button>}
    </div>
    <div className="noteCodeBody">{lines > 0 && view !== 'preview' && <div className="noteCodeLines" aria-hidden contentEditable={false}>{Array.from({ length: lines }, (_, index) => <span key={index}>{index + 1}</span>)}</div>}<pre hidden={view === 'preview'} spellCheck={false}><NodeViewContent<'code'> as="code"/></pre>{view !== 'code' && <Diagram code={node.textContent}/>}</div>
    {error && <p className="noteCodeError" role="alert" contentEditable={false}>{error}</p>}
    {(attrs.caption || captioning) && <figcaption contentEditable={false}><CaptionField value={attrs.caption || ''} editable={editable} autoFocus={captioning} label="Code caption" change={caption => updateAttributes({ caption })} blur={() => setCaptioning(false)} leave={() => { setCaptioning(false); editor.commands.focus(); }}/></figcaption>}
    {picker && <Popover anchor={picker} label="Code language" close={() => { setPicker(null); setQuery(''); }} className="noteSmallMenu noteLanguagePicker"><div onKeyDown={event => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement && names[0]) { event.preventDefault(); choose(names[0]); } else moveFocus(event, 'input,button'); }}><input autoFocus aria-label="Search languages" placeholder="Search languages…" value={query} onChange={event => setQuery(event.target.value)}/><div role="listbox" aria-label="Languages">{names.map(value => <button key={value} type="button" role="option" aria-selected={value === name} onClick={() => choose(value)}><span>{value}</span>{value === name && <Check size={13}/>}</button>)}{!names.length && <small>No language found</small>}</div></div></Popover>}
    {menu && <Popover anchor={menu} label="Code options" role="menu" close={() => setMenu(null)} className="noteSmallMenu"><div onKeyDown={moveFocus}>
      <button type="button" role="menuitemcheckbox" aria-checked={wrapped} onClick={() => updateAttributes({ wrap: wrapped ? null : true })}><WrapText size={14}/><span>Wrap lines</span>{wrapped && <Check size={13}/>}</button>
      <button type="button" role="menuitemcheckbox" aria-checked={Boolean(attrs.lineNumbers)} onClick={() => updateAttributes({ lineNumbers: attrs.lineNumbers ? null : true })}><ListOrdered size={14}/><span>Line numbers</span>{attrs.lineNumbers && <Check size={13}/>}</button>
      <button type="button" role="menuitem" onClick={() => { setMenu(null); setCaptioning(true); }}><Captions size={14}/><span>Caption</span></button>
      <button type="button" role="menuitem" disabled={!formatters[name]} title={formatters[name] ? undefined : `${name} has no formatter`} onClick={tidy}><WandSparkles size={14}/><span>Tidy code</span></button>
    </div></Popover>}
  </NodeViewWrapper>;
}
const recent = () => { try { return JSON.parse(localStorage.getItem('localflow.notes.recent-languages') || '[]') as string[]; } catch { return []; } };
const remember = (name: string) => { try { localStorage.setItem('localflow.notes.recent-languages', JSON.stringify([name, ...recent().filter(value => value !== name)].slice(0, 4))); } catch { /* Only a convenience. */ } };
export const lastLanguage = () => recent()[0];

registerBox('code', { node: 'codeBlock', tag: 'figure', attributes: ['caption', 'wrap', 'lineNumbers', 'view', 'blockId'], build: (attrs, content) => ({ ...content[0], type: 'codeBlock', attrs: { ...content[0]?.attrs, ...attrs }, content: content[0]?.type === 'codeBlock' ? content[0].content : undefined }) });
const flag = (name: string, initial: unknown) => ({ default: initial, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); return value === null ? initial : value === 'true' ? true : value === 'false' ? false : value; }, renderHTML: (attrs: Record<string, unknown>) => { const value = attrs[name]; return value === null || value === undefined ? {} : { [`data-${name}`]: String(value) }; } });
export const NoteCode = CodeBlock.extend({
  addAttributes() { return { ...this.parent?.(), wrap: flag('wrap', null), caption: flag('caption', null), view: flag('view', null), lineNumbers: { ...flag('lineNumbers', null), parseHTML: element => element.getAttribute('data-linenumbers') === 'true' || null } }; },
  addNodeView: () => ReactNodeViewRenderer(CodeView, { stopEvent: ({ event }) => Boolean((event.target as HTMLElement).closest('.noteCodeTools,figcaption,.noteDiagram')) }),
  addProseMirrorPlugins() { return [...(this.parent?.() || []), codeColors()]; },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // The next line starts where this one does.
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection; if (!empty || $from.parent.type !== this.type) return false;
        const before = $from.parent.textContent.slice(0, $from.parentOffset), line = before.slice(before.lastIndexOf('\n') + 1), indent = /^[ \t]*/.exec(line)![0];
        if ($from.parentOffset === $from.parent.content.size && before.endsWith('\n\n') && !line) return editor.chain().command(({ tr }) => { tr.delete($from.pos - 2, $from.pos); return true; }).exitCode().run();
        return editor.commands.command(({ tr, dispatch }) => { if (dispatch) dispatch(tr.insertText('\n' + indent + (/[{([:]\s*$/.test(line) ? '  ' : '')).scrollIntoView()); return true; });
      },
    };
  },
  renderMarkdown(node, helpers, context) {
    const code = node.content?.map(child => child.text || '').join('') || '', fence = '`'.repeat(Math.max(3, ...[...code.matchAll(/`{3,}/g)].map(match => match[0].length + 1))), plain = `${fence}${node.attrs?.language || ''}\n${code}\n${fence}`; void helpers; void context;
    const { caption, wrap, lineNumbers, view } = node.attrs || {}; return caption || wrap || lineNumbers || view ? writeBox('code', node.attrs, plain) : plain;
  },
}).configure({ enableTabIndentation: true, tabSize: 2, HTMLAttributes: {} });
