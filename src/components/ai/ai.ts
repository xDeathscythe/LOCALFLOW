import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadPageSession } from '../../lib/notes';
import type { NoteNode } from '../../lib/workspace';
import type { AiPrompt, AiSettings, AiStatus } from '../../lib/features-ai';

export const isMac = navigator.platform.startsWith('Mac');
export const command = (key: string) => isMac ? `⌘${key}` : `Ctrl+${key}`;
export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error: /, '');
/** Opens a page in Notes from anywhere. */
export const openPage = (id: string, newTab = false) => window.dispatchEvent(new CustomEvent('localflow-open-page', { cancelable: true, detail: { id, newTab } }));

/** Saves what is typed in the open page, so that AI reads and changes the newest text. */
export const saveDraft = () => new Promise<void>((resolve, reject) => { if (window.dispatchEvent(new CustomEvent('localflow-save-before-quit', { cancelable: true, detail: { resolve, reject } }))) resolve(); });

export type PageEntry = { id: string; title: string; kind: NoteNode['kind']; path: string; depth: number; icon?: string };
export function useNotesTree(active = true) {
  const [items, setItems] = useState<NoteNode[]>([]);
  useEffect(() => {
    if (!active) return;
    let live = true, timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => void window.localflow.notesList().then(value => { if (live) setItems(value.items); }).catch(() => {});
    load(); const stop = window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && event.tree !== false) { clearTimeout(timer); timer = setTimeout(load, 300); } });
    return () => { live = false; clearTimeout(timer); stop(); };
  }, [active]);
  return useMemo(() => {
    const entries: PageEntry[] = [], byId = new Map<string, PageEntry>();
    const visit = (nodes: NoteNode[], path: string[]) => { for (const node of nodes) { if (node.presentation?.template) continue; const entry = { id: node.id, title: node.label || 'Untitled', kind: node.kind, path: path.join(' / '), depth: path.length, icon: node.presentation?.iconText }; entries.push(entry); byId.set(node.id, entry); visit(node.children || [], [...path, entry.title]); } };
    visit(items, []); return { entries, byId };
  }, [items]);
}

/** The page that is open in Notes. NotesPage stores it with its tabs; it may also announce it at once with 'localflow-active-page'. */
export function useActivePage(active: boolean) {
  const read = () => loadPageSession(window.localStorage).active;
  const [id, setId] = useState(read);
  useEffect(() => {
    if (!active) return;
    const update = () => setId(read()), announced = (event: Event) => setId((event as CustomEvent<{ id: string }>).detail.id);
    update(); const timer = setInterval(update, 700); window.addEventListener('localflow-active-page', announced);
    return () => { clearInterval(timer); window.removeEventListener('localflow-active-page', announced); };
  }, [active]);
  return id;
}
/** The last text selected on a page. It stays when the focus moves to the chat. */
export function usePageSelection(active: boolean, pageId: string) {
  const [text, setText] = useState('');
  useEffect(() => { setText(''); }, [pageId]);
  useEffect(() => {
    if (!active) return;
    const changed = () => { const selection = document.getSelection(), node = selection?.anchorNode, element = node instanceof Element ? node : node?.parentElement; if (!element?.closest('.noteProse')) return; setText(selection!.isCollapsed ? '' : selection!.toString().trim().slice(0, 60_000)); };
    document.addEventListener('selectionchange', changed); return () => document.removeEventListener('selectionchange', changed);
  }, [active]);
  return [text, () => setText('')] as const;
}
export function useAi(active = true) {
  const [status, setStatus] = useState<AiStatus | null>(null), [settings, setSettings] = useState<AiSettings | null>(null), [prompts, setPrompts] = useState<AiPrompt[]>([]), [error, setError] = useState('');
  const alive = useRef(true);
  const refresh = useCallback(async (force = false) => { try { const value = await window.localflow.notesCall('aiStatus', { refresh: force }); if (alive.current) { setStatus(value); setError(''); } } catch (failure) { if (alive.current) setError(errorText(failure)); } }, []);
  useEffect(() => {
    alive.current = true; if (!active) return;
    void window.localflow.notesCall('aiSettings').then(setSettings).catch(failure => setError(errorText(failure))); const load = () => void window.localflow.notesCall('aiPrompts').then(setPrompts).catch(() => {}); load(); void refresh();
    const modelChange = window.localflow.onNiwaEvent(event => {
      if (event.type === 'settings' || event.type === 'conversation') void refresh(true);
    });
    const stop = window.localflow.onNotesAi(event => { if (event.type === 'settings') { setSettings(event.settings); void refresh(); } if (event.type === 'prompts') load(); }), account = window.localflow.onCleanupAuthEvent(() => void refresh(true));
    return () => { alive.current = false; stop(); account(); modelChange(); };
  }, [active, refresh]);
  const save = async (patch: Partial<AiSettings>) => { try { setSettings(await window.localflow.notesCall('aiSettingsSave', patch)); setError(''); } catch (failure) { setError(errorText(failure)); } };
  return { status, settings, prompts, error, refresh, save };
}
export const when = (time?: number) => { if (!time) return ''; const date = new Date(time), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000); return days === 0 ? date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : days > 0 && days < 7 ? date.toLocaleDateString(undefined, { weekday: 'short' }) : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); };
