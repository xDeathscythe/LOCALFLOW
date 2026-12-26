// The workspaces of this computer. One is open; switching saves first and then draws Notes anew.
import { useSyncExternalStore } from 'react';
import type { SidebarSection, Workspace, WorkspacePatch, WorkspacesState } from '../../../lib/features-workspace';

let current: WorkspacesState | null = null, stop: (() => void) | null = null, wanted = ''; const listeners = new Set<() => void>(), alone: WorkspacesState = { active: 'main', items: [], deleted: [] };
const publish = (value: WorkspacesState) => { current = value; for (const listener of [...listeners]) listener(); return value; };
export const loadWorkspaces = async () => publish(await window.localflow.notesCall('workspacesList').catch(() => alone));
function subscribe(listener: () => void) {
  listeners.add(listener); if (!current) void loadWorkspaces();
  stop ||= window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && event.workspace && event.workspace !== current?.active) void loadWorkspaces(); });
  return () => { listeners.delete(listener); if (!listeners.size) { stop?.(); stop = null; } };
}
/** Null until the list is known: tabs belong to a workspace. */
export const useWorkspaces = () => useSyncExternalStore(subscribe, () => current);
const saveOpenPage = () => new Promise<void>((resolve, reject) => { const event = new CustomEvent('localflow-save-before-quit', { cancelable: true, detail: { resolve, reject } }); if (window.dispatchEvent(event)) resolve(); });
/** `page` opens after the switch. */
export async function switchWorkspace(id: string, page = '') { await saveOpenPage(); wanted = page; try { return publish(await window.localflow.notesCall('workspaceSwitch', { id })); } catch (error) { wanted = ''; throw error; } }
export async function createWorkspace(value: { name: string; icon?: string; iconText?: string }) { await saveOpenPage(); return publish(await window.localflow.notesCall('workspaceCreate', value)); }
export async function changeWorkspaces(work: Promise<WorkspacesState>) { return publish(await work); }
export const takeWantedPage = () => { const page = wanted; wanted = ''; return page; };
/** Tabs and the chosen sidebar tab are remembered for each workspace; the first keeps the names of before. */
export const storageFor = (id: string): Storage => id === 'main' ? window.localStorage : new Proxy(window.localStorage, { get: (target, name) => name === 'getItem' ? (key: string) => target.getItem(`${key}:${id}`) : name === 'setItem' ? (key: string, value: string) => target.setItem(`${key}:${id}`, value) : Reflect.get(target, name) });

const tabKey = 'localflow.notes.sidebar-tab'; const tabListeners = new Set<() => void>();
const readTab = () => { try { return storageFor(current?.active || 'main').getItem(tabKey) || 'main'; } catch { return 'main'; } };
export const chooseSidebarTab = (id: string) => { try { storageFor(current?.active || 'main').setItem(tabKey, id); } catch { /* It is chosen until the next start. */ } for (const listener of [...tabListeners]) listener(); };
export const useSidebarTab = () => useSyncExternalStore(listener => { tabListeners.add(listener); return () => tabListeners.delete(listener); }, readTab);
export const sidebarTab = (workspace: Workspace, id = readTab()) => workspace.tabs.find(tab => tab.id === id) || workspace.tabs[0];
export const sectionsOf = (workspace: Workspace, tabId: string) => tabId === 'main' ? workspace.sections : workspace.tabs.find(tab => tab.id === tabId)?.sections || [];
export const withSections = (workspace: Workspace, tabId: string, sections: SidebarSection[]): WorkspacePatch => tabId === 'main' ? { sections } : { tabs: workspace.tabs.map(tab => tab.id === tabId ? { ...tab, sections } : tab) };
/** The same change in every section of every tab, for a page that was added or replaced. */
export function changeSections(workspace: Workspace, change: (section: SidebarSection) => SidebarSection): WorkspacePatch { return { sections: workspace.sections.map(change), ...(workspace.tabs.length > 1 ? { tabs: workspace.tabs.map(tab => tab.sections ? { ...tab, sections: tab.sections.map(change) } : tab) } : {}) }; }
export const allNav = ['view:search', 'view:home', 'view:inbox', 'view:calendar', 'view:library', 'view:templates', 'view:import', 'view:trash'];
/** The sidebar starts with pages alone; these places are in its menu until someone pins one. The list kept by 0.5.2 before that counts as untouched. */
const untouched = (nav?: string[]) => !nav || nav.length > 7 && [...allNav, 'view:settings'].every((ref, index) => nav[index] === ref);
export const navOf = (workspace: Workspace, tabId: string) => { const nav = workspace.tabs.find(tab => tab.id === tabId)?.nav; return tabId === 'main' && untouched(nav) ? [] : (nav || ['view:search']).filter(ref => ref !== 'view:settings'); };
export const withNav = (workspace: Workspace, tabId: string, nav: string[]): WorkspacePatch => ({ tabs: workspace.tabs.map(tab => tab.id === tabId ? { ...tab, nav } : tab) });
