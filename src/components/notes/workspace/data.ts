// The page tree and the workspace settings as every part around the pages sees them.
import { useSyncExternalStore } from 'react';
import type { NoteNode } from '../../../lib/workspace';
import type { Workspace, WorkspacePatch } from '../../../lib/features-workspace';
import type { IconValue } from '../PageIcon';
import { assetUrl } from '../../../lib/asset-url';
import { setMoments, showDay } from '../../../lib/dates';

export type ViewId = 'home' | 'inbox' | 'calendar' | 'library' | 'trash' | 'templates';
export const views: Record<ViewId, string> = { home: 'Home', inbox: 'Inbox', calendar: 'Calendar', library: 'All pages', trash: 'Trash', templates: 'Templates' };
export const viewRef = (id: ViewId) => `view:${id}`;
/** A place in Notes: "view:home", or a page with an optional block or database view: "id", "id#block-x", "id?view=y". */
export function parseRef(ref: string) { if (ref.startsWith('view:')) return { view: ref.slice(5) as ViewId, id: '', anchor: '', viewId: '' }; const [, id = '', viewId = '', anchor = ''] = /^([\w-]+)(?:\?view=([^#]+))?(?:#(.+))?$/.exec(ref) || []; return { view: undefined, id, anchor, viewId }; }
// Page lookups share the index of one immutable tree returned by the host.
type Branch = { node: NoteNode; parent?: Branch };
const indexes = new WeakMap<NoteNode[], Map<string, Branch>>();
function pageIndex(items: NoteNode[]) {
  const known = indexes.get(items);
  if (known) return known;
  const index = new Map<string, Branch>();
  const visit = (nodes: NoteNode[], parent?: Branch) => {
    for (const node of nodes) {
      const branch = { node, parent };
      index.set(node.id, branch);
      if (node.children?.length) visit(node.children, branch);
    }
  };
  visit(items);
  indexes.set(items, index);
  return index;
}
export const findNode = (items: NoteNode[], id: string) => pageIndex(items).get(id)?.node;
export const parentOf = (items: NoteNode[], id: string) => pageIndex(items).get(id)?.parent?.node;
/** From the top page down to the page itself. */
export function trailOf(items: NoteNode[], id: string) {
  const path: NoteNode[] = [];
  for (let branch = pageIndex(items).get(id); branch; branch = branch.parent) path.push(branch.node);
  return path.reverse();
}
export const flatNodes = (items: NoteNode[]): NoteNode[] => items.flatMap(item => [item, ...flatNodes(item.children || [])]);
export const shownNodes = (items: NoteNode[]): NoteNode[] => items.filter(item => !item.presentation?.template && !item.presentation?.archived);
export const siblingsOf = (items: NoteNode[], id: string) => shownNodes(parentOf(items, id)?.children ?? items);
export const lookOf = (item?: { presentation?: IconValue } | null): IconValue => ({ icon: item?.presentation?.icon, iconText: item?.presentation?.iconText });
export const pageLink = (ref: string) => `localflow-note://${ref}`;

const empty: Workspace = { favorites: [], recents: [], sections: [{ id: 'favorites', kind: 'favorites' }, { id: 'recents', kind: 'recents' }, { id: 'private', kind: 'private' }], tabs: [{ id: 'main' }], home: { widgets: [] }, calendar: { sources: [], reminders: true, google: true }, settings: { user: { name: '', color: 'blue' }, weekStart: 1, startPage: 'last', newTab: 'search', trashDays: 0, notifications: true, zoom: 1, backup: { enabled: false, folder: '', count: 7 } }, unread: 0 };
let current = empty, loaded = false, stop: (() => void) | null = null; const listeners = new Set<() => void>();
const publish = (value: Workspace) => { current = value; loaded = true; const { timeFormat: time, dateFormat: date, timeZone: zone } = value.settings; setMoments({ time, date, zone, weekStart: value.settings.weekStart }); for (const listener of [...listeners]) listener(); };
// An answer that a newer change has overtaken is left out: shown, it would hide that change, and the next one would be
// built on the old state and store it without the change. The answer to the last change carries everything.
let changes = 0;
export const loadWorkspace = async () => { const at = changes, value = await window.localflow.notesCall('workspaceRead'); if (at === changes || !loaded) publish(value); return current; };
export const saveWorkspace = async (patch: WorkspacePatch) => {
  // Shown at once; the stored form follows.
  const { settings, ...rest } = patch, at = ++changes; publish({ ...current, ...rest, settings: settings ? { ...current.settings, ...settings, user: { ...current.settings.user, ...settings.user }, backup: { ...current.settings.backup, ...settings.backup } } : current.settings });
  try { const value = await window.localflow.notesCall('workspaceSave', patch); if (at === changes) publish(value); } catch (error) { await loadWorkspace(); throw error; }
};
export const workspaceNow = () => current;
/** The picture of a person, when this is the user of this computer. */
export const pictureOf = (name: string) => { const { user } = current.settings; return user.image && user.name && user.name === name ? assetUrl(user.image) : undefined; };
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stop) { stop = window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && (event.tree !== false || event.ids?.includes('workspace'))) void loadWorkspace().catch(console.error); }); if (!loaded) void loadWorkspace().catch(console.error); }
  return () => { listeners.delete(listener); if (!listeners.size) { stop?.(); stop = null; } };
}
export const useWorkspace = () => useSyncExternalStore(subscribe, () => current);

/** A short message at the bottom with one possible action, usually Undo. */
export type Toast = { text: string; action?: { label: string; run: () => void | Promise<unknown> }; error?: boolean };
export const showToast = (toast: Toast) => { window.dispatchEvent(new CustomEvent('localflow-notes-toast', { detail: toast })); };
export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^(Error: )+/, '');
export const save = (patch: WorkspacePatch) => void saveWorkspace(patch).catch(error => showToast({ text: errorText(error), error: true }));
export const toggleFavorite = (favorites: string[], id: string) => save({ favorites: favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id] });
export const openPage = (id: string, options: { newTab?: boolean; peek?: 'side' | 'center' } = {}) => { window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id, ...options } })); };

const day = 86_400_000, relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** "just now", "5 minutes ago", "yesterday", then a date. */
export function ago(value?: string | number) {
  if (!value) return ''; const time = typeof value === 'number' ? value : Date.parse(value), past = Date.now() - time; if (!Number.isFinite(time)) return ''; if (Math.abs(past) < 60_000) return 'just now';
  if (Math.abs(past) < 3_600_000) return relative.format(-Math.round(past / 60_000), 'minute'); if (Math.abs(past) < day) return relative.format(-Math.round(past / 3_600_000), 'hour'); if (Math.abs(past) < 7 * day) return relative.format(-Math.round(past / day), 'day');
  return showDay(time, { length: 'short' });
}
export const bytes = (value = 0) => value < 1000 ? `${value} B` : value < 1e6 ? `${(value / 1e3).toFixed(0)} KB` : value < 1e9 ? `${(value / 1e6).toFixed(1)} MB` : `${(value / 1e9).toFixed(2)} GB`;
export const count = (value: number, one: string, many = `${one}s`) => `${value.toLocaleString()} ${value === 1 ? one : many}`;
