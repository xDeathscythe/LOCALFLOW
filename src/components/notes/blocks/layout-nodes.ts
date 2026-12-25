import { Node, mergeAttributes, wrappingInputRule, type NodeViewRendererProps } from '@tiptap/core';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import Blockquote from '@tiptap/extension-blockquote';
import { bridgeOf, drawIcon, iconOf, releaseIcon } from './bridge';
import { registerBox, writeBox } from './markdown';

const kept = ['tone', 'textTone', 'blockId'];
registerBox('callout', { node: 'callout', tag: 'aside', attributes: ['icon', ...kept] });
registerBox('columns', { node: 'columns', attributes: ['spreadLeft', 'spreadRight'] });
registerBox('column', { node: 'column', attributes: ['width', ...kept], read: element => ({ width: Number(element['data-column-width']) || null }) });
registerBox('toggle', { node: 'details', tag: 'details', attributes: ['open', ...kept], build: (attrs, content) => {
  const [first, ...rest] = content, title = first && ['paragraph', 'heading'].includes(first.type!) ? first : undefined, body = title ? rest : content;
  const inline = (title?.content || []).filter(node => node.text !== '\u00a0');
  return { type: 'details', attrs, content: [{ type: 'detailsSummary', attrs: title?.type === 'heading' ? { level: title.attrs!.level } : undefined, content: inline }, { type: 'detailsContent', content: body.length ? body : [{ type: 'paragraph' }] }] };
} });
registerBox('large-quote', { node: 'blockquote', attributes: ['size', ...kept] });
registerBox('tabs', { node: 'tabs' });
registerBox('tab', { node: 'tab', attributes: ['title', 'icon'] });

export const Callout = Node.create({
  name: 'callout', group: 'block', content: 'block+', defining: true,
  addAttributes: () => ({ icon: { default: null, parseHTML: element => element.getAttribute('data-icon'), renderHTML: attrs => attrs.icon ? { 'data-icon': attrs.icon } : {} } }),
  parseHTML: () => [{ tag: 'aside' }, { tag: 'figure.callout' }],
  renderHTML: ({ node, HTMLAttributes }) => {
    const icon = iconOf(node.attrs.icon).iconText;
    return ['aside', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), ...(icon && !icon.startsWith('i:') ? [['span', { 'data-callout-icon': '' }, icon]] : []), ['div', 0]] as never;
  },
  renderMarkdown: (node, helpers) => writeBox('callout', node.attrs, helpers.renderChildren(node.content || [], '\n\n')),
  addNodeView: () => ({ node, editor, getPos, HTMLAttributes }: NodeViewRendererProps) => {
    const dom = document.createElement('aside'), button = document.createElement('button'), content = document.createElement('div'); let current = node;
    for (const [name, value] of Object.entries(mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }))) dom.setAttribute(name, String(value));
    button.type = 'button'; button.className = 'noteCalloutIcon'; button.contentEditable = 'false'; button.setAttribute('aria-label', 'Callout icon'); content.className = 'noteCalloutBody'; dom.append(button, content);
    const paint = () => { const none = !current.attrs.icon || current.attrs.icon === 'none'; button.hidden = none; dom.dataset.hasIcon = String(!none); if (!none) drawIcon(button, iconOf(current.attrs.icon), 20); };
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => { const pos = getPos(); if (editor.isEditable && typeof pos === 'number') bridgeOf(editor).request?.({ type: 'icon', pos, element: button, value: iconOf(current.attrs.icon) }); });
    paint();
    return {
      dom, contentDOM: content, ignoreMutation: mutation => mutation.type !== 'selection' && !content.contains(mutation.target),
      update: next => { if (next.type !== current.type) return false; const same = next.attrs.icon === current.attrs.icon; current = next; for (const [key, name] of [['tone', 'data-block-tone'], ['textTone', 'data-text-tone']]) if (next.attrs[key] && next.attrs[key] !== 'default') dom.setAttribute(name, next.attrs[key]); else dom.removeAttribute(name); if (next.attrs.blockId) { dom.dataset.blockId = next.attrs.blockId; dom.id = `block-${next.attrs.blockId}`; } if (!same) paint(); return true; },
      destroy: () => releaseIcon(button),
    };
  },
});

