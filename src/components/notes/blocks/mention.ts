import { Node, mergeAttributes, type NodeViewRendererProps } from '@tiptap/core';
import type { DateValue } from '../../../lib/database';
import { formatDate, moments, reminderAt, showMoment } from '../../../lib/dates';
import { assetUrl } from '../../../lib/asset-url';
import { bridgeOf, drawIcon, openPage, releaseIcon } from './bridge';
import { pageInfo, pagesLoaded, subscribePages } from './pages';

/** A chip in the text: a page, a date with an optional reminder, a person, or a web link with its icon and title. */
export type MentionAttrs = { kind: 'page' | 'date' | 'person' | 'link' | 'agent'; id?: string | null; label?: string | null; value?: DateValue & { format?: 'full' | 'short' | 'relative' | 'ymd' } | null; url?: string | null; icon?: string | null; /** Template: becomes the date of use */ template?: 'today' | 'now' | 'me' | null };
const wantedDate = () => { const { date } = moments(); return date === 'long' ? 'full' : date; };
export const dateText = (value: MentionAttrs['value'], relative = true) => formatDate(value, { format: value?.format || wantedDate() || (relative ? 'relative' : 'full') });
/** Dates in Markdown: [Tomorrow](localflow-date:2026-12-26T09:00/2026-12-27?remind=30&at=09:00) */
export function dateHref(value: DateValue & { format?: string } = {}) {
  const extra = new URLSearchParams({ ...(value.reminder ? { remind: String(value.reminder.minutesBefore), ...(value.reminder.at ? { at: value.reminder.at } : {}) } : {}), ...(value.timeZone ? { zone: value.timeZone } : {}), ...(value.format ? { format: value.format } : {}) }).toString();
  return `localflow-date:${value.start || ''}${value.end ? `/${value.end}` : ''}${extra ? `?${extra}` : ''}`;
}
export function readDateHref(href: string): MentionAttrs['value'] {
  const [range, query] = href.slice('localflow-date:'.length).split('?'), [start, end] = range.split('/'), extra = new URLSearchParams(query);
  if (!/^\d{4}-\d{2}-\d{2}/.test(start)) return null;
  return { start, ...(end ? { end } : {}), ...(extra.get('zone') ? { timeZone: extra.get('zone')! } : {}), ...(extra.get('remind') ? { reminder: { minutesBefore: Number(extra.get('remind')) || 0, ...(extra.get('at') ? { at: extra.get('at')! } : {}) } } : {}), ...(extra.get('format') ? { format: extra.get('format') as 'full' } : {}) };
}
const escape = (text: string) => text.replace(/[[\]\\]/g, '\\$&').replace(/\n/g, ' ');
export function mentionFromLink(href: string, title: string | null | undefined, text: string): MentionAttrs | null {
  if (href.startsWith('localflow-date:')) { const value = readDateHref(href); return value ? { kind: 'date', value } : null; }
  if (href.startsWith('localflow-agent:')) return { kind: 'agent', id: href.slice('localflow-agent:'.length), label: text.replace(/^@/, '') };
  if (href.startsWith('localflow-person:')) return { kind: 'person', label: decodeURIComponent(href.slice('localflow-person:'.length)) || text.replace(/^@/, '') };
  if (title !== 'mention') return null;
  if (href.startsWith('localflow-note://')) return { kind: 'page', id: href.slice('localflow-note://'.length), label: text };
  return /^https?:/.test(href) ? { kind: 'link', url: href, label: text } : null;
}
// "Tomorrow" becomes "Today" while the page stays open.
const clocks = new Set<() => void>(); let timer: ReturnType<typeof setInterval> | undefined;
const everyMinute = (tick: () => void) => { clocks.add(tick); timer ||= setInterval(() => { for (const run of clocks) run(); }, 60_000); return () => { clocks.delete(tick); if (!clocks.size) { clearInterval(timer); timer = undefined; } }; };

export const Mention = Node.create({
  name: 'mention', group: 'inline', inline: true, atom: true, selectable: true, draggable: true,
  addAttributes: () => Object.fromEntries((['kind', 'id', 'label', 'url', 'icon', 'template', 'value'] as const).map(name => [name, {
    default: name === 'kind' ? 'page' : null, parseHTML: (element: HTMLElement) => { const value = element.getAttribute(`data-${name}`); if (name !== 'value') return value; try { return value && JSON.parse(value); } catch { return null; } },
    renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { [`data-${name}`]: name === 'value' ? JSON.stringify(attrs.value) : attrs[name] } : {},
  }])),
  parseHTML: () => [{ tag: 'span[data-type="mention"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'mention' }), mentionText(node.attrs as MentionAttrs)],
  renderText: ({ node }) => mentionText(node.attrs as MentionAttrs),
  renderMarkdown: node => {
    const attrs = node.attrs as MentionAttrs, text = escape(mentionText(attrs, false));
    return attrs.kind === 'page' ? `[${text}](localflow-note://${attrs.id} "mention")` : attrs.kind === 'date' ? `[${text}](${dateHref(attrs.value || {})})` : attrs.kind === 'person' ? `[${text}](localflow-person:${encodeURIComponent(attrs.label || '')})` : attrs.kind === 'agent' ? `[${text}](localflow-agent:${String(attrs.id || '').replace(/[^\w-]/g, '')})` : `[${text}](${attrs.url} "mention")`;
  },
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
export function mentionText(attrs: MentionAttrs, relative = true) {
  if (attrs.template) return `@${attrs.template}`;
  if (attrs.kind === 'date') return `@${dateText(attrs.value, relative) || 'date'}`;
  if (attrs.kind === 'person' || attrs.kind === 'agent') return `@${attrs.label || ''}`;
  if (attrs.kind === 'page') return pageInfo((attrs.id || '').split('#')[0])?.label || attrs.label || 'Untitled';
  return attrs.label || attrs.url || '';
}
