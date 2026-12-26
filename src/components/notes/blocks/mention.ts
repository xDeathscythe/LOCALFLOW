import type { NodeViewRendererProps } from '@tiptap/core';
import { Mention as MentionNode, mentionText, type MentionAttrs } from './mention-schema';
export { dateHref, dateText, mentionFromLink, mentionText, readDateHref, type MentionAttrs } from './mention-schema';
import { formatDate, reminderAt, showMoment } from '../../../lib/dates';
import { assetUrl } from '../../../lib/asset-url';
import { bridgeOf, drawIcon, openPage, releaseIcon } from './bridge';
import { pageInfo, pagesLoaded, subscribePages } from './pages';

// "Tomorrow" becomes "Today" while the page stays open.
const clocks = new Set<() => void>(); let timer: ReturnType<typeof setInterval> | undefined;
const everyMinute = (tick: () => void) => { clocks.add(tick); timer ||= setInterval(() => { for (const run of clocks) run(); }, 60_000); return () => { clocks.delete(tick); if (!clocks.size) { clearInterval(timer); timer = undefined; } }; };

export const Mention = MentionNode.extend({
  addNodeView: () => ({ node, editor, getPos }: NodeViewRendererProps) => {
    const dom = document.createElement('span'), icon = document.createElement('span'), label = document.createElement('span'); let current = node, stop: (() => void) | null = null;
    dom.className = 'noteMention'; dom.contentEditable = 'false'; icon.className = 'noteMentionIcon'; dom.append(icon, label);
    const paint = () => {
      const attrs = current.attrs as MentionAttrs; dom.dataset.kind = attrs.kind; dom.dataset.type = 'mention'; let text = mentionText(attrs); icon.hidden = attrs.kind === 'date' || attrs.kind === 'person'; if (attrs.kind === 'agent') { icon.textContent = attrs.icon || '🤖'; dom.title = `Agent ${attrs.label || ''} · click to see its work`; }
      if (attrs.kind === 'page') { const [id] = (attrs.id || '').split('#'), page = pageInfo(id); dom.dataset.pageId = id; dom.dataset.missing = String(pagesLoaded() && !page); text = page?.label || attrs.label || 'Untitled'; drawIcon(icon, page?.presentation || {}, 15, page?.kind || 'note'); dom.title = page ? [...page.path.map(step => step.label), page.label].join(' / ') : 'This page was deleted'; }
      if (attrs.kind === 'link') { dom.title = attrs.url || ''; icon.replaceChildren(); if (attrs.icon) { const image = document.createElement('img'); image.src = assetUrl(attrs.icon)!; image.alt = ''; icon.append(image); } else icon.textContent = '↗'; }
      if (attrs.kind === 'date') { const at = attrs.value && reminderAt(attrs.value); dom.dataset.reminder = at ? Date.parse(at) <= Date.now() ? 'due' : 'set' : ''; dom.title = formatDate(attrs.value) + (at ? ` · reminder ${showMoment(at)}` : ''); }
      label.textContent = text;
    };
    const kind = (node.attrs as MentionAttrs).kind; stop = kind === 'page' ? subscribePages(paint) : kind === 'date' ? everyMinute(paint) : null;
    dom.addEventListener('click', event => {
      const attrs = current.attrs as MentionAttrs; if (event.shiftKey) return; event.preventDefault();
      if (attrs.kind === 'page' && attrs.id) { if (event.metaKey || event.ctrlKey) window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id: attrs.id, newTab: true } })); else openPage(editor, attrs.id); }
      if (attrs.kind === 'agent') window.dispatchEvent(new CustomEvent('localflow-ask', { detail: { view: 'agents' } }));
      if (attrs.kind === 'link' && attrs.url) { const link = document.createElement('a'); link.href = attrs.url; link.rel = 'noreferrer'; document.body.append(link); link.click(); link.remove(); }
      const pos = getPos(); if (attrs.kind === 'date' && editor.isEditable && typeof pos === 'number') bridgeOf(editor).request?.({ type: 'date', pos, element: dom });
    });
    paint();
    return { dom, ignoreMutation: () => true, selectNode: () => dom.classList.add('ProseMirror-selectednode'), deselectNode: () => dom.classList.remove('ProseMirror-selectednode'), update: next => { if (next.type !== current.type || next.attrs.kind !== current.attrs.kind) return false; current = next; paint(); return true; }, destroy: () => { stop?.(); releaseIcon(icon); } };
  },
});
