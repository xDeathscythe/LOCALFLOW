import { BlockMath, InlineMath } from '@tiptap/extension-mathematics';
import { InputRule, type Editor, type NodeViewRendererProps } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import katex from 'katex';
import { bridgeOf } from './bridge';

const options = { throwOnError: false, trust: false };
const view = (display: boolean) => ({ node, editor, getPos }: NodeViewRendererProps) => {
  const dom = document.createElement(display ? 'div' : 'span'), inner = document.createElement(display ? 'div' : 'span'); let current = node;
  dom.className = 'tiptap-mathematics-render'; dom.dataset.type = display ? 'block-math' : 'inline-math'; dom.contentEditable = 'false'; inner.className = display ? 'block-math-inner' : 'inline-math-inner'; dom.append(inner); dom.setAttribute('role', 'math');
  const paint = () => { const latex = current.attrs.latex || ''; dom.dataset.latex = latex; dom.dataset.empty = String(!latex.trim()); dom.setAttribute('aria-label', latex || 'Empty equation'); if (current.attrs.blockId) { dom.dataset.blockId = current.attrs.blockId; dom.id = `block-${current.attrs.blockId}`; } if (latex.trim()) katex.render(latex, inner, { ...options, displayMode: display }); else inner.textContent = display ? 'Write an equation' : 'Equation'; };
  const edit = () => { const pos = getPos(); if (editor.isEditable && typeof pos === 'number') bridgeOf(editor as Editor).request?.({ type: 'math', pos, element: dom }); };
  dom.addEventListener('click', edit); paint();
  // The caret that reaches an inline equation with the arrow keys opens its editor, as a click does.
  const passed = () => { if (display) return; setTimeout(() => { const pos = getPos(), { selection } = editor.state; if (editor.view.hasFocus() && selection instanceof NodeSelection && selection.from === pos && dom.classList.contains('ProseMirror-selectednode')) edit(); }); };
  return { dom, ignoreMutation: () => true, selectNode: () => { dom.classList.add('ProseMirror-selectednode'); passed(); }, deselectNode: () => dom.classList.remove('ProseMirror-selectednode'), update: (next: typeof node) => { if (next.type !== current.type) return false; const same = next.attrs.latex === current.attrs.latex; current = next; if (!same) paint(); return true; } };
};
export const NoteInlineMath = InlineMath.extend({ addNodeView: () => view(false), addInputRules() { return [new InputRule({ find: /\$\$([^$\n]+)\$\$$/, handler: ({ state, range, match }) => { state.tr.replaceWith(range.from, range.to, this.type.create({ latex: match[1].trim() })); } })]; } }).configure({ katexOptions: options });
export const NoteBlockMath = BlockMath.extend({ addNodeView: () => view(true), addInputRules: () => [] }).configure({ katexOptions: options });
