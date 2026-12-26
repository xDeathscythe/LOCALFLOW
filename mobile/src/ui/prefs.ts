import 'expo-sqlite/localStorage/install';
import { store } from './store';

/** What this phone remembers about its own screens. Pages and settings live in the core. */
type Prefs = import('@/system/display').DisplayOptions & { welcomed: boolean; expanded?: string[]; searches: string[]; lastTarget: string; views: Record<string, string> };
const initial: Prefs = { welcomed: false, searches: [], lastTarget: '', views: {} }, KEY = 'localflow.screens';
const read = (): Prefs => { try { return { ...initial, ...JSON.parse(globalThis.localStorage.getItem(KEY) ?? '{}') }; } catch { return initial; } };

const prefs = store(read());
export const usePrefs = prefs.useValue;
export function setPrefs(patch: Partial<Prefs>) { prefs.set({ ...prefs.get(), ...patch }); globalThis.localStorage.setItem(KEY, JSON.stringify(prefs.get())); }
export function toggleExpanded(id: string) { const { expanded = [] } = prefs.get(); setPrefs({ expanded: expanded.includes(id) ? expanded.filter(value => value !== id) : [...expanded, id] }); }
