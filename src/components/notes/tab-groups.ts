// Tab groups, the order of grouped tabs and the split view of the Notes window. Kept beside the tabs in local storage,
// under a key of their own, so that an earlier version still reads its tabs unchanged.
import type { Tab } from './PageTabs';

export const groupColors = ['gray', 'blue', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'brown'] as const;
export type TabGroup = { id: string; name: string; color: string; collapsed?: boolean };
export type SplitView = { ref: string; size: number };
export type TabLayout = { groups: TabGroup[]; member: Record<string, string>; split: SplitView | null };
export type GroupChange =
  | { type: 'create'; keys: string[]; name?: string; color?: string; id?: string }
  | { type: 'add'; keys: string[]; group: string }
  | { type: 'leave'; keys: string[] }
  | { type: 'rename'; group: string; name: string }
  | { type: 'color'; group: string; color: string }
  | { type: 'collapse'; group: string; collapsed?: boolean }
  | { type: 'ungroup'; group: string }
  | { type: 'shift'; group: string; by: -1 | 1 }
  /** moves tabs before another tab or to the end; they join the group of the place they land in */
  | { type: 'order'; keys: string[]; before?: string; group?: string | null };

const KEY = 'localflow.notes.tab-groups.v1';
const clean = (text: unknown, max: number) => typeof text === 'string' ? text.slice(0, max) : '';
export function loadTabLayout(storage: Pick<Storage, 'getItem'>): TabLayout {
  try {
    const value = JSON.parse(storage.getItem(KEY) || 'null'), seen = new Set<string>();
    const groups: TabGroup[] = (Array.isArray(value?.groups) ? value.groups : []).flatMap((group: TabGroup) => { const id = clean(group?.id, 60); if (!id || seen.has(id)) return []; seen.add(id); return [{ id, name: clean(group.name, 80), color: (groupColors as readonly string[]).includes(group.color) ? group.color : 'gray', ...(group.collapsed ? { collapsed: true } : {}) }]; });
    const member = Object.fromEntries(Object.entries(value?.member && typeof value.member === 'object' ? value.member : {}).filter(([key, id]) => typeof key === 'string' && typeof id === 'string' && seen.has(id))) as Record<string, string>;
    const split = typeof value?.split?.ref === 'string' && value.split.ref.length < 300 ? { ref: value.split.ref, size: Math.max(.2, Math.min(.8, Number(value.split.size) || .5)) } : null;
    return { groups, member, split };
  } catch { return { groups: [], member: {}, split: null }; }
}
export function saveTabLayout(storage: Pick<Storage, 'setItem'>, tabs: Tab[], groups: TabGroup[], split: SplitView | null) {
  const member = Object.fromEntries(tabs.flatMap(tab => tab.group ? [[tab.key, tab.group]] : []));
  try { storage.setItem(KEY, JSON.stringify({ groups: groups.filter(group => Object.values(member).includes(group.id)), member, split })); } catch { /* Only the arrangement of the window. */ }
}
/** Tabs as kept in memory: with the group they belong to. */
export const withGroups = (tabs: Tab[], member: Record<string, string>) => arrange(tabs.map(tab => member[tab.key] && !tab.pinned ? { ...tab, group: member[tab.key] } : tab));

/** Pinned tabs first, then the rest; the tabs of one group stand together where its first tab is. */
export function arrange(tabs: Tab[]): Tab[] {
  const pinned = tabs.filter(tab => tab.pinned), rest = tabs.filter(tab => !tab.pinned), out: Tab[] = [], done = new Set<string>();
  for (const tab of rest) { if (!tab.group) { out.push(tab); continue; } if (done.has(tab.group)) continue; done.add(tab.group); out.push(...rest.filter(other => other.group === tab.group)); }
  return [...pinned.map(({ group: _gone, ...tab }) => tab), ...out];
}
/** Groups without tabs go. */
export const prune = (tabs: Tab[], groups: TabGroup[]) => groups.filter(group => tabs.some(tab => tab.group === group.id));

