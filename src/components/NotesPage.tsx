import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { AppWindow, Archive, ArchiveRestore, Bell, CalendarDays, ChevronLeft, ChevronRight, Copy, Database, Download, FilePlus2, FolderPlus, History, House, Inbox, LayoutTemplate, Library, Link, Lock, Mic, MoreHorizontal, PanelLeft, Settings, Square, Star, SunMoon, Trash2, Undo2, Upload, ArrowRight, ArrowUp, Repeat2 } from 'lucide-react';
import Riffle from './ui/hairline-riffle';
import { RowProperties } from './notes/RowProperties';
import { PageDesign } from './notes/PageDesign';
import { PageMeta } from './notes/PageMeta';
import { MeetingNoteView } from './notes/MeetingNoteView';
import { PageTabs, refOf, type Tab, type TabAction } from './notes/PageTabs';
import { changeGroups, loadTabLayout, saveTabLayout, withGroups, type GroupChange, type SplitView, type TabGroup } from './notes/tab-groups';
import { HoverPreview } from './notes/HoverPreview';
import { useSettingMirrors } from './notes/workspace/MoreSettings';
import { SplitDrop } from './notes/SplitDrop';
const SplitPane = lazy(() => import('./notes/SplitPane').then(module => ({ default: module.SplitPane })));
import { WikiContents } from './notes/WikiContents';
import { PageTools, type PageTool } from './notes/PageTools';
import { PageMenu, type PageAction, type PageAppearance } from './notes/PageMenu';
import { expandInTree } from './notes/NotesTree';
import { isMac, keyLabel, modKey } from './notes/blocks/platform';
import { Breadcrumb } from './notes/workspace/Breadcrumb';
import { errorText, findNode, loadWorkspace, pageLink, parentOf, parseRef, saveWorkspace, shownNodes, showToast, trailOf, useWorkspace, viewRef, views, type ViewId } from './notes/workspace/data';
import { ExportDialog } from './notes/workspace/ExportDialog';
import { InfoDialog } from './notes/workspace/InfoDialog';
import { FilePreview } from './notes/workspace/FilePreview';
import { ImportDialog } from './notes/workspace/ImportDialog';
import { Palette, type PaletteCommand } from './notes/workspace/Palette';
import { Dialog, PagePicker, Toasts } from './notes/workspace/parts';
import { ReminderDialog } from './notes/workspace/ReminderDialog';
import { Starter, blankPage, startDatabase } from './notes/workspace/Starter';
import { Sidebar, toggleFavorite } from './notes/workspace/Sidebar';
import { SidePeek } from './notes/workspace/SidePeek';
import { DeveloperBar } from './notes/workspace/DeveloperBar';
import { DraftPlace } from './notes/workspace/DraftPlace';
import { SectionPane, type PaneState } from './notes/workspace/SectionPane';
import { UpdatesDialog } from './notes/workspace/UpdatesDialog';
import { SendDialog } from './notes/workspace/SendDialog';
import { NewWorkspace } from './notes/workspace/WorkspaceSwitcher';
import { addShortcut } from './notes/workspace/Sidebar';
import { changeSections, storageFor, switchWorkspace, takeWantedPage, useWorkspaces } from './notes/workspace/workspaces';
import { loadNotes, loadPageSession, loadTabs, savePageSession, saveTabs } from '../lib/notes';
import type { NoteNode, MarkdownNote } from '../lib/workspace';
import type { ExportJob, ImportJob } from '../lib/features-workspace';
import type { AppearanceTheme } from '../types';
import { showDay, showMoment } from '../lib/dates';
import '../styles/note-pages.css';
import '../styles/note-layout.css';
import './notes/workspace/workspace.css';
import './notes/workspace/polish.css';
import { afterSave } from '../lib/saved-page';
import { draftJournal, restoredDraft, type DraftEntry, type FieldRecovery } from '../lib/features-drafts';
const DatabasePage = lazy(() => import('./notes/DatabasePage').then(module => ({ default: module.DatabasePage })));
const NoteEditor = lazy(() => import('./NoteEditor').then(module => ({ default: module.NoteEditor })));
const HomeView = lazy(() => import('./notes/workspace/HomeView').then(module => ({ default: module.HomeView }))), InboxView = lazy(() => import('./notes/workspace/InboxView').then(module => ({ default: module.InboxView }))), CalendarView = lazy(() => import('./notes/workspace/CalendarView').then(module => ({ default: module.CalendarView })));
const LibraryView = lazy(() => import('./notes/workspace/LibraryView').then(module => ({ default: module.LibraryView }))), TrashView = lazy(() => import('./notes/workspace/TrashView').then(module => ({ default: module.TrashView }))), TemplatesView = lazy(() => import('./notes/workspace/TemplatesView').then(module => ({ default: module.TemplatesView }))), SettingsView = lazy(() => import('./notes/workspace/SettingsView').then(module => ({ default: module.SettingsView })));

type Props = { ask?: React.ReactNode; /** where the settings of Notes are shown: the Notes tab of Settings */ settingsPane?: HTMLElement | null; sidebar: HTMLElement | null; header: HTMLElement | null; visible: boolean; onOpen: () => void; openRequest?: { id: string; request: number } | null; onOpenRequestHandled?: () => void; capture: { id: number; text: string } | null; onCaptureHandled: () => void; onStatus: (message: string) => void; recording: boolean; recordDisabled: boolean; onToggleRecording: () => void; /** a window of its own for this page: it has no sidebar and leaves the tabs of the main window alone */ standalone?: string };
const firstNote = (items: NoteNode[]): string | undefined => items.reduce<string | undefined>((found, item) => found || (item.kind === 'note' ? item.id : item.kind === 'database' ? undefined : firstNote(item.children || [])), undefined);
// The editor of a new page may still be loading when the title is finished.
function focusBody(tries = 60) { const body = document.querySelector<HTMLElement>('.noteWorkspace:not([hidden]) .noteDocumentScroll .noteProse'); if (body) body.focus(); else if (tries && document.activeElement?.classList.contains('noteTitleInput')) setTimeout(() => focusBody(tries - 1), 50); }
let keys = 0; const newTab = (ref: string, pinned?: boolean): Tab => ({ key: `t${Date.now().toString(36)}${keys++}`, stack: [ref], at: 0, ...(pinned ? { pinned } : {}) });

