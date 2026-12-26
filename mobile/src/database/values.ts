import { formatValue } from '../../../host/notes/database-values.mjs';
import type { Property } from '../../../src/lib/database';
import type { DatabaseProperty, DatabaseResult, DatabaseRow, DatabaseView } from '@/core';

export type DateValue = { start?: string | null; end?: string | null };
export { canWriteProperty as canEdit } from '../core/properties.ts';

export const layoutOf = (type?: string) => {
  switch (type) {
    case 'list': case 'feed': case 'timeline': case 'map': case 'board': case 'gallery': case 'calendar': return type;
    default: return 'table';
  }
};

export function propertyText(property: DatabaseProperty, value: unknown) {
  if (property.type === 'button') return String(property.buttonLabel || property.name);
  if (property.type === 'verification' && (value as { state?: string })?.state === 'unverified') return 'Unverified';
  if (property.type === 'files') return textOf(value);
  return formatValue(property as Property, value);
}

export const listOf = (value: unknown): string[] => Array.isArray(value) ? value.map(item => textOf(item)).filter(Boolean) : textOf(value) ? [textOf(value)] : [];
export const dateOf = (value: unknown): DateValue => value && typeof value === 'object' && !Array.isArray(value) ? value as DateValue : { start: typeof value === 'string' ? value : undefined };

/** "3 Jan", "3 Jan 2025", "3–5 Jan". Only the day counts, so the time zone cannot move it. */
export function dateText({ start, end }: DateValue, now = new Date()): string {
  const parse = (value?: string | null) => { const [y, m, d] = (value ?? '').slice(0, 10).split('-').map(Number); return y && m && d ? new Date(y, m - 1, d) : undefined; };
  const from = parse(start), to = parse(end);
  if (!from) return '';
  const show = (date: Date, month = true) => date.toLocaleDateString('en-GB', { day: 'numeric', ...(month && { month: 'short' }), ...(month && date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
  if (!to || to.getTime() === from.getTime()) return show(from);
  return `${show(from, from.getMonth() !== to.getMonth() || from.getFullYear() !== to.getFullYear())}–${show(to)}`;
}

/** Any stored value as one line of text. */
export function textOf(value: unknown): string {
  if (value === null || value === undefined || value === false) return '';
  if (value === true) return 'Yes';
  if (typeof value === 'number') return value.toLocaleString('en-GB', { maximumFractionDigits: 6 });
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join(', ');
  if (typeof value === 'object') { const item = value as Record<string, unknown>;
    if (Array.isArray(item.rich)) return item.rich.map(part => part.text).join('');
    if (item.state) return String(item.state);
    if (item.address || item.lat != null) return [item.name, item.address].filter(Boolean).join(', ') || [item.lat, item.lon].join(', ');
    return 'start' in item ? dateText(item as DateValue) : textOf(item.name ?? item.label ?? item.title ?? item.url ?? item.email); }
  return String(value);
}

export const titleOf = (row: DatabaseRow, properties: DatabaseProperty[]): string => (textOf(row.values[properties.find(property => property.type === 'title')?.id ?? 'title']) || 'Untitled') + (row.children ? `  › ${row.children}` : '');
/** How far along a status is, 0–1, from the order of its options. */
export function progressOf(property: DatabaseProperty, value: unknown): number {
  const at = property.options?.findIndex(option => option.name === textOf(value)) ?? -1, last = (property.options?.length ?? 1) - 1;
  return at < 0 || last < 1 ? 0 : at / last;
}

const WORTH = ['date', 'select', 'multi_select', 'number', 'person', 'text', 'url', 'email', 'phone', 'checkbox', 'formula', 'rollup', 'relation', 'files', 'unique_id', 'place', 'verification', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by'];
/** The properties that say most about a row, in reading order. A view's own choice comes first. */
export function telling(properties: DatabaseProperty[], view?: DatabaseView): DatabaseProperty[] {
  if (Array.isArray(view?.visible) || Array.isArray(view?.order)) return shownIn(properties, view);
  return properties.filter(property => WORTH.includes(property.type)).sort((a, b) => WORTH.indexOf(a.type) - WORTH.indexOf(b.type));
}
export const shownIn = (properties: DatabaseProperty[], view?: DatabaseView): DatabaseProperty[] => {
  const order = Array.isArray(view?.order) ? view.order : [];
  return properties.filter(property => property.type !== 'title' && (!Array.isArray(view?.visible) || view.visible.includes(property.id)))
    .sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : Infinity) - (order.includes(b.id) ? order.indexOf(b.id) : Infinity));
};

/** Weeks of a month as ISO days; days of the neighbouring months fill the first and last week. */
export function monthDays(month: string, firstWeekday: number): string[] {
  const [y, m] = month.split('-').map(Number), lead = (new Date(y, m - 1, 1).getDay() - firstWeekday + 7) % 7, days = new Date(y, m, 0).getDate();
  return Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => isoDay(new Date(y, m - 1, 1 - lead + i)));
}
export const isoDay = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export function stepMonth(month: string, by: number): string { const [y, m] = month.split('-').map(Number); return isoDay(new Date(y, m - 1 + by, 1)).slice(0, 7); }
export const covers = (value: DateValue, day: string): boolean => Boolean(value.start) && value.start!.slice(0, 10) <= day && (value.end || value.start)!.slice(0, 10) >= day;

/** Multi-select rows can occur in more than one group. Keep each appearance distinct. */
export function groupedRows(rows: DatabaseRow[], groups?: DatabaseResult['groups']) {
  if (!groups?.length) return rows.map(row => ({ key: row.id, row }));
  const byId = new Map(rows.map(row => [row.id, row]));
  return groups.filter(g => !g.hidden).flatMap(g => [
    { key: 'group-' + g.key, label: g.label + ' · ' + g.count },
    ...(g.rowIds ?? []).flatMap(id => byId.has(id) ? [{ key: JSON.stringify([g.key, id]), row: byId.get(id)! }] : []),
  ]);
}
