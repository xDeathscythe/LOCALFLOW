import { useSyncExternalStore } from 'react';
import type { NoteNode, PagePresentation } from '../../../lib/workspace';
import { callNotes } from './platform';

// Titles, icons and paths of all pages, shared by mentions, page links, breadcrumbs and pickers. A rename shows everywhere.
export type PageInfo = { id: string; label: string; kind: NoteNode['kind']; path: { id: string; label: string }[]; presentation?: PagePresentation; children: string[]; updatedAt?: string };
let pages = new Map<string, PageInfo>(), loaded = false, loading: Promise<void> | null = null, stop: (() => void) | null = null;
const listeners = new Set<() => void>();
async function load() {
  const { items } = await window.localflow.notesList(), next = new Map<string, PageInfo>();
  const visit = (nodes: NoteNode[], path: PageInfo['path']) => { for (const node of nodes) { next.set(node.id, { id: node.id, label: node.label, kind: node.kind, path, presentation: node.presentation, updatedAt: node.updatedAt, children: (node.children || []).filter(child => !child.presentation?.template).map(child => child.id) }); visit(node.children || [], [...path, { id: node.id, label: node.label }]); } };
  visit(items, []); pages = next; loaded = true; for (const listener of [...listeners]) listener();
}
const refresh = () => loading ||= load().catch(console.error).finally(() => { loading = null; });
export function subscribePages(listener: () => void) {
  listeners.add(listener);
  // Page switches briefly unmount every subscriber. Keep the snapshot until the tree actually changes.
  if (!stop) stop = window.localflow.onNiwaEvent(event => {
    if (event.type !== 'notes-changed' || event.tree === false) return;
    void (loading || Promise.resolve()).then(() => {
      if (listeners.size) return refresh();
      stop?.(); stop = null; loaded = false; pages.clear();
    });
  });
  if (!loaded) void refresh();
  return () => { listeners.delete(listener); };
}
export const pageInfo = (id: string) => pages.get(id);
export const pagesLoaded = () => loaded;
export const allPages = async () => { if (!loaded || !stop) await refresh(); return [...pages.values()].filter(page => !page.presentation?.template); };
export const usePages = () => useSyncExternalStore(subscribePages, () => pages);
export const usePage = (id?: string) => useSyncExternalStore(subscribePages, () => id ? pages.get(id) : undefined);
const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
export const foldText = plain;
/** Title matches first, then matches inside; recently edited pages before others. */
export function findPages(list: PageInfo[], query: string, limit = 12) {
  const needle = plain(query.trim());
  return list.map(page => { const title = plain(page.label), at = needle ? title.indexOf(needle) : 0; return { page, rank: at < 0 ? -1 : title === needle ? 3 : at === 0 ? 2 : 1 }; })
    .filter(entry => entry.rank >= 0).sort((a, b) => b.rank - a.rank || String(b.page.updatedAt || '').localeCompare(String(a.page.updatedAt || ''))).slice(0, limit).map(entry => entry.page);
}

/** The person at this computer. WORKSPACE stores the name; without it this is "Me". */
export type Person = { name: string; color?: string };
let me: Person = { name: 'Me' }, people: Person[] = [];
export const localUser = () => me;
export const knownPeople = () => [me, ...people.filter(person => person.name !== me.name)];
export async function loadPeople() {
  try {
    const workspace = await callNotes<{ user?: Person; settings?: { user?: Person }; people?: (Person | string)[] }>('workspaceRead'), user = workspace.settings?.user || workspace.user;
    if (user?.name) me = user;
    if (Array.isArray(workspace.people)) people = workspace.people.map(person => typeof person === 'string' ? { name: person } : person);
  } catch { /* Workspace settings are optional. */ }
}
export function rememberPerson(name: string) { if (!knownPeople().some(person => person.name === name)) people = [...people, { name }]; }
