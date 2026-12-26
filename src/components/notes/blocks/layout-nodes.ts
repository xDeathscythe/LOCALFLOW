import { mergeAttributes, type NodeViewRendererProps } from '@tiptap/core';
import { Callout as CalloutNode, Toggle as ToggleNode } from './layout-schema';
export { Columns, Column, ToggleContent, ToggleSummary, Quote } from './layout-schema';
import { bridgeOf, drawIcon, iconOf, releaseIcon } from './bridge';

export const Callout = CalloutNode.extend({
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

export const Toggle = ToggleNode.extend({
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