/** Notes of the open workspace. Another workspace is another set of tabs and pages, so everything starts anew. */
export function NotesPage(props: Props) {
  const state = useWorkspaces(), { standalone } = props;
  // A window of its own saves and closes when its page belongs to a workspace that was left.
  useEffect(() => standalone ? window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && event.workspace) void getCurrentWindow().close(); }) : undefined, [standalone]);
  return state ? <NotesArea key={standalone ? 'window' : state.active} {...props} workspaceId={state.active}/> : null;
}
function NotesArea({ workspaceId, settingsPane, sidebar, header, ask, visible, onOpen, openRequest, onOpenRequestHandled, capture, onCaptureHandled, onStatus, recording, recordDisabled, onToggleRecording, standalone }: Props & { workspaceId: string }) {
  const [recovery, setRecovery] = useState<FieldRecovery>();
  useEffect(() => {
    if (!visible) return;
    void window.localflow.notesCall('databaseDraftRecover').then(result => {
      if (result.restored || result.review.length) setRecovery(result);
    }).catch(error => setError(errorText(error)));
  }, [visible]);
  const workspace = useWorkspace(), { settings } = workspace, spaces = useWorkspaces()!.items, [storage] = useState(() => storageFor(workspaceId)); useSettingMirrors(settings);
  const [historyTarget, setHistoryTarget] = useState<HTMLSpanElement | null>(null), [items, setItems] = useState<NoteNode[]>([]);
  const [tabs, showTabs] = useState<Tab[]>([]), [activeKey, showActive] = useState(''), closed = useRef<{ tab: Tab; at: number }[]>([]), tabsRef = useRef<Tab[]>([]), activeRef = useRef('');
  const [groups, showGroups] = useState<TabGroup[]>([]), groupsRef = useRef<TabGroup[]>([]), [split, setSplit] = useState<SplitView | null>(null);
  const regroup = (change: GroupChange) => { const next = changeGroups(tabsRef.current, groupsRef.current, change); groupsRef.current = next.groups; showGroups(next.groups); setTabs(next.tabs); };
  // The references change at once: several steps of one action follow each other before the next drawing.
  const setTabs = (next: Tab[] | ((tabs: Tab[]) => Tab[])) => { tabsRef.current = typeof next === 'function' ? next(tabsRef.current) : next; showTabs(tabsRef.current); }, setActiveKey = (key: string) => { activeRef.current = key; showActive(key); };
  const [appearances, setAppearances] = useState<Record<string, PageAppearance>>({});
  const [note, setNote] = useState<MarkdownNote | null>(null);
  const draft = useRef<MarkdownNote | null>(null), dirty = useRef(false), saving = useRef<Promise<void> | null>(null), itemsRef = useRef<NoteNode[]>([]);
  const editorDraft = useRef<(() => Pick<MarkdownNote, 'content' | 'document'>) | null>(null), saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [loadVersion, setLoadVersion] = useState(0), handledCapture = useRef<number | null>(null), handledOpen = useRef<number | null>(null), titleInput = useRef<HTMLTextAreaElement>(null), focusTitle = useRef('');
  const [saved, setSaved] = useState(true), [ready, setReady] = useState(false), [error, setError] = useState(''), [pending, setPending] = useState(false), [visited, setVisited] = useState(visible);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; ids: string[] } | null>(null), [blockTarget, setBlockTarget] = useState(''), [tool, setTool] = useState<{ kind: PageTool; note: MarkdownNote | null } | null>(null), [presenting, setPresenting] = useState(false);
  const [palette, setPalette] = useState<'open' | 'tab' | null>(null), [moving, setMoving] = useState<string[] | null>(null), [merging, setMerging] = useState(''), [renaming, setRenaming] = useState<{ id: string; label: string } | null>(null), [reminding, setReminding] = useState(''), [info, setInfo] = useState(''), [updates, setUpdates] = useState(''), [sending, setSending] = useState(''), [fresh, setFresh] = useState(''), [makingSpace, setMakingSpace] = useState(false), [pane, setPane] = useState<PaneState | null>(() => { try { return JSON.parse(storage.getItem('localflow.notes.pane') || 'null'); } catch { return null; } }), [files, setFiles] = useState<{ name: string; path: string; text: string }[]>([]), [peek, setPeek] = useState<{ ref: string; mode: 'side' | 'center' } | null>(null);
  const [importing, setImporting] = useState<{ parentId?: string } | null>(null), [importJob, setImportJob] = useState<ImportJob | null>(null), [exporting, setExporting] = useState<{ ids?: string[]; format?: 'site' } | null>(null), [exportJob, setExportJob] = useState<ExportJob | null>(null);
  const tab = tabs.find(item => item.key === activeKey), ref = refOf(tab), { view, id: selectedId, viewId } = parseRef(ref);
  const choose = (value: MarkdownNote | null) => { clearTimeout(saveTimer.current); editorDraft.current = null; draft.current = value; dirty.current = false; setNote(value); setSaved(true); setLoadVersion(current => current + 1); };
  const materialize = () => { if (editorDraft.current && draft.current) { draft.current = { ...draft.current, ...editorDraft.current(), html: undefined }; editorDraft.current = null; } };
  const change = (patch: Partial<MarkdownNote>) => { if (!draft.current) return; if ('content' in patch) { materialize(); setLoadVersion(current => current + 1); } draft.current = { ...draft.current, ...patch }; dirty.current = true; setNote(draft.current); setSaved(false); keepDraft(); };
  // The newest unsaved state goes to disk at once, so that a crash or a forced quit loses nothing (src/lib/features-drafts.ts).
  const journal = useRef(draftJournal()).current, keepDraft = () => { const id = draft.current?.id; if (id) journal.keep(() => draft.current?.id === id ? { ...draft.current, ...editorDraft.current?.() } as DraftEntry : null); };
  const listed = useRef(false);
  // Asked twice in a row, only the last answer counts; whoever waits for the first one gets the last one too.
  const listing = useRef<{ turn: number; latest: Promise<NoteNode[]> }>({ turn: 0, latest: Promise.resolve([]) }), list = (): Promise<NoteNode[]> => { const turn = ++listing.current.turn, work: Promise<NoteNode[]> = window.localflow.notesList().then(value => { if (turn !== listing.current.turn) return listing.current.latest; listed.current = true; itemsRef.current = value.items; setItems(value.items); return value.items; }); listing.current.latest = work; return work; };
  const flush = async (): Promise<void> => {
    if (saving.current) return saving.current;
    const task = (async () => {
      while (dirty.current && draft.current) {
        materialize();
        // An empty title is stored as "Untitled" and stays empty while it is being written.
        const before = draft.current, blank = !before.label.trim(), result = await window.localflow.notesSave(blank ? { ...before, label: 'Untitled' } : before);
        if (draft.current?.id !== before.id) return;
        const unchanged = draft.current === before && !editorDraft.current;
        draft.current = afterSave(draft.current, before, result, unchanged);
        dirty.current = !unchanged; setNote(draft.current); setSaved(unchanged); if (unchanged) journal.drop(before.id);
      }
    })();
    saving.current = task;
    try { await task; } catch (error) { materialize(); setNote(draft.current); throw error; } finally { saving.current = null; }
  };
  const flushRef = useRef(flush); flushRef.current = flush;
  const scheduleSave = () => { clearTimeout(saveTimer.current); saveTimer.current = setTimeout(() => { void flushRef.current().catch(error => setError(errorText(error))); }, 650); };
  const editorChanged = (read: () => Pick<MarkdownNote, 'content' | 'document'>) => { editorDraft.current = read; dirty.current = true; setSaved(false); scheduleSave(); keepDraft(); };
  const run = async (work: () => Promise<unknown>) => { setPending(true); try { setError(''); await work(); } catch (error) { setError(errorText(error)); } finally { setPending(false); } };
  /** Loads what a tab shows. The tabs themselves are changed by the callers. */
  const sequence = useRef(0), load = async (next: string) => {
    const turn = ++sequence.current, target = parseRef(next); if (target.view) { choose(null); setBlockTarget(''); return; }
    const node = findNode(itemsRef.current, target.id);
    let value: MarkdownNote | null = null;
    if (node?.kind === 'note') {
      try { value = await window.localflow.notesRead(target.id); }
      catch (failure) {
        if (turn !== sequence.current) return;
        if (errorText(failure) !== 'Note not found.') throw failure;
        const tree = await list();
        if (turn !== sequence.current) return;
        if (findNode(tree, target.id)) throw failure;
        await settle();
        return;
      }
    }
    const kept = value && draft.current?.id !== value.id ? await restoredDraft(value) : null; if (turn !== sequence.current) return;
    if (draft.current?.id !== value?.id || !value) choose(kept || value);
    if (kept) { dirty.current = true; setSaved(false); scheduleSave(); showToast({ text: 'Text that was not saved before LocalFlow stopped is back on this page.' }); } setBlockTarget(''); if (target.anchor) requestAnimationFrame(() => setBlockTarget(target.anchor));
    if (node) void window.localflow.notesCall('pageVisit', { id: target.id }).catch(() => {});
  };
  const activate = async (key: string) => { if (key === activeRef.current) return; await flush(); const next = tabsRef.current.find(item => item.key === key); if (!next) return; setActiveKey(key); await load(refOf(next)); };
  const open = async (next: string, inNewTab = false) => {
    await flush(); const target = parseRef(next); if (!target.view && !findNode(itemsRef.current, target.id)) await list(); if (!target.view && !findNode(itemsRef.current, target.id)) { const other = await window.localflow.notesCall('workspaceOf', { page: target.id }).catch(() => null); if (other && !standalone) { await switchWorkspace(other.id, next); return; } } if (!target.view && !findNode(itemsRef.current, target.id)) throw new Error('This page is no longer here. It may be in the Trash.');
    const current = tabsRef.current.find(item => item.key === activeRef.current), shown = refOf(current); onOpen();
    if (inNewTab || !current) { const made = newTab(next), at = current ? tabsRef.current.indexOf(current) + 1 : tabsRef.current.length; setTabs(list => [...list.slice(0, at), made, ...list.slice(at)]); setActiveKey(made.key); }
    else if (shown !== next) setTabs(list => list.map(item => item.key === current.key ? { ...item, stack: [...item.stack.slice(0, item.at + 1), next].slice(-60), at: Math.min(item.at + 1, 59) } : item));
    if (!target.view) { const parents = trailOf(itemsRef.current, target.id).slice(0, -1); if (parents.length && parents.every(item => item.kind !== 'database')) expandInTree(parents.map(item => item.id)); } await load(next);
  };
  const go = (by: number) => void run(async () => { const current = tabsRef.current.find(item => item.key === activeRef.current); if (!current) return; const at = current.at + by; if (at < 0 || at >= current.stack.length) return; await flush(); setTabs(list => list.map(item => item.key === current.key ? { ...item, at } : item)); await load(current.stack[at]); });
  // The arrows at the top of the window, the side buttons of the mouse and their keys go through the pages of the tab.
  const canBack = Boolean(tab && tab.at > 0), canForward = Boolean(tab && tab.at < tab.stack.length - 1), historyRef = useRef({ go, canBack, canForward, visible }); historyRef.current = { go, canBack, canForward, visible };
  useEffect(() => { window.dispatchEvent(new CustomEvent('localflow-notes-history-state', { detail: { back: canBack, forward: canForward } })); }, [canBack, canForward]);
  useEffect(() => { const move = (event: Event) => { const now = historyRef.current, by = (event as CustomEvent<number>).detail; if (!now.visible || !(by < 0 ? now.canBack : now.canForward)) return; event.preventDefault(); now.go(by); }; window.addEventListener('localflow-notes-history', move); return () => window.removeEventListener('localflow-notes-history', move); }, []);
  // Whatever happened in between, the page of the open tab is the page that is shown.
  useEffect(() => { if (!ready || pending || !selectedId || note?.id === selectedId || findNode(items, selectedId)?.kind !== 'note') return; const timer = setTimeout(() => { if (!dirty.current) void load(ref).catch(error => setError(errorText(error))); }, 60); return () => clearTimeout(timer); }, [ready, pending, ref, note?.id, items]);
  // The keys held during a click decide where a link opens, also for links inside the text.
  const held = useRef({ alt: false, shift: false, mod: false, at: 0 }); useEffect(() => { const remember = (event: MouseEvent) => { held.current = { alt: event.altKey, shift: event.shiftKey, mod: modKey(event), at: event.timeStamp }; }; window.addEventListener('click', remember, true); return () => window.removeEventListener('click', remember, true); }, []);
  const openWindow = (id: string) => { void flush().then(() => window.localflow.notesCall('pageWindow', { id })).catch(error => showToast({ text: errorText(error), error: true })); };
  const select = (next: string, inNewTab = false) => { const keysHeld = performance.now() - held.current.at < 400 ? held.current : null; if (keysHeld?.alt && !parseRef(next).view) { if (keysHeld.shift) openWindow(parseRef(next).id); else setPeek(current => ({ ref: next, mode: current?.mode || 'side' })); return; } if (!readyRef.current) { /* the start is still choosing a page: this click wins */ early.current = { id: next, newTab: inNewTab || Boolean(keysHeld?.mod) }; return; } void run(() => open(next, inNewTab || Boolean(keysHeld?.mod))); };
  const refresh = useRef(open); refresh.current = open;
  // A page asked for while Notes still starts opens as soon as it can.
  const readyRef = useRef(ready), early = useRef<{ id: string; newTab?: boolean; peek?: 'side' | 'center' } | null>(null); readyRef.current = ready;
  useEffect(() => { const wanted = early.current; if (!ready || !wanted) return; early.current = null; if (wanted.peek) setPeek({ ref: wanted.id, mode: wanted.peek }); else void run(() => refresh.current(wanted.id, wanted.newTab)); }, [ready]);

  /** A new page opens at once with its title selected; nothing is asked before. */
  const create = ({ kind = 'note', parentId, section, label }: { kind?: NoteNode['kind']; parentId?: string; section?: string; label?: string } = {}) => void run(async () => {
    await flush(); let parent = parentId; if (kind !== 'note' && parent && findNode(itemsRef.current, parent)?.kind === 'database') parent = parentOf(itemsRef.current, parent)?.id;
    const item = await window.localflow.notesCreate({ kind, label: label?.trim().slice(0, 300) || 'Untitled', parentId: parent }); await list(); focusTitle.current = label ? '' : item.id;
    if (section) await saveWorkspace(changeSections(workspace, entry => entry.id === section && entry.kind === 'group' ? { ...entry, ids: [...(entry.ids || []), item.id] } : entry));
    // Without a chosen place the new page asks for one while it is open.
    await open(item.id); if (kind === 'note' && !parentId && !section) setFresh(item.id); if (kind === 'folder' && !label) setRenaming({ id: item.id, label: '' });
  });
  // Enter must already have somewhere to move the caret when a new title is selected.
  const editorReady = () => {
    if (!note || focusTitle.current !== note.id) return;
    focusTitle.current = '';
    titleInput.current?.focus();
    titleInput.current?.select();
  };
  const move = (ids: string[], parentId?: string, beforeId?: string) => void run(async () => {
    await flush(); const { undo } = await window.localflow.notesCall('pagesMove', { ids, parentId, beforeId }); await list(); await reread();
    showToast({ text: `${ids.length > 1 ? `${ids.length} pages` : `“${findNode(itemsRef.current, ids[0])?.label || 'Page'}”`} moved${parentId ? ` to “${findNode(itemsRef.current, parentId)?.label}”` : ''}`, action: { label: 'Undo', run: async () => { await window.localflow.notesCall('pagesPlace', { places: undo }); await list(); } } });
  });
  const reread = async () => { const current = draft.current; if (current && !dirty.current) { const next = await window.localflow.notesRead(current.id).catch(() => null); if (draft.current === current && !dirty.current && next?.revision !== current.revision) choose(next); } };
  /** Tabs of pages that are gone close; the page before them comes back. */
  const settle = async () => {
    const tree = itemsRef.current, exists = (entry: string) => Boolean(parseRef(entry).view || findNode(tree, parseRef(entry).id)), next = tabsRef.current.flatMap(item => { const stack = item.stack.filter(exists), kept = item.stack.slice(0, item.at + 1).filter(exists).length; return stack.length ? [{ ...item, stack, at: Math.max(0, kept - 1) }] : []; });
    if (!next.length) next.push(newTab(viewRef('home'))); const active = next.find(item => item.key === activeRef.current) || next[Math.min(next.length - 1, Math.max(0, tabsRef.current.findIndex(item => item.key === activeRef.current)))]; const before = refOf(tabsRef.current.find(item => item.key === activeRef.current)); setTabs(next); setActiveKey(active.key); if (refOf(active) !== before) await load(refOf(active));
  };
  const removal = useRef(0);
  const remove = (ids: string[]) => void run(async () => {
    const operation = ++removal.current;
    await flush(); const label = findNode(itemsRef.current, ids[0])?.label, before = { tabs: tabsRef.current, key: activeRef.current }, favorites = workspace.favorites, result = await window.localflow.notesCall('pagesRemove', { ids }); await list(); await settle();
    showToast({ text: `${result.ids.length > 1 ? `${result.ids.length} pages` : `“${label}”`} moved to Trash`, action: { label: 'Undo', run: async () => { await window.localflow.notesCall('pagesRestore', { ids: result.ids }); await list(); await saveWorkspace({ favorites }); if (operation !== removal.current) return; setTabs(before.tabs); setActiveKey(before.key); const entry = refOf(before.tabs.find(item => item.key === before.key)); if (entry) await load(entry); } } });
  });
  const tabAction = (key: string, action: TabAction, keys?: string[]) => void run(async () => {
    const list = tabsRef.current, at = list.findIndex(item => item.key === key), target = list[at];
    if (action === 'reopen') { const entry = closed.current.pop(); if (!entry) return; await flush(); setTabs(current => [...current.slice(0, entry.at), entry.tab, ...current.slice(entry.at)]); setActiveKey(entry.tab.key); await load(refOf(entry.tab)); return; }
    if (!target) return; if (action === 'split') { if (parseRef(refOf(target)).view) return; setSplit(current => ({ ref: refOf(target), size: current?.size || .5 })); if (list.length > 1) action = 'close'; else return; }
    if (action === 'pin') { const next = { ...target, pinned: !target.pinned }, rest = list.filter(item => item !== target), edge = rest.filter(item => item.pinned).length; setTabs([...rest.slice(0, edge), next, ...rest.slice(edge)]); return; }
    if (action === 'window') { openWindow(parseRef(refOf(target)).id); return; } if (action === 'copy') { await window.localflow.copyText(pageLink(refOf(target))); showToast({ text: 'Link copied' }); return; }
    if (action === 'duplicate') { const copy = { ...newTab(''), stack: [...target.stack], at: target.at, ...(target.group ? { group: target.group } : {}) }; await flush(); setTabs([...list.slice(0, at + 1), copy, ...list.slice(at + 1)]); setActiveKey(copy.key); await load(refOf(copy)); return; }
    const gone = action === 'close' ? keys?.length ? list.filter(item => keys.includes(item.key)) : [target] : list.filter((item, index) => item !== target && !item.pinned && (action === 'others' || index > at)); if (!gone.length) return; await flush(); for (const item of gone) closed.current.push({ tab: item, at: list.indexOf(item) }); closed.current = closed.current.slice(-30);
    const next = list.filter(item => !gone.includes(item)); if (!next.length) next.push(newTab(viewRef('home'))); setTabs(next); if (!next.some(item => item.key === activeRef.current)) { const beside = next[Math.min(at, next.length - 1)]; setActiveKey(beside.key); await load(refOf(beside)); }
  });
  const openTab = () => { if (settings.newTab === 'page') { void run(async () => { await flush(); const item = await window.localflow.notesCreate({ label: 'Untitled' }); await list(); focusTitle.current = item.id; await open(item.id, true); setFresh(item.id); }); } else if (settings.newTab === 'home') select(viewRef('home'), true); else setPalette('tab'); };

  useEffect(() => {
    let mounted = true;
    void run(async () => {
      const value = await window.localflow.notesImport(loadNotes(window.localStorage)), prefs = await loadWorkspace(); if (!mounted) return; if (listed.current) value.items = itemsRef.current; else { itemsRef.current = value.items; setItems(value.items); } /* A page made during the start is in the newer list. */ const session = loadPageSession(storage); setAppearances(session.appearances);
      const exists = (entry: string) => Boolean(parseRef(entry).view ? views[parseRef(entry).view!] : findNode(value.items, parseRef(entry).id));
      let first: Tab[] = [], key = '', wanted = standalone ? '' : takeWantedPage();
      if (standalone) first = [newTab(standalone)]; else { const kept = loadTabs(storage); first = (kept?.tabs || session.tabs.map(id => ({ ...newTab(id), key: id }))).flatMap(item => { const stack = item.stack.filter(exists); return stack.length ? [{ ...item, stack, at: Math.min(item.at, stack.length - 1) }] : []; }); key = kept?.active || session.active;
        const { startPage } = prefs.settings, inSidebar = () => { const shown = prefs.sections.filter(section => !section.hidden), roots = shownNodes(value.items), grouped = new Set(shown.flatMap(section => section.kind === 'group' ? section.ids || [] : [])); for (const section of shown) { const id = section.kind === 'favorites' ? prefs.favorites[0] : section.kind === 'group' || section.kind === 'links' ? section.ids?.find(entry => exists(entry)) : section.kind === 'private' ? roots.find(item => !grouped.has(item.id))?.id : undefined; if (id) return id; } return ''; };
        // "view:…" or a page; a page that is gone falls back to the last tabs.
        const start = wanted || (startPage in views ? viewRef(startPage as ViewId) : startPage === 'sidebar' ? inSidebar() : startPage === 'last' || startPage === 'ai' ? '' : startPage);
        if (startPage === 'ai' && !wanted) setTimeout(() => { if (document.querySelector('.workspace[data-page=notes]')) window.dispatchEvent(new CustomEvent('localflow-ask', { detail: { view: 'chat' } })); }, 300);
        if (start && exists(start)) { const known = first.find(item => refOf(item) === start) || newTab(start); if (!first.includes(known)) first = [known, ...first]; key = known.key; } if (!first.length) { first = [newTab(firstNote(value.items) || viewRef('home'))]; } }
      if (!standalone) { const layout = loadTabLayout(storage); first = withGroups(first, layout.member); groupsRef.current = layout.groups.filter(group => first.some(item => item.group === group.id)); showGroups(groupsRef.current); if (layout.split && exists(layout.split.ref)) setSplit(layout.split); }
      const active = first.find(item => item.key === key) || first[0]; setTabs(first); setActiveKey(active.key); tabsRef.current = first; activeRef.current = active.key; await load(refOf(active)); setReady(true);
      void window.localflow.notesCall('importState').then(job => { if (mounted) setImportJob(job); }); void window.localflow.notesCall('exportState').then(job => { if (mounted) setExportJob(job); });
    });
    const off = window.localflow.onNiwaEvent(event => {
      if (event.type !== 'notes-changed') return;
      void (async () => {
        const tree = event.tree !== false ? await list() : null, before = draft.current; if (!before) return;
        if (tree && !findNode(tree, before.id)) { if (!dirty.current && !saving.current) await settle(); return; } if (dirty.current || saving.current) return;
        if (event.ids?.length && !event.ids.includes(before.id)) return;
        const next = await window.localflow.notesRead(before.id).catch(async failure => {
          if (errorText(failure) !== 'Note not found.') throw failure;
          const tree = await list();
          if (!findNode(tree, before.id) && draft.current === before && !dirty.current && !saving.current) await settle();
          return null;
        }); if (next && draft.current === before && !dirty.current && next.revision !== before.revision) choose(next);
      })().catch(error => setError(errorText(error)));
    });
    return () => { mounted = false; off(); };
  }, []);
  useEffect(() => { if (ready && !standalone) saveTabLayout(storage, tabs, groups, split); }, [tabs, groups, split, ready]);
  useEffect(() => { if (!ready || standalone) return; saveTabs(storage, { tabs, active: activeKey }); savePageSession(storage, { tabs: [...new Set(tabs.map(item => parseRef(refOf(item)).id).filter(Boolean))], active: selectedId, appearances }); }, [tabs, activeKey, appearances, ready]);
  useEffect(() => { if (ready && !standalone) window.dispatchEvent(new CustomEvent('localflow-active-page', { detail: { id: selectedId } })); }, [ready, selectedId]);
  useEffect(() => { if (!ready || !openRequest || handledOpen.current === openRequest.request) return; handledOpen.current = openRequest.request; if (['view:search', 'view:new', 'view:files'].includes(openRequest.id)) { onOpen(); if (openRequest.id === 'view:new') create(); else if (openRequest.id === 'view:files') void window.localflow.openedFiles().then(files => { if (files?.length) setFiles(files); }); else setPalette('open'); onOpenRequestHandled?.(); return; } void run(async () => { await list(); await open(openRequest.id, !tabsRef.current.some(item => refOf(item) === openRequest.id) && !parseRef(refOf(tabsRef.current.find(item => item.key === activeRef.current))).view); onOpenRequestHandled?.(); }); }, [ready, openRequest?.request]);
  useEffect(() => {
    const go = (event: Event) => { const { id, newTab, peek } = (event as CustomEvent<{ id: string; newTab?: boolean; peek?: 'side' | 'center' }>).detail; if (!id || id === 'view:settings') return; event.preventDefault(); (event as CustomEvent<{ handled?: boolean }>).detail.handled = true; if (!readyRef.current) { early.current = { id, newTab, peek }; return; } if (peek) { void list().then(() => setPeek({ ref: id, mode: peek })); } else void run(() => refresh.current(id, newTab)); };
    window.addEventListener('localflow-open-page', go); const importHere = (event: Event) => setImporting({ parentId: (event as CustomEvent<{ parentId?: string }>).detail?.parentId }); window.addEventListener('localflow-notes-import', importHere);
    const stops = [window.localflow.onNotesEvent(event => {
      if (event.type === 'import') { setImportJob(event.job); if (event.job.status === 'question') setImporting(current => current || {}); if (event.job.status === 'done') { void list(); if (!document.querySelector('[role=dialog][aria-label=Import]')) showToast({ text: 'The import is complete', action: { label: 'Show', run: () => setImporting({}) } }); } if (event.job.status === 'failed') setImporting(current => current || {}); }
      if (event.type === 'export') { setExportJob(event.job); if (event.job.status === 'done' && !['restore', 'reset'].includes(event.job.kind)) showToast({ text: event.job.kind === 'backup' ? 'The backup is saved' : 'The export is finished', action: { label: 'Show file', run: () => window.localflow.notesCall('exportReveal', { path: event.job.result!.path }) } }); if (event.job.status === 'failed') showToast({ text: event.job.error || 'The export failed', error: true }); }
      if (event.type === 'clip') showToast({ text: `Saved from the web: ${event.title}`, action: { label: 'Open', run: () => run(() => refresh.current(event.id)) } }); if (event.type === 'open') void run(() => refresh.current(event.id));
    }), window.localflow.onNotesInbox(({ items: fresh }) => { const item = fresh[0]; if (item) showToast({ text: item.title && item.text?.includes(item.title) ? item.text : [item.title, item.text].filter(Boolean).join(': '), action: item.pageId ? { label: 'Open', run: () => run(() => refresh.current(item.pageId!)) } : { label: 'Inbox', run: () => run(() => refresh.current(viewRef('inbox'))) } }); }),
      // Results of automations: notices go to the inbox, the rest happens here.
      ...(standalone ? [] : [window.localflow.onNotesEffects(({ effects, automation }) => { for (const effect of effects) { if (effect.type === 'notify') void window.localflow.notesCall('inboxAdd', { kind: 'automation', title: automation || 'Automation', text: effect.message }); else if (effect.type === 'open' && effect.pageId) void run(() => refresh.current(effect.pageId!, true)); else if (effect.type === 'mail') { const link = Object.assign(document.createElement('a'), { href: effect.url, rel: 'noreferrer' }); document.body.append(link); link.click(); link.remove(); } } })])];
    return () => { window.removeEventListener('localflow-open-page', go); window.removeEventListener('localflow-notes-import', importHere); stops.forEach(stop => stop()); };
  }, []);
  useEffect(() => { if (visible) setVisited(true); }, [visible]);
  useEffect(() => { if (!saved && !error) scheduleSave(); }, [note, saved, error]);
  // The page is written where it lives, also when another workspace was opened meanwhile.
  useEffect(() => () => { clearTimeout(saveTimer.current); if (dirty.current) void flushRef.current().catch(console.error); }, []);
  useEffect(() => { if (fresh && selectedId !== fresh) setFresh(''); }, [selectedId]);
  useEffect(() => { try { storage.setItem('localflow.notes.pane', JSON.stringify(pane?.pinned ? pane : null)); } catch { /* The pane is only a convenience. */ } }, [pane]);
  useEffect(() => { document.documentElement.dataset.contrast = settings.contrast === 'high' || (settings.contrast !== 'standard' && matchMedia('(prefers-contrast: more)').matches) ? 'high' : 'standard'; }, [settings.contrast]);
  useEffect(() => { void window.localflow.setZoom(settings.zoom || 1).catch(() => {}); }, [settings.zoom]);
  useEffect(() => { const saveBeforeQuit = (event: Event) => { event.preventDefault(); const { resolve, reject } = (event as CustomEvent).detail; void flushRef.current().then(resolve, reject); }; window.addEventListener('localflow-save-before-quit', saveBeforeQuit); return () => window.removeEventListener('localflow-save-before-quit', saveBeforeQuit); }, []);
  useEffect(() => { const guard = (event: BeforeUnloadEvent) => { if (dirty.current) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', guard); return () => window.removeEventListener('beforeunload', guard); }, []);

  const selected = findNode(items, selectedId), menuNode = menu ? findNode(items, menu.id) : undefined, trail = trailOf(items, selectedId), owner = trail.at(-2), archived = trail.find(item => item.presentation?.archived);
  const folderItems = shownNodes(selected ? selected.children || [] : items), parentId = selected && selected.kind !== 'database' ? selectedId : owner?.id;
  const automaticWide = useMemo(() => {
    const hasColumns = (node: import('@tiptap/core').JSONContent): boolean => node.type === 'columns' || Boolean(node.content?.some(hasColumns));
    return note?.document ? hasColumns(note.document) : Boolean(note?.html && new DOMParser().parseFromString(note.html, 'text/html').querySelector('[data-type="columns"],.column-list'));
  }, [note?.document, note?.html]);
  const appearance: PageAppearance = { wide: automaticWide, ...appearances[selectedId], ...note?.presentation };
  const toggleTheme = () => { const theme = (document.documentElement.dataset.theme || 'dark') as AppearanceTheme, next = ({ dark: 'light', light: 'dark', 'static-black': 'static-white', 'static-white': 'static-black' } as const)[theme]; void window.localflow.setAppearance(next).then(saved => { document.documentElement.dataset.theme = saved; }); };
  const toggleSidebar = () => window.dispatchEvent(new Event('localflow-toggle-sidebar'));
  const command = (id: string, action: PageAction, ids = [id]) => {
    const node = findNode(items, id);
    switch (action) {
      case 'import': return setImporting({ parentId: node?.kind === 'database' ? parentOf(items, id)?.id : id }); case 'export': return void run(async () => { await flush(); setExporting({ ids }); }); case 'tab': return select(id, true); case 'peek': return setPeek({ ref: id, mode: 'side' }); case 'window': return openWindow(id);
      case 'note': case 'folder': case 'database': return create({ kind: action, parentId: id }); case 'delete': return remove(ids); case 'move': return setMoving(ids); case 'merge': return setMerging(id); case 'reminder': return setReminding(id); case 'updates': return void run(async () => { await flush(); setUpdates(id); }); case 'sidebar': return addShortcut(workspace, id); case 'send': return void run(async () => { await flush(); setSending(id); }); case 'rename': return setRenaming({ id, label: node?.label || '' }); case 'favorite': return toggleFavorite(workspace.favorites, id);
    }
    void run(async () => {
      await flush();
      if (action === 'archive') { const value = !node?.presentation?.archived; await window.localflow.notesCall('pageArchive', { id, archived: value }); await list(); await reread(); showToast({ text: value ? 'Archived. Find it under All pages, Archived.' : 'Back from the archive', action: { label: 'Undo', run: async () => { await window.localflow.notesCall('pageArchive', { id, archived: !value }); await list(); await reread(); } } }); return; }
      if (action === 'link' || action === 'id') { await window.localflow.copyText(action === 'id' ? id : pageLink(id)); showToast({ text: action === 'id' ? 'ID copied' : 'Link copied' }); return; }
      if (action === 'duplicate') { const item = await window.localflow.notesDuplicate({ id }); await list(); await open(item.id); return; }
      if (action === 'info') { setInfo(id); return; }
      // Suggestion mode of the page, as in the block menu: typing is kept as a suggestion until someone accepts it.
      if (action === 'suggesting') { if (node?.presentation?.locked) { showToast({ text: 'This page is locked. Unlock it to suggest edits.' }); return; } if (id !== selectedId) await open(id); requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('localflow-suggest-page', { detail: { id }, cancelable: true }))); return; }
      const value = await window.localflow.notesRead(id);
      if (['history', 'ai', 'suggest', 'translate'].includes(action)) { setTool({ kind: action as PageTool, note: value }); return; }
      if (action === 'present' || action === 'customize') { if (id !== selectedId) await open(id); if (action === 'present') setPresenting(true); else requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[aria-label="Page design"]')?.click()); return; }
      if (action === 'copy') { await window.localflow.copyText(value.content); showToast({ text: 'Markdown copied' }); }
    });
  };
  useEffect(() => {
    if (!ready || !capture || handledCapture.current === capture.id) return; handledCapture.current = capture.id;
    void run(async () => {
      await flush();
      if (!draft.current || draft.current.presentation?.locked) { const item = await window.localflow.notesCreate({ label: `Voice note ${showMoment(new Date())}`, parentId }); await list(); await open(item.id, true); }
      const current = draft.current!;
      change({ content: [current.content, capture.text].filter(Boolean).join('\n\n'), document: current.document ? { ...current.document, content: [...(current.document.content || []), { type: 'paragraph', content: [{ type: 'text', text: capture.text }] }] } : undefined, html: undefined });
      await flush(); onStatus('Voice transcript saved to Markdown'); onCaptureHandled();
    });
  }, [capture, ready]);
  const updateAppearance = (id: string, patch: PageAppearance) => void run(async () => {
    if (id === selectedId && draft.current) { change({ presentation: { ...appearances[id], ...draft.current.presentation, ...patch } }); await flush(); } else { const value = await window.localflow.notesRead(id); await window.localflow.notesSave({ ...value, presentation: { ...appearances[id], ...value.presentation, ...patch } }); } await list();
  });
  const words = useMemo(() => { if (!note || menu?.id !== note.id) return undefined; let count = 0; for (const part of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(note.content)) if (part.isWordLike) count++; return count; }, [note?.content, menu?.id]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!visible || event.defaultPrevented && event.key !== 'Escape') return; if (event.key === 'Escape') { setPresenting(false); return; }
      // Workspaces: Ctrl+Shift+number on a Mac, Alt+Shift+number on Windows; brackets for the one before and after.
      if (event.shiftKey && !event.metaKey && (isMac ? event.ctrlKey && !event.altKey : event.altKey && !event.ctrlKey) && spaces.length > 1) { const number = /^Digit([1-9])$/.exec(event.code)?.[1], at = spaces.findIndex(item => item.active), next = number ? spaces[Number(number) - 1] : event.code === 'BracketLeft' ? spaces.at(at - 1) : event.code === 'BracketRight' ? spaces[(at + 1) % spaces.length] : undefined; if (next) { event.preventDefault(); if (!next.active) void run(() => switchWorkspace(next.id)); return; } }
      const mod = modKey(event), name = event.key.toLowerCase(), target = event.target as HTMLElement, typing = Boolean(target.closest?.('input,textarea,select,[contenteditable=true]')), dialog = document.querySelector('.notesDialogBackdrop,.wsPaletteShade'), take = (work: () => void) => { event.preventDefault(); event.stopPropagation(); work(); };
      if (event.key === 'Tab' && event.ctrlKey && tabs.length > 1 && !dialog) return take(() => void run(() => activate(tabs[(tabs.findIndex(item => item.key === activeKey) + (event.shiftKey ? -1 : 1) + tabs.length) % tabs.length].key)));
      if (!mod || dialog) return; const code = event.code, letter = (value: string) => name === value;
      if (event.altKey) { if (code === 'KeyP' && selected?.kind === 'note') take(() => command(selectedId, 'present')); return; }
      // Text selected in the editor turns Mod+K into a link; that belongs to the editor.
      if (!event.shiftKey && letter('k')) { const selection = getSelection(); if (target.closest?.('.noteProse') && selection && !selection.isCollapsed) return; return take(() => setPalette('open')); }
      if (event.shiftKey) { if (letter('p') && selectedId) take(() => command(selectedId, 'move')); else if (letter('n')) take(() => selectedId ? openWindow(selectedId) : undefined); else if (letter('t')) take(() => tabAction('', 'reopen')); else if (letter('u')) take(() => { if (owner) select(owner.id); }); else if (letter('l')) take(toggleTheme); return; }
      if (letter('p')) take(() => setPalette('open')); else if (letter('n')) take(() => create()); else if (letter('t')) take(openTab); else if (letter('s')) take(() => void run(flush)); else if (letter('w')) take(() => tabAction(activeKey, 'close')); else if (event.key === '[' || code === 'BracketLeft') take(() => go(-1)); else if (event.key === ']' || code === 'BracketRight') take(() => go(1)); else if (event.key === '\\' || code === 'Backslash') take(toggleSidebar);
      else if (letter('l') && selectedId && !target.closest?.('.wsPalette')) take(() => command(selectedId, 'link')); else if (letter('d') && selectedId && !typing) take(() => command(selectedId, 'duplicate')); else if (letter('r')) take(() => void flush().then(() => location.reload()).catch(error => setError(errorText(error)))); else if (/^[1-9]$/.test(event.key)) take(() => { const next = event.key === '9' ? tabs.at(-1) : tabs[Number(event.key) - 1]; if (next) void run(() => activate(next.key)); });
      else if (event.key === '=' || event.key === '+' || event.key === '-' || event.key === '0') take(() => void saveWorkspace({ settings: { zoom: event.key === '0' ? 1 : Math.max(.5, Math.min(2, Number(((settings.zoom || 1) + (event.key === '-' ? -.1 : .1)).toFixed(1)))) } }));
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  const showMenu = (id: string, x: number, y: number, ids = [id]) => setMenu({ id, x, y, ids }), icon = (Icon: typeof House) => <Icon size={17}/>, here = selected?.kind;
  const commands: PaletteCommand[] = [
    { id: 'new', label: 'New page', icon: icon(FilePlus2), keys: 'Mod+N', run: () => create() }, { id: 'new-inside', label: 'New page inside this page', icon: icon(FilePlus2), run: () => create({ parentId: selectedId }) }, { id: 'new-database', label: 'New database', words: 'table board', icon: icon(Database), run: () => create({ kind: 'database' }) }, { id: 'new-folder', label: 'New folder', icon: icon(FolderPlus), run: () => create({ kind: 'folder' }) },
    ...([['home', House, ''], ['inbox', Inbox, 'notifications reminders'], ['calendar', CalendarDays, 'agenda week month'], ['library', Library, 'library all pages'], ['templates', LayoutTemplate, ''], ['trash', Trash2, 'deleted restore']] as [ViewId, typeof House, string][]).map(([id, Icon, extra]) => ({ id: `go-${id}`, label: `Go to ${views[id]}`, words: extra, icon: icon(Icon), run: () => select(viewRef(id)) })),
    { id: 'import', label: 'Import…', words: 'notion markdown csv word evernote', icon: icon(Upload), run: () => setImporting({}) }, { id: 'export-all', label: 'Export everything…', words: 'zip html markdown website publish', icon: icon(Download), run: () => setExporting({}) }, { id: 'backup', label: 'Back up now', words: 'save copy', icon: icon(Archive), run: () => void run(() => window.localflow.notesCall('backupCreate')) },
    ...spaces.filter(item => !item.active).map(item => ({ id: `space-${item.id}`, label: `Switch to workspace “${item.name || 'Notes'}”`, words: 'workspace', icon: icon(Repeat2), run: () => void run(() => switchWorkspace(item.id)) })), { id: 'space-new', label: 'New workspace…', words: 'create another', icon: icon(Repeat2), run: () => setMakingSpace(true) },
    { id: 'theme', label: 'Switch between light and dark', words: 'theme appearance', icon: icon(SunMoon), keys: 'Mod+Shift+L', run: toggleTheme }, { id: 'sidebar', label: 'Show or hide the sidebar', icon: icon(PanelLeft), keys: 'Mod+\\', run: toggleSidebar }, { id: 'reopen', label: 'Open closed tab again', icon: icon(Undo2), keys: 'Mod+Shift+T', run: () => tabAction('', 'reopen') },
    ...(selected ? [{ id: 'favorite', label: workspace.favorites.includes(selectedId) ? 'Remove this page from Favorites' : 'Add this page to Favorites', icon: icon(Star), run: () => toggleFavorite(workspace.favorites, selectedId) }, { id: 'link', label: 'Copy link to this page', icon: icon(Link), keys: 'Mod+L', run: () => command(selectedId, 'link') }, { id: 'move', label: 'Move this page to…', icon: icon(ArrowRight), keys: 'Mod+Shift+P', run: () => command(selectedId, 'move') }, { id: 'duplicate', label: 'Duplicate this page', icon: icon(Copy), keys: 'Mod+D', run: () => command(selectedId, 'duplicate') }, { id: 'window', label: 'Open this page in a new window', icon: icon(AppWindow), keys: 'Mod+Shift+N', run: () => openWindow(selectedId) }, { id: 'remind', label: 'Remind me about this page…', words: 'reminder', icon: icon(Bell), run: () => setReminding(selectedId) }, { id: 'export', label: 'Export this page…', words: 'pdf html markdown website', icon: icon(Download), run: () => command(selectedId, 'export') }, { id: 'archive', label: selected.presentation?.archived ? 'Bring this page back from the archive' : 'Archive this page', icon: icon(Archive), run: () => command(selectedId, 'archive') }, { id: 'updates', label: 'Updates of this page', words: 'activity log changes', icon: icon(History), run: () => command(selectedId, 'updates') }, { id: 'shortcut', label: 'Add this page to the sidebar', words: 'shortcut pin', icon: icon(PanelLeft), run: () => command(selectedId, 'sidebar') }, { id: 'delete', label: 'Move this page to Trash', words: 'delete remove', icon: icon(Trash2), run: () => remove([selectedId]) }, ...(owner ? [{ id: 'up', label: `Up to “${owner.label}”`, icon: icon(ArrowUp), keys: 'Mod+Shift+U', run: () => select(owner.id) }] : [])] : []),
    ...(here === 'note' ? [{ id: 'history', label: 'Version history of this page', icon: icon(History), run: () => command(selectedId, 'history') }, { id: 'lock', label: note?.presentation?.locked ? 'Unlock this page' : 'Lock this page', icon: icon(Lock), run: () => updateAppearance(selectedId, { locked: !note?.presentation?.locked }) }] : []),
  ].filter(item => item.id !== 'new-inside' || (selected && here !== 'database'));
  const locked = Boolean(note?.presentation?.locked || archived), editable = !locked && !presenting;
  const page = view ? <Suspense fallback={<div className="noteFolderState">Loading…</div>}>{view === 'home' ? <HomeView items={items} open={select} create={() => create()}/> : view === 'inbox' ? <InboxView open={select}/> : view === 'calendar' ? <CalendarView items={items} open={select}/> : view === 'library' ? <LibraryView items={items} open={select} menu={showMenu} move={setMoving} remove={remove}/> : view === 'trash' ? <TrashView changed={list}/> : view === 'templates' ? <TemplatesView items={items} open={async id => { await list(); await open(id); }}/> : null}</Suspense>
    : selected?.kind === 'database' ? <Suspense fallback={<div className="noteFolderState">Loading database…</div>}><DatabasePage key={`${selected.id}${viewId}`} id={selected.id} label={selected.label} open={id => select(id)} {...(viewId ? { viewId } : {})}/></Suspense>
    : note && note.id === selectedId ? <div className="noteDocumentScroll">
      <PageDesign key={note.id} value={note.presentation} editable={editable} change={presentation => change({ presentation })}/>
      <header className="noteEditorHeader"><div><textarea ref={titleInput} className="noteTitleInput" rows={1} dir="auto" readOnly={!editable} value={note.label} placeholder="Untitled" aria-label="Note title" onChange={event => change({ label: event.target.value.replace(/[\r\n]+/g, ' ').slice(0, 300) })} onKeyDown={event => { if ((event.key === 'Enter' && !event.nativeEvent.isComposing) || (event.key === 'ArrowDown' && event.currentTarget.selectionEnd === event.currentTarget.value.length)) { event.preventDefault(); focusBody(); } }}/><span title={note.path}>{saved ? 'Saved' : 'Saving…'}</span></div><div className="noteEditorActions">{!standalone && <button className={recording ? 'recording' : ''} title={recording ? 'Stop transcription' : 'Transcribe to this page'} aria-label={recording ? 'Stop transcription' : 'Transcribe to this page'} disabled={recordDisabled || locked} onClick={onToggleRecording}>{recording ? <Square size={15}/> : <Mic size={16}/>}</button>}</div></header>
      {owner?.kind === 'database' && <RowProperties databaseId={owner.id} pageId={note.id} open={id => select(id)}/>}
      {editable && blankPage(note) && !(selected?.children || []).length && owner?.kind !== 'database' && saved && <Starter label={note.label} choose={async type => { await flush(); const made = await window.localflow.notesCreate({ kind: 'database', label: note.label || 'Untitled', parentId: owner?.id }); await list(); await open(made.id); const { database } = await window.localflow.notesDatabasePage({ id: made.id, metadataOnly: true }), look = note.presentation; if (type !== 'table' || look?.iconText || look?.icon) { await window.localflow.notesDatabasePatch({ id: made.id, revision: database.revision, ...startDatabase(type, database) }); if (look?.iconText || look?.icon) await window.localflow.notesCall('pagesLook', { ids: [made.id], presentation: { ...(look.icon ? { icon: look.icon } : {}), ...(look.iconText ? { iconText: look.iconText } : {}) } }); } await window.localflow.notesCall('pagesRemove', { ids: [note.id] }); await window.localflow.notesCall('trashDelete', { ids: [note.id] }); if (!owner) { if ([workspace.sections, ...workspace.tabs.map(tab => tab.sections || [])].flat().some(section => section.ids?.includes(note.id))) await saveWorkspace(changeSections(workspace, section => section.ids?.includes(note.id) ? { ...section, ids: section.ids.map(id => id === note.id ? made.id : id) } : section)); } await list(); await settle(); }} run={run} templates={() => select(viewRef('templates'))} startImport={() => setImporting({ parentId: note.id })}/>}
      <PageMeta noteId={note.id} value={note.presentation} revision={note.revision} editable={editable} change={presentation => change({ presentation })} onOpenNote={id => select(id)}/>
      {note.presentation?.wiki && <WikiContents noteId={note.id} children={shownNodes(selected?.children || [])} select={select}/>}
      <MeetingNoteView key={`meeting-${note.id}`} noteId={note.id} revision={note.revision} visible={visible} editable={editable} beforeChange={flush} editorRequest={null} blockTarget={blockTarget}>
        <Suspense fallback={<div className="noteFolderState">Loading editor…</div>}>{visited && <NoteEditor key={note.id} noteId={note.id} onReady={editorReady} presentPage={presenting ? () => setPresenting(false) : undefined} loadVersion={loadVersion} blockTarget={blockTarget} editable={editable} historyTarget={historyTarget} content={note.content} document={note.document} html={note.html} onOpenNote={id => select(id)} onChange={editorChanged}/>}</Suspense>
      </MeetingNoteView>
      {selected && shownNodes(selected.children || []).length ? <details className="noteChildPages"><summary>Pages inside · {shownNodes(selected.children || []).length}</summary><nav className="noteSubpages">{shownNodes(selected.children || []).map(child => <button key={child.id} onClick={event => select(child.id, event.ctrlKey || event.metaKey)} onContextMenu={event => { event.preventDefault(); showMenu(child.id, event.clientX, event.clientY); }}>{child.kind === 'database' ? <Database size={15}/> : <FilePlus2 size={15}/>}{child.label}</button>)}</nav></details> : null}
    </div> : selected?.kind === 'folder' ? <div className="notesFolderView">
      <header className="notesFolderHeading"><div><h2 dir="auto">{selected.label}</h2><p>{folderItems.length} items</p></div><button disabled={!ready} onClick={() => create({ parentId: selectedId })}><FilePlus2 size={16}/>New note</button></header>
      <Riffle key={selectedId} label={selected.label} items={folderItems} disabled={!ready} open={select} menu={showMenu}/>
      {!folderItems.length && <p className="notesFolderEmpty">Add a note to this folder to get started.</p>}
    </div> : ready && !pending ? <div className="wsView"><p className="wsEmpty">This page is no longer here. It may be in the Trash.</p><div className="wsInline"><button type="button" onClick={() => select(viewRef('home'))}>Home</button><button type="button" onClick={() => select(viewRef('trash'))}>Trash</button></div></div> : <div className="noteFolderState">Loading…</div>;
  return <>
    {header && visible && !presenting && createPortal(
      <PageTabs tabs={tabs} active={activeKey} items={items} select={key => void run(() => activate(key))} action={tabAction} create={openTab} canReopen={closed.current.length > 0} groups={groups} changeGroups={regroup} move={(key, before) => setTabs(current => { const moved = current.find(item => item.key === key); if (!moved || key === before) return current; const next = current.filter(item => item !== moved); next.splice(before ? next.findIndex(item => item.key === before) : next.length, 0, moved); return [...next.filter(item => item.pinned), ...next.filter(item => !item.pinned)]; })}/>, header
    )}
    {settingsPane && createPortal(<Suspense fallback={<p>Loading…</p>}><SettingsView items={items} job={exportJob} refresh={() => void run(async () => { await Promise.all([list(), loadWorkspace()]); await settle(); })} startImport={() => setImporting({})} startExport={() => setExporting({})}/></Suspense>, settingsPane)}
    {sidebar && visible && createPortal(<Sidebar items={items} selected={ref} disabled={!ready} open={select} menu={showMenu} create={create} move={move} remove={remove} rename={id => setRenaming({ id, label: findNode(items, id)?.label || '' })} palette={() => setPalette('open')} startImport={() => setImporting({})} showPane={setPane}/>, sidebar)}
    <section className="noteWorkspace" data-presenting={presenting} data-locked={locked} data-peek={peek?.mode} spellCheck={settings.spellcheck !== false} hidden={!visible} data-page-font={appearance.font || 'default'} data-page-small={Boolean(appearance.small)} data-page-wide={Boolean(appearance.wide)}>
      {presenting && <button className="noteExitPresentation" onClick={() => setPresenting(false)}>Exit presentation · Esc</button>}
      <div className="notePageTabBar">
        {standalone && <div className="wsHistoryButtons"><button type="button" aria-label="Previous page" title={`Back (${keyLabel('Mod+[')})`} disabled={!canBack} onClick={() => go(-1)}><ChevronLeft size={16}/></button><button type="button" aria-label="Next page" title={`Forward (${keyLabel('Mod+]')})`} disabled={!canForward} onClick={() => go(1)}><ChevronRight size={16}/></button></div>}
        {selected && <Breadcrumb items={items} id={selectedId} open={select}/>}
        {ask}
        {selected && <div className="notePageCommands"><span className="noteHistory" ref={setHistoryTarget}/><button aria-label={workspace.favorites.includes(selectedId) ? 'Remove from Favorites' : 'Add to Favorites'} title={workspace.favorites.includes(selectedId) ? 'Remove from Favorites' : 'Add to Favorites'} aria-pressed={workspace.favorites.includes(selectedId)} onClick={() => toggleFavorite(workspace.favorites, selectedId)}><Star size={16} fill={workspace.favorites.includes(selectedId) ? 'currentColor' : 'none'}/></button><button aria-label="Page actions" title="Page actions" onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); showMenu(selectedId, rect.right - 250, rect.bottom); }}><MoreHorizontal size={18}/></button></div>}
      </div>
      {recovery && <div className="wsArchived wsRecovery" role="status">
        <span>{recovery.restored > 0 && 'Unsaved database edits were restored after LocalFlow stopped. '}
          {recovery.review.length > 0 && 'These drafts could not be safely applied. Copy the text you want to keep.'}</span>
        {recovery.review.map(entry => <label key={entry.token}>{findNode(items, entry.id)?.label} · {entry.label}
          <textarea readOnly value={typeof entry.value === 'object' ? JSON.stringify(entry.value) : String(entry.value)}/>
        </label>)}
        <button onClick={() => void run(async () => {
          await Promise.all(recovery.review.map(({ token }) => window.localflow.notesCall('databaseDraftDrop', { token })));
          setRecovery(undefined);
        })}>{recovery.review.length ? 'Discard drafts' : 'Dismiss'}</button>
      </div>}
      {error && <div className="errorBox" role="alert">{error}<div>{note && dirty.current && <><button onClick={() => void run(async () => { choose(await window.localflow.notesRead(note.id)); })}>Reload saved note</button><button onClick={() => void run(async () => { materialize(); const current = draft.current!, item = await window.localflow.notesCreate({ label: `${current.label || 'Untitled'} (copy)`.slice(0, 300), content: current.content, document: current.document, html: current.html, parentId: owner?.kind === 'database' ? undefined : owner?.id }); await list(); choose(null); await open(item.id, true); })}>Save draft as copy</button></>}<button onClick={() => setError('')}>Dismiss</button></div></div>}
      {archived && <div className="wsArchived"><Archive size={14}/><span>{archived.id === selectedId ? 'Archived' : `“${archived.label}” is archived, with the pages inside it`} on {showDay(archived.presentation!.archived!)}. It is hidden from the sidebar and search.</span><button type="button" onClick={() => command(archived.id, 'archive')}><ArchiveRestore size={13}/>Bring back</button></div>}
      {fresh && fresh === selectedId && <DraftPlace id={fresh} items={items} move={(parentId, section) => void run(async () => { await flush(); await window.localflow.notesCall('pagesMove', { ids: [fresh], parentId }); await list(); await saveWorkspace(changeSections(workspace, entry => entry.kind !== 'group' ? entry : { ...entry, ids: [...(entry.ids || []).filter(id => id !== fresh), ...(entry.id === section ? [fresh] : [])] })); await reread(); if (parentId) expandInTree(trailOf(itemsRef.current, parentId).map(item => item.id)); })} close={() => setFresh('')}/>}
      <div className="wsMain">{pane && !standalone && <SectionPane key={`${pane.tab}${pane.section}`} state={pane} change={setPane} items={items} selected={ref} open={select} menu={showMenu} create={section => create({ section: section.kind === 'group' ? section.id : 'private' })}/>}{split ? <div className="noteSplit"><div className="noteSplitMain">{page}</div>{parseRef(split.ref).id === selectedId ? <section className="noteSplitPane" style={{ flex: `0 0 ${split.size * 100}%` }} aria-label="Split view"><p className="wsEmpty">This page is open on the left.</p><div className="wsInline"><button type="button" onClick={() => setSplit(null)}>Close split view</button></div></section> : <Suspense fallback={null}><SplitPane refId={split.ref} size={split.size} items={items} close={() => setSplit(null)} open={() => { const ref = split.ref; setSplit(null); select(ref, true); }} show={next => setSplit({ ...split, ref: next })} resize={size => setSplit({ ...split, size })} swap={() => { if (!ref || parseRef(ref).view) return; const other = split.ref; setSplit({ ...split, ref }); select(other); }}/></Suspense>}</div> : page}<SplitDrop split={tabsRef.current.length > 1 || Boolean(split)} drop={keys => { const first = tabsRef.current.find(item => item.key === keys[0]); if (first) tabAction(first.key, 'split'); }}/>{peek && peek.mode === 'side' && <SidePeek refId={peek.ref} mode="side" items={items} close={() => setPeek(null)} open={next => { setPeek(null); select(next); }} peek={next => setPeek({ ...peek, ref: next })} setMode={mode => setPeek({ ...peek, mode })}/>}</div>
      {peek && peek.mode === 'center' && <SidePeek refId={peek.ref} mode="center" items={items} close={() => setPeek(null)} open={next => { setPeek(null); select(next); }} peek={next => setPeek({ ...peek, ref: next })} setMode={mode => setPeek({ ...peek, mode })}/>}
      {settings.developer && selected && <DeveloperBar page={selectedId} kind={selected.kind} parent={owner} view={viewId} revision={note?.id === selectedId ? note.revision : undefined}/>}
    </section>
    {menu && menuNode && <PageMenu node={menu.id === note?.id ? note : menuNode} x={menu.x} y={menu.y} many={menu.ids.length} favorite={workspace.favorites.includes(menu.id)} developer={settings.developer} several={spaces.length > 1} close={() => setMenu(null)} action={action => command(menu.id, action, menu.ids)} words={menu.id === note?.id ? words : undefined} appearance={{ ...appearances[menu.id], ...menuNode.presentation, ...(menu.id === note?.id ? appearance : {}) }} changeAppearance={patch => updateAppearance(menu.id, patch)}/>}
    {tool && <PageTools key={`${tool.kind}-${tool.note?.id}`} tool={tool.kind} note={tool.note} close={() => setTool(null)} refreshed={async id => { await list(); if (id) await open(id); await reread(); }}/>}
    {palette && <Palette items={items} commands={commands} within={selectedId || undefined} close={() => setPalette(null)} create={label => create({ label })} open={(next, options) => { if (options?.peek) setPeek({ ref: next, mode: options.peek }); else void run(() => open(next, options?.newTab || palette === 'tab')); }}/>}
    {moving && <PagePicker items={items} label={moving.length > 1 ? `Move ${moving.length} pages to` : `Move “${findNode(items, moving[0])?.label || 'page'}” to`} root="Top level" blocked={moving} kinds={moving.some(id => findNode(items, id)?.kind !== 'note') ? ['note', 'folder'] : undefined} close={() => setMoving(null)} choose={id => { const ids = moving; setMoving(null); move(ids, id); }}/>}
    {merging && <PagePicker items={items} label={`Add which page to “${findNode(items, merging)?.label}”?`} placeholder="Its text goes to the end of this page" blocked={[merging, ...trailOf(items, merging).slice(0, -1).map(item => item.id)]} kinds={['note']} close={() => setMerging('')} choose={from => { const id = merging; setMerging(''); if (from) void run(async () => { await flush(); await window.localflow.notesCall('pagesMerge', { id, from }); await list(); await open(id); await reread(); showToast({ text: 'Merged. The other page is in the Trash.' }); }); }}/>}
    {renaming && <Dialog label="Rename" close={() => setRenaming(null)}><form onSubmit={event => { event.preventDefault(); const { id, label } = renaming; setRenaming(null); void run(async () => { await flush(); await window.localflow.notesRename({ id, label: label.trim() || 'Untitled' }); await list(); await reread(); }); }}><input autoFocus aria-label="Rename note or folder" placeholder="Untitled" maxLength={300} value={renaming.label} onFocus={event => event.target.select()} onChange={event => setRenaming({ ...renaming, label: event.target.value })}/><button>Save</button></form></Dialog>}
    {reminding && findNode(items, reminding) && <ReminderDialog page={findNode(items, reminding)!} close={() => setReminding('')}/>}
    {files.length > 0 && <FilePreview files={files} close={() => setFiles([])} keep={file => void run(async () => { const heading = /^\s*#\s+(.+)/.exec(file.text), item = await window.localflow.notesCreate({ label: (heading?.[1] || file.name).trim().slice(0, 300), content: heading ? file.text.slice(heading[0].length).trimStart() : file.text }); await list(); await open(item.id, true); })}/>}
    {info && <InfoDialog id={info} close={() => setInfo('')} open={id => select(id)}/>}
    {updates && <UpdatesDialog id={updates} label={findNode(items, updates)?.label || 'Page'} close={() => setUpdates('')} open={id => select(id)}/>}
    {sending && <SendDialog id={sending} label={findNode(items, sending)?.label || 'Page'} close={() => setSending('')} sent={async (result, moved) => { setSending(''); await list(); if (moved) await settle(); showToast({ text: `${moved ? 'Moved' : 'Copied'} to “${result.name}”`, action: { label: 'Open', run: () => switchWorkspace(result.workspace, result.id) } }); }}/>}
    {makingSpace && <NewWorkspace close={() => setMakingSpace(false)}/>}
    {importing && <ImportDialog items={items} parentId={importing.parentId} job={importJob} close={() => setImporting(null)} open={id => void run(async () => { await list(); await open(id); })}/>}
    {exporting && <ExportDialog node={exporting.ids?.length === 1 ? findNode(items, exporting.ids[0]) : undefined} ids={exporting.ids} format={exporting.format} job={exportJob} close={() => setExporting(null)}/>}
    {!standalone && <HoverPreview items={items} enabled={settings.hoverPreview !== false} delay={settings.previewDelay} open={(id, inNewTab) => select(id, inNewTab)}/>}
    <Toasts/>
  </>;
}
