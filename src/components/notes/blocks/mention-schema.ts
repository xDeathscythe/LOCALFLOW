import { Node, mergeAttributes } from '@tiptap/core';
import type { DateValue } from '../../../lib/database';
import { formatDate, moments } from '../../../lib/dates';

/** A chip in the text: a page, a date with an optional reminder, a person, or a web link with its icon and title. */
export type MentionAttrs = { kind: 'page' | 'date' | 'person' | 'link' | 'agent'; id?: string | null; label?: string | null; value?: DateValue & { format?: 'full' | 'short' | 'relative' | 'ymd' } | null; url?: string | null; icon?: string | null; /** Template: becomes the date of use */ template?: 'today' | 'now' | 'me' | null };
const wantedDate = () => { const { date } = moments(); return date === 'long' ? 'full' : date; };
export const dateText = (value: MentionAttrs['value'], relative = true) => formatDate(value, { format: value?.format || (relative ? wantedDate() || 'relative' : 'full'), ...(!relative && { time: '24' as const }) });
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
});
export function mentionText(attrs: MentionAttrs, relative = true) {
  if (attrs.template) return `@${attrs.template}`;
  if (attrs.kind === 'date') return `@${dateText(attrs.value, relative) || 'date'}`;
  if (attrs.kind === 'person' || attrs.kind === 'agent') return `@${attrs.label || ''}`;
  if (attrs.kind === 'page') return attrs.label || 'Untitled';
  return attrs.label || attrs.url || '';
}