export const Columns = Node.create({
  name: 'columns', group: 'block', content: 'column{2,}', defining: true, isolating: true,
  // How far the columns reach into the page margin on each side, 0–1 of the free space there.
  addAttributes: () => Object.fromEntries((['Left', 'Right'] as const).map(side => [`spread${side}`, { default: null, parseHTML: (element: HTMLElement) => { const value = Number(element.getAttribute(`data-spread-${side.toLowerCase()}`)); return value > 0 && value <= 1 ? value : null; }, renderHTML: (attrs: Record<string, unknown>) => { const value = Number(attrs[`spread${side}`]); return value > 0 && value <= 1 ? { [`data-spread-${side.toLowerCase()}`]: value, style: `--spread-${side.toLowerCase()}: ${value}` } : {}; } }])),
  parseHTML: () => [{ tag: 'div[data-type="columns"]' }, { tag: '.column-list' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'columns' }), 0],
  renderMarkdown: (node, helpers) => writeBox('columns', node.attrs, helpers.renderChildren(node.content || [], '\n\n')),
});
export const Column = Node.create({
  name: 'column', content: 'block+', defining: true, isolating: true,
  addAttributes: () => ({ width: { default: null, parseHTML: element => { const width = Number(element.getAttribute('data-column-width')) || Number(element.getAttribute('data-notion-column-ratio')) * 100 || parseFloat(element.style.width); return Number.isFinite(width) && width > 0 && width <= 100 ? width : null; }, renderHTML: attrs => attrs.width > 0 && attrs.width <= 100 ? { 'data-column-width': attrs.width, style: `flex: ${attrs.width} 1 0%` } : {} } }),
  parseHTML: () => [{ tag: 'div[data-type="column"]' }, { tag: '.column' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'column' }), 0],
  renderMarkdown: (node, helpers) => writeBox('column', node.attrs, helpers.renderChildren(node.content || [], '\n\n')),
});

// The open state is saved, but opening a toggle is no step to undo. All other attributes stay.
export const Toggle = Details.extend({
  allowGapCursor: true,
  renderMarkdown: (node, helpers) => {
    const summary = node.content?.[0], body = node.content?.[1], level = Number(summary?.attrs?.level) || 0;
    return writeBox('toggle', node.attrs, helpers.renderChildren(body?.content || [], '\n\n'), `<summary>${level ? '#'.repeat(level) + ' ' : ''}${helpers.renderChildren(summary?.content || []) || '&nbsp;'}</summary>\n`);
  },
  addNodeView() {
    return ({ node, editor, getPos, HTMLAttributes }: NodeViewRendererProps) => {
      const dom = document.createElement('div'), button = document.createElement('button'), content = document.createElement('div'); let current = node, open = Boolean(node.attrs.open);
      for (const [name, value] of Object.entries(mergeAttributes(HTMLAttributes, { 'data-type': 'details' }))) if (name !== 'open') dom.setAttribute(name, String(value));
      button.type = 'button'; button.contentEditable = 'false'; dom.append(button, content);
      const paint = () => { dom.classList.toggle('is-open', open); button.setAttribute('aria-expanded', String(open)); button.setAttribute('aria-label', open ? 'Close toggle' : 'Open toggle'); };
      const toggle = () => { const pos = getPos(); open = !open; paint(); if (editor.isEditable && typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'open', open).setMeta('addToHistory', false)); };
      button.addEventListener('mousedown', event => event.preventDefault()); button.addEventListener('click', toggle);
      // Search and links to a block open what hides it, also in a locked page.
      dom.addEventListener('note-reveal', () => { if (!open) { open = true; paint(); } }); dom.addEventListener('beforematch', () => { if (!open) toggle(); }); paint();
      return {
        dom, contentDOM: content, ignoreMutation: mutation => mutation.type !== 'selection' && (!content.contains(mutation.target) || mutation.target === content && mutation.type === 'attributes'),
        update: next => { if (next.type !== current.type) return false; if (next.attrs.open !== current.attrs.open || Boolean(next.attrs.open) !== open) { open = Boolean(next.attrs.open); paint(); } current = next; for (const [key, name] of [['tone', 'data-block-tone'], ['textTone', 'data-text-tone']]) if (next.attrs[key] && next.attrs[key] !== 'default') dom.setAttribute(name, next.attrs[key]); else dom.removeAttribute(name); if (next.attrs.blockId) { dom.dataset.blockId = next.attrs.blockId; dom.id = `block-${next.attrs.blockId}`; } return true; },
      };
    };
  },
});
export const ToggleSummary = DetailsSummary;
export const ToggleContent = DetailsContent.extend({ addNodeView: () => null as never });

export const Quote = Blockquote.extend({
  addAttributes() { return { ...this.parent?.(), size: { default: null, parseHTML: element => element.getAttribute('data-size'), renderHTML: attrs => attrs.size === 'large' ? { 'data-size': 'large' } : {} } }; },
  // > makes a toggle; a quote is " or |.
  addInputRules() { return [wrappingInputRule({ find: /^\s*["“|]\s$/, type: this.type })]; },
  renderMarkdown(node, helpers, context) { return node.attrs?.size === 'large' ? writeBox('large-quote', node.attrs, helpers.renderChildren(node.content || [], '\n\n')) : (this as unknown as { parent: typeof Blockquote.config.renderMarkdown }).parent?.(node, helpers, context) || ''; },
});