export function changeGroups(tabs: Tab[], groups: TabGroup[], change: GroupChange): { tabs: Tab[]; groups: TabGroup[] } {
  const set = (keys: string[], group: string | undefined) => tabs.map(tab => keys.includes(tab.key) && !(group && tab.pinned) ? { ...tab, group } : tab);
  let next = tabs, list = groups;
  switch (change.type) {
    case 'create': { const id = change.id || `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, used = new Set(groups.map(group => group.color)), color = change.color || groupColors.find(name => !used.has(name)) || 'gray';
      const chosen = tabs.filter(tab => change.keys.includes(tab.key) && !tab.pinned).map(tab => ({ ...tab, group: id })); if (!chosen.length) break; list = [...groups, { id, name: change.name || '', color }];
      const taken = new Set(chosen.map(tab => tab.key)), others = tabs.filter(tab => !taken.has(tab.key)), at = tabs.slice(0, tabs.findIndex(tab => taken.has(tab.key))).filter(tab => !taken.has(tab.key)).length;
      next = [...others.slice(0, at), ...chosen, ...others.slice(at)]; break; }
    case 'add': next = set(change.keys, change.group); if (list.find(group => group.id === change.group)?.collapsed) list = list.map(group => group.id === change.group ? { ...group, collapsed: false } : group); break;
    case 'leave': { const leaving = tabs.filter(tab => change.keys.includes(tab.key)).map(tab => ({ ...tab, group: undefined })), group = tabs.find(tab => change.keys.includes(tab.key))?.group, rest = tabs.filter(tab => !change.keys.includes(tab.key)), last = group ? rest.map(tab => tab.group).lastIndexOf(group) : -1;
      next = last >= 0 ? [...rest.slice(0, last + 1), ...leaving, ...rest.slice(last + 1)] : set(change.keys, undefined); break; }
    case 'rename': list = groups.map(group => group.id === change.group ? { ...group, name: change.name.slice(0, 80) } : group); break;
    case 'color': list = groups.map(group => group.id === change.group ? { ...group, color: change.color } : group); break;
    case 'collapse': list = groups.map(group => group.id === change.group ? { ...group, collapsed: change.collapsed ?? !group.collapsed } : group); break;
    case 'ungroup': next = tabs.map(tab => tab.group === change.group ? { ...tab, group: undefined } : tab); break;
    case 'shift': {
      // A group steps over the next tab or the next whole group.
      const ordered = arrange(tabs), inside = ordered.filter(tab => tab.group === change.group), outside = ordered.filter(tab => tab.group !== change.group), start = ordered.indexOf(inside[0]); if (!inside.length) break;
      const units: Tab[][] = []; for (const tab of outside) { const last = units.at(-1); if (tab.group && last?.[0].group === tab.group) last.push(tab); else units.push([tab]); }
      let at = units.findIndex(unit => ordered.indexOf(unit[0]) > start); if (at < 0) at = units.length; at = Math.max(units.filter(unit => unit[0].pinned).length, Math.min(units.length, at + (change.by < 0 ? -1 : 1)));
      next = [...units.slice(0, at).flat(), ...inside, ...units.slice(at).flat()]; break; }
    case 'order': {
      const moving = tabs.filter(tab => change.keys.includes(tab.key)), rest = tabs.filter(tab => !change.keys.includes(tab.key)); if (!moving.length || (change.before && change.keys.includes(change.before))) break;
      const at = change.before ? rest.findIndex(tab => tab.key === change.before) : rest.length, target = change.group !== undefined ? change.group || undefined : change.before ? rest[at]?.group : undefined;
      // Landing between two tabs of a group joins it; landing before its first tab does not.
      const joins = change.group !== undefined ? target : target && at > 0 && rest[at - 1]?.group === target ? target : undefined;
      next = [...rest.slice(0, at < 0 ? rest.length : at), ...moving.map(tab => ({ ...tab, group: tab.pinned ? undefined : joins })), ...rest.slice(at < 0 ? rest.length : at)]; break; }
  }
  next = arrange(next); return { tabs: next, groups: prune(next, list) };
}
