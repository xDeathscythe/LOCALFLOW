// Loads the rows of the active view and writes changes. Edits show at once, are written in order, and can be undone.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Condition, DatabaseChange, DatabasePageRequest, DatabasePageResult, DatabasePatch, DatabaseRow, DatabaseView, GroupSummary, NotesDatabase, Property, PropertyOption, Sort } from '../../../lib/database';
import { call, conflict, openPage, errorText, runEffects, store, toast, type OpenMode } from './api';
import { onFlush } from '../../../lib/pending-edits';
import { completeFilter, filterValues, groupingOf, ungrouped, nextColor, orderedProperties, rowTitle, same, titleOf, visibleProperties, type Person } from './model';

export type RowGroup = Omit<GroupSummary, 'subgroups'> & { rows: DatabaseRow[]; subgroups?: RowGroup[] };
type Draft = { filter?: Condition | null; sorts?: Sort[] };
type Patch = Omit<DatabasePatch, 'id' | 'revision'>;
type Undo = { label: string; undo: () => Promise<unknown>; redo: () => Promise<unknown> };
/** Rows below an opened row, by the id of that row. */
type Loaded = DatabasePageResult & { nested: Record<string, DatabaseRow[]> };
export type CellChange = { rowId: string; values: Record<string, unknown> };
const DRAFTS = 'localflow.database.drafts.v1', LAST = 'localflow.database.views.v1';
const readStore = <T,>(key: string): Record<string, T> => { try { const value = JSON.parse(localStorage.getItem(key) || '{}'); return value && typeof value === 'object' ? value : {}; } catch { return {}; } };
const writeStore = (key: string, id: string, value: unknown) => { try { const all = readStore<unknown>(key); if (value === undefined) delete all[id]; else all[id] = value; localStorage.setItem(key, JSON.stringify(all)); } catch { /* Only a convenience of this computer. */ } };

let localUser: Person = { id: 'me', name: 'Me' }, localPeople: Person[] = [];
async function loadPeople() {
  try {
    const workspace = await call<{ user?: Person; settings?: { user?: Person }; people?: (Person | string)[] }>('workspaceRead'), user = workspace.settings?.user || workspace.user;
    if (user?.name) localUser = { id: 'me', name: user.name, color: user.color }; if (Array.isArray(workspace.people)) localPeople = workspace.people.map(person => typeof person === 'string' ? { name: person } : person);
  } catch { /* The name comes from the workspace settings; without them this is "Me". */ }
}

/** One page of the settings panel. */
export type SettingsPane = { pane: 'view' | 'layout' | 'visibility' | 'filter' | 'sort' | 'group' | 'subitems' | 'colors' | 'automations' | 'templates' | 'source' | 'properties' | 'property' | 'database' | 'sprints' | 'deleted' | 'history' | 'archived' | 'archive' | 'form' | 'chart' | 'rowlayout'; id?: string };
export type DatabaseProps = { id: string; open: (id: string) => void; embedded?: boolean; pageId?: string; viewIds?: string[]; /** a dashboard widget or a page tab shows exactly this view */ fixedView?: string; /** filter of the dashboard around it */ extraFilter?: Condition; viewId?: string };
/** Calls `work` at once, or after the undo that is under way. */
function useAfterUndo<A extends unknown[], R>({ busy, turn }: { busy: () => boolean; turn: { current: Promise<void> } }, work: (...args: A) => R): (...args: A) => R {
  return useCallback((...args: A) => busy() ? turn.current.then(() => work(...args)) as R : work(...args), [work]);
}
export function useDatabase({ id, open: openProp, embedded = false, pageId, viewIds, fixedView, extraFilter, viewId: startView }: DatabaseProps) {
  const [viewId, chooseView] = useState(() => fixedView || startView || readStore<string>(LAST)[id] || ''), [search, setSearch] = useState(''), [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [data, setData] = useState<Loaded | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [draft, setDraftState] = useState<Draft>({}), [wanted, setWanted] = useState(0), [groupWanted, setGroupWanted] = useState<Record<string, number>>({}), [fresh, setFresh] = useState<string | null>(null), [ready, setReady] = useState(0), [expanded, setExpanded] = useState<string[]>([]), [checked, setChecked] = useState<string[]>([]), [peek, setPeek] = useState<{ rowId: string; pageId: string; mode: 'side' | 'center' } | null>(null), [settings, setSettings] = useState<SettingsPane | null>(null), [asking, setAsking] = useState<{ message: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; run: () => void } | null>(null), [folded, setFolded] = useState<string[] | null>(null);
  const order = useRef<DatabaseRow[]>([]), setOrder = useCallback((rows: DatabaseRow[]) => { order.current = rows; }, []);
  const live = useRef({ data, viewId, search, draft, wanted, groupWanted, range, pageId, extraFilter, expanded, folded }); live.current = { data, viewId, search, draft, wanted, groupWanted, range, pageId, extraFilter, expanded, folded };
  const revisions = useRef(new Map<string, string>()), /** properties and views as they are stored, without changes on their way */ stored = useRef(new Map<string, { revision: string; database: Pick<NotesDatabase, 'properties' | 'views'> }>()), sequence = useRef(0), writing = useRef(0), chain = useRef<Promise<unknown>>(Promise.resolve()), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), mounted = useRef(true);
  // Always the opener of the last render: an older one does not know pages made meanwhile.
  const opener = useRef(openProp); opener.current = openProp; const open = useCallback((page: string) => opener.current(page), []);
  /** Opens a page that was made a moment ago, as soon as the page tree has it. */
  const openNew = useCallback((page: string) => { let done = false; const go = () => { if (!done) { done = true; off(); setTimeout(() => opener.current(page), 60); } }, off = window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && event.tree !== false) setTimeout(go, 250); }); setTimeout(go, 700); }, []);
  const past = useRef<Undo[]>([]), future = useRef<Undo[]>([]), quiet = useRef(false);

  /** What the view asks the store for, without paging. */
  const request = (now: typeof live.current): DatabasePageRequest => {
    const preview: Partial<DatabaseView> = { ...(now.draft.filter !== undefined ? { filter: completeFilter(now.draft.filter || undefined) || { operator: 'and', filters: [] } } : {}), ...(now.draft.sorts ? { sorts: now.draft.sorts } : {}) };
    if (now.folded) { const stored = (now.data?.container || now.data?.database)?.views.find(view => view.id === (now.viewId || now.data?.viewId)), group = stored && groupingOf(stored); if (group) preview.group = { ...group, collapsed: now.folded }; }
    if (now.extraFilter) { const base = preview.filter || (now.data?.container || now.data?.database)?.views.find(view => view.id === (now.viewId || now.data?.viewId))?.filter; preview.filter = { operator: 'and', filters: [...(base && base.filters?.length !== 0 ? [base] : []), now.extraFilter] }; }
    return { id, ...(now.viewId ? { viewId: now.viewId } : {}), ...(now.search ? { search: now.search } : {}), ...(now.pageId ? { pageId: now.pageId } : {}), ...(Object.keys(preview).length ? { view: preview } : {}), ...(now.range || {}) };
  };
  /** The request of the rows shown now; "load more" only appends to them while it is the same. */
  const shownRequest = useRef('');
  const load = useCallback(async () => {
    const current = ++sequence.current, now = live.current; clearTimeout(timer.current); setLoading(true);
    try {
      const base = request(now);
      const result = await window.localflow.notesDatabasePage({ ...base, ...(now.wanted ? { limit: Math.min(1000, now.wanted) } : {}) });
      if (current !== sequence.current || !mounted.current) return;
      if (!result.groups?.length) while (result.rows.length < Math.min(now.wanted, result.total)) {
        const next = await window.localflow.notesDatabasePage({ ...base, offset: result.rows.length, limit: Math.min(1000, now.wanted - result.rows.length) });
        if (current !== sequence.current || !mounted.current) return; if (!next.rows.length) break;
        merge(result, next);
      }
      for (const [key, limit] of Object.entries(now.groupWanted)) if (result.groups?.some(group => group.key === key)) {
        const next = await window.localflow.notesDatabasePage({ ...base, group: key, limit: Math.min(1000, limit) }); if (current !== sequence.current || !mounted.current) return; merge(result, next);
      }
      const nested: Record<string, DatabaseRow[]> = {};
      await Promise.all(now.expanded.map(async parentRow => { const next = await window.localflow.notesDatabasePage({ ...base, view: { ...base.view, ...ungrouped }, parentRow, limit: 1000 }); nested[parentRow] = next.rows; merge(result, { ...next, rows: [], rowGroups: undefined, groups: undefined }); })); // sub-items never change the groups of the view
      if (current !== sequence.current || !mounted.current) return;
      // A write is on its way: what we just read is already old.
      if (writing.current) { schedule(); return; }
      stored.current.clear(); stored.current.set(result.database.id, { revision: result.database.revision, database: result.database }); if (result.container) revisions.current.set(result.container.id, result.container.revision); revisions.current.set(result.database.id, result.database.revision);
      shownRequest.current = JSON.stringify(base); setData({ ...result, nested }); setError(''); setReady(count => count + 1);
    } catch (failure) { if (current === sequence.current && mounted.current) setError(errorText(failure)); }
    finally { if (current === sequence.current && mounted.current) setLoading(false); }
  }, [id]);
  const schedule = useCallback((delay = 60) => { clearTimeout(timer.current); timer.current = setTimeout(() => { if (mounted.current) void load(); }, delay); }, [load]);
  // Before the window closes, the writes on their way are finished (src/lib/pending-edits.ts).
  useEffect(() => onFlush(() => Promise.resolve().then(() => turn.current).then(() => chain.current)), []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; clearTimeout(timer.current); }; }, []);
  const extra = JSON.stringify(extraFilter);
  // Rows appended by "load more" need no new load; anything else that changed does.
  const appended = useRef({ wanted: -1, key: '' }), loadKey = JSON.stringify([id, viewId, search, draft, groupWanted, range?.from, range?.to, pageId, extra, expanded, folded]);
  useEffect(() => { if (appended.current.wanted === wanted && appended.current.key === loadKey) { appended.current.wanted = -1; return; } schedule(search ? 150 : 0); }, [id, viewId, search, draft, wanted, groupWanted, range?.from, range?.to, pageId, extra, expanded, folded]);
  useEffect(() => window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && (!event.ids?.length || event.ids.some(value => (live.current.data?.dependencies || [id]).includes(value) || value === id)) && !writing.current) schedule(150); }), [id, schedule]);
  useEffect(() => { if (localUser.name === 'Me') void loadPeople(); }, [id]);

  const container = data ? data.container || data.database : null, database = data?.database || null;
  const views = useMemo(() => container?.views.filter(view => fixedView ? view.id === fixedView : viewIds?.length ? viewIds.includes(view.id) : !view.hidden) || [], [container?.views, viewIds?.join(), fixedView]);
  const saved = views.find(view => view.id === viewId) || views.find(view => view.id === data?.viewId) || views[0] || null;
  // An unchanged draft stays the same object, so that opening a view loads it once.
  useEffect(() => { if (saved) { const next = fixedView ? {} : readStore<Draft>(DRAFTS)[saved.id] || {}; setDraftState(current => same(current, next) ? current : next); } }, [saved?.id]);
  const view = useMemo<DatabaseView | null>(() => saved && { ...saved, ...(draft.filter !== undefined ? { filter: draft.filter || undefined } : {}), ...(draft.sorts ? { sorts: draft.sorts } : {}), ...(folded && groupingOf(saved) ? { group: { ...groupingOf(saved)!, collapsed: folded } } : {}) }, [saved, draft, folded]);
  const dirty = Boolean(saved && ((draft.filter !== undefined && !same(draft.filter || undefined, saved.filter)) || (draft.sorts && !same(draft.sorts, saved.sorts || []))));

  const viewStillSelected = () => live.current.viewId === viewId;
  function selectView(next: string) { if (next === live.current.viewId) return; if (!fixedView) writeStore(LAST, id, next); ++sequence.current; setLoading(true); chooseView(next); setWanted(0); setGroupWanted({}); setRange(null); setChecked([]); setExpanded([]); setFolded(null); setPeek(null); }
  const setDraft = useCallback((next: Draft) => { setDraftState(current => { const value = { ...current, ...next }; if (saved) writeStore(DRAFTS, saved.id, Object.keys(value).length ? value : undefined); return value; }); }, [saved?.id]);
  const resetDraft = useCallback(() => { setDraftState({}); if (saved) writeStore(DRAFTS, saved.id, undefined); }, [saved?.id]);

  /** Runs one write after the other. A write that met a newer revision is repeated on it. */
  const lastWrite = useRef<Promise<unknown>>(Promise.resolve());
  const write = useCallback(<T extends { revision?: string }>(databaseId: string, work: (revision: string) => Promise<T>): Promise<T> => {
    writing.current++; setSaving(true);
    const next = chain.current.then(async () => {
      for (let attempt = 0; ; attempt++) {
        let revision = revisions.current.get(databaseId);
        if (!revision || attempt) { revision = (await window.localflow.notesDatabasePage({ id: databaseId, metadataOnly: true })).database.revision; revisions.current.set(databaseId, revision); }
        try { const result = await work(revision); if (result?.revision) revisions.current.set(databaseId, result.revision); else revisions.current.delete(databaseId); return result; }
        catch (failure) { if (!conflict(failure) || attempt > 2) throw failure; }
      }
    });
    lastWrite.current = next;
    chain.current = next.catch(() => {});
    return next.then(value => { setError(''); return value; }, failure => { setError(errorText(failure)); throw failure; }).finally(() => { if (!--writing.current && mounted.current) { setSaving(false); schedule((live.current.data?.rows.length || 0) < 300 ? 0 : 900); } });
  }, [schedule]);
  /** Changes made inside `work` are undone and redone as one step, such as the edits and new rows of a paste. */
  const collecting = useRef<Undo[] | null>(null);
  const batch = useCallback(async (label: string, work: () => Promise<unknown>) => {
    if (collecting.current) return work(); const entries: Undo[] = collecting.current = [];
    try { await work(); } finally { collecting.current = null; }
    if (entries.length) record({ label, undo: async () => { for (const entry of [...entries].reverse()) await entry.undo(); }, redo: async () => { for (const entry of entries) await entry.redo(); } });
  }, []);
  const record = useCallback((entry: Undo) => { if (collecting.current) { collecting.current.push(entry); return; } past.current.push(entry); if (past.current.length > 200) past.current.shift(); future.current = []; }, []);
  // One step after the other, and never before the changes on their way are stored: undo pressed right after an edit takes
  // back that edit, and redo pressed right after undo finds it.
  const turn = useRef<Promise<void>>(Promise.resolve());
  const steps = useRef(0), step = useCallback((kind: 'undo' | 'redo') => { steps.current++; return turn.current = turn.current.then(async () => {
    for (let at; at !== chain.current || collecting.current;) { at = chain.current; await at; await new Promise(resolve => setTimeout(resolve)); }
    const entry = (kind === 'undo' ? past : future).current.pop(); if (!entry) return; quiet.current = true; const at = past.current.length, later = future.current;
    // An edit made meanwhile has its own step: it stays the newest one, and what was undone before it cannot be redone over it.
    try { await entry[kind](); if (kind === 'redo') past.current.splice(at, 0, entry); else if (future.current === later) later.push(entry); toast(`${kind === 'undo' ? 'Undone' : 'Redone'}: ${entry.label}`); } catch (failure) { toast(errorText(failure), true); } finally { quiet.current = false; }
  }).finally(() => { steps.current--; }); }, []);
  const whenSaved = useCallback(() => turn.current.then(() => lastWrite.current), []);
  const undo = useCallback(() => step('undo'), [step]), redo = useCallback(() => step('redo'), [step]);

  const showRows = (change: (row: DatabaseRow) => DatabaseRow) => setData(current => current && { ...current, rows: current.rows.map(change), nested: Object.fromEntries(Object.entries(current.nested).map(([key, rows]) => [key, rows.map(change)])), database: { ...current.database, rows: current.database.rows.map(change) } });
  /** again: undo or redo, which starts no automation; journal hears what the change and its automations did. */
  const patchRows = useCallback((databaseId: string, rows: CellChange[], { again = false, journal }: { again?: boolean; journal?: (change: DatabaseChange) => void } = {}) => {
    const byId = new Map(rows.map(row => [row.rowId, row.values])); showRows(row => byId.has(row.id) ? { ...row, values: { ...row.values, ...byId.get(row.id) } } : row);
    return write(databaseId, async revision => { const result = await window.localflow.notesDatabasePatch({ id: databaseId, revision, rows: rows.map(row => ({ id: row.rowId, values: row.values })), ...(again ? { automations: false as const } : {}), ...(journal ? { journal: true } : {}) }); if (result.undo) journal?.(result.undo); return result; });
  }, [write]);
  /** Takes a step back or does it again, with what automations did after it, without starting them anew. */
  const replay = useCallback(async (change: DatabaseChange, side: 'before' | 'after') => {
    const remove = (list: DatabaseChange['added']) => Promise.all(list.map(({ id, rowIds }) => write(id, revision => store('databaseRowsRemove', { id, revision, rowIds })))), restore = (list: DatabaseChange['added']) => Promise.all(list.map(({ id, rowIds }) => write(id, () => store('databaseRowsRestore', { id, rowIds }))));
    if (side === 'before') { await remove(change.added); await restore(change.removed); } else { await restore(change.added); await remove(change.removed); }
    await Promise.all([...new Set(change.edits.map(edit => edit.id))].map(id => patchRows(id, change.edits.filter(edit => edit.id === id).map(edit => ({ rowId: edit.rowId, values: edit[side] })), { again: true })));
  }, [write, patchRows]);
  /** Cell values of one or many rows as one step. */
  const edit = useCallback((changes: CellChange[], label = 'Edit') => {
    const current = live.current.data; if (!current || !changes.length) return Promise.resolve();
    const source = current.database.id, before = changes.map(change => { const row = current.database.rows.find(row => row.id === change.rowId) || current.rows.find(row => row.id === change.rowId); return { rowId: change.rowId, values: Object.fromEntries(Object.keys(change.values).map(key => [key, row?.values[key] ?? null])) }; });
    // With what automations did after the change, undo takes that back too, and neither undo nor redo starts them again.
    const held: { change?: DatabaseChange } = {};
    record({ label, undo: () => held.change ? replay(held.change, 'before') : patchRows(source, before, { again: true }), redo: () => held.change ? replay(held.change, 'after') : patchRows(source, changes, { again: true }) });
    const refresh = async () => {
      if (current.rows.length < 300 || changes.length > 20) return; const fresh = await Promise.all(changes.map(change => window.localflow.notesDatabaseRow({ id: source, rowId: change.rowId }))), byId = new Map(fresh.flatMap(result => result.rows).map(row => [row.id, row]));
      if (mounted.current && !writing.current) setData(now => now && now.database.id === source ? { ...now, rows: now.rows.map(row => byId.has(row.id) ? { ...row, ...byId.get(row.id) } : row) } : now);
    };
    return patchRows(source, changes, { journal: change => { held.change = change; } }).then(refresh).catch(() => {});
  }, [patchRows, record, replay]);

  const showStructure = (databaseId: string, patch: Patch) => setData(current => {
    if (!current) return current; const next = { ...current }, fields = { ...(patch.properties ? { properties: patch.properties } : {}), ...(patch.views ? { views: patch.views } : {}), ...patch.metadata };
    if (current.database.id === databaseId) next.database = { ...current.database, ...fields }; if (current.container?.id === databaseId) next.container = { ...current.container, ...fields }; return next;
  });
  const patchStructure = useCallback((databaseId: string, build: (database: Pick<NotesDatabase, 'properties' | 'views'>) => Patch) => {
    const current = live.current.data; if (!current) return Promise.resolve();
    showStructure(databaseId, build(databaseId === current.database.id ? current.database : { properties: [], views: current.container!.views }));
    return write(databaseId, async revision => {
      // The change is made on what is stored now, also when another write changed views or properties meanwhile.
      const known = stored.current.get(databaseId), base = known?.revision === revision ? known.database : (await window.localflow.notesDatabasePage({ id: databaseId, metadataOnly: true })).database, patch = build(base), result = await window.localflow.notesDatabasePatch({ id: databaseId, revision, ...patch });
      stored.current.set(databaseId, { revision: result.revision, database: { ...base, ...(patch.properties ? { properties: patch.properties } : {}), ...(patch.views ? { views: patch.views } : {}), ...patch.metadata } }); return result;
    });
  }, [write]);
  const holder = container?.id || id;
  /** Changes views of the opened database; `label` makes it a step that can be undone. */
  const editViews = useCallback((change: (views: DatabaseView[]) => DatabaseView[], label?: string) => {
    const now = live.current.data, before = (now?.container || now?.database)?.views; if (!before) return Promise.resolve();
    if (label) { const after = change(before); record({ label, undo: () => patchStructure(holder, () => ({ views: before })), redo: () => patchStructure(holder, () => ({ views: after })) }); }
    return patchStructure(holder, database => ({ views: change(database.views) })).then(() => {}, () => {});
  }, [holder, patchStructure, record]);
  const saveView = useCallback((patch: Partial<DatabaseView> | ((view: DatabaseView) => Partial<DatabaseView>), viewId = saved?.id, label?: string) => editViews(views => views.map(view => view.id === viewId ? { ...view, ...(typeof patch === 'function' ? patch(view) : patch) } : view), label), [editViews, saved?.id]);
  const saveDraft = useCallback(async () => { const next = live.current.draft; await saveView({ ...(next.filter !== undefined ? { filter: completeFilter(next.filter || undefined) } : {}), ...(next.sorts ? { sorts: next.sorts } : {}) }); /* changed again while it was being saved: that stays */ if (live.current.draft === next) resetDraft(); }, [saveView, resetDraft]);
  const editSource = useCallback((build: (database: NotesDatabase) => Patch, label?: string) => {
    const current = live.current.data?.database; if (!current) return Promise.resolve();
    if (label) { const patch = build(current), back: Patch = { ...(patch.properties ? { properties: current.properties } : {}), ...(patch.views ? { views: current.views } : {}), ...(patch.metadata ? { metadata: Object.fromEntries(Object.keys(patch.metadata).map(key => [key, current[key as keyof NotesDatabase] ?? null])) as Patch['metadata'] } : {}) };
      if (!patch.properties || patch.properties.length >= current.properties.length) record({ label, undo: () => patchStructure(current.id, () => back), redo: () => patchStructure(current.id, () => patch) }); }
    return patchStructure(current.id, database => build({ ...current, ...database })).then(() => {}, () => {});
  }, [patchStructure, record]);
  const saveProperty = useCallback((property: Property, label = 'Edit property') => editSource(database => ({ properties: database.properties.map(value => value.id === property.id ? property : value) }), label), [editSource]);

  /** Many rows in one write and one step, below the last one shown, such as lines pasted from a spreadsheet. */
  const addRows = useCallback(async (list: Record<string, unknown>[], options: { group?: string; subgroup?: string } = {}) => {
    const now = live.current, current = now.data; if (!current || !saved || !list.length) return [];
    const source = current.database.id, title = titleOf(current.database), shared = { ...(now.draft.filter ? filterValues(now.draft.filter, current.database) : {}), ...filterValues(now.extraFilter, current.database) };
    const result = await write(source, () => window.localflow.notesDatabasePageAction({ id: source, ...(source !== holder ? { containerId: holder } : {}), viewId: saved.id, action: 'add', templateId: 'none', rows: list.map(values => ({ label: String(values[title.id] ?? ''), values: { ...shared, ...values } })), ...(options.group !== undefined ? { group: options.group } : {}), ...(options.subgroup !== undefined ? { subgroup: options.subgroup } : {}), ...(now.pageId ? { pageId: now.pageId } : {}) }));
    const rowIds = result.rowIds || []; if (rowIds.length) record({ label: rowIds.length === 1 ? 'New row' : `${rowIds.length} new rows`, undo: () => write(source, revision => store('databaseRowsRemove', { id: source, revision, rowIds })), redo: () => write(source, async () => store('databaseRowsRestore', { id: source, rowIds })) });
    return rowIds;
  }, [write, record, holder, saved]);
  const addRow = useCallback(async (options: { label?: string; values?: Record<string, unknown>; group?: string; subgroup?: string; templateId?: string; beforeId?: string; afterId?: string; parentRow?: string; edit?: boolean; cancelled?: () => boolean } = {}) => {
    const now = live.current, current = now.data; if (!current || !saved) return null;
    const source = current.database.id, values = { ...(now.draft.filter ? filterValues(now.draft.filter, current.database) : {}), ...filterValues(now.extraFilter, current.database), ...options.values };
    const title = titleOf(current.database), label = options.label ?? String(values[title.id] ?? '');
    try {
      const result = await write(source, () => window.localflow.notesDatabasePageAction({ id: source, ...(source !== holder ? { containerId: holder } : {}), viewId: saved.id, action: 'add', label, values, ...(options.group !== undefined ? { group: options.group } : {}), ...(options.subgroup !== undefined ? { subgroup: options.subgroup } : {}), ...(options.templateId ? { templateId: options.templateId } : {}), ...(options.parentRow ? { parentRow: options.parentRow } : {}), ...(options.beforeId ? { beforeId: options.beforeId } : options.afterId ? { afterId: options.afterId } : {}), ...(now.pageId ? { pageId: now.pageId } : {}) }));
      const rowId = result.rowId || result.pageId; if (!rowId) return result;
      // An early Escape cancels this insertion, even in a filtered or closed view.
      // It must neither become an undo step nor remove a row edited in another window.
      if (options.cancelled?.() && !label && !saved.defaultTemplate && !current.database.defaultTemplate) {
        await write(source, revision => {
          if (revision !== result.revision) throw new Error('This database changed. The new row was kept.');
          return store('databaseRowsRemove', { id: source, revision, rowIds: [rowId] });
        });
        return null;
      }
      record({ label: 'New row', undo: () => write(source, revision => store('databaseRowsRemove', { id: source, revision, rowIds: [rowId] })), redo: () => write(source, async () => store('databaseRowsRestore', { id: source, rowIds: [rowId] })) });
      if (options.edit !== false) setFresh(rowId); return { ...result, rowId };
    } catch { return null; }
  }, [holder, saved?.id, write, record]);
  const removeRows = useCallback(async (rowIds: string[], silent = false) => {
    const source = live.current.data?.database; if (!source || !rowIds.length) return; const remove = () => write(source.id, revision => store('databaseRowsRemove', { id: source.id, revision, rowIds }));
    setChecked(current => current.filter(rowId => !rowIds.includes(rowId)));
    setData(current => current && { ...current, rows: current.rows.filter(row => !rowIds.includes(row.id)), nested: Object.fromEntries(Object.entries(current.nested).map(([key, rows]) => [key, rows.filter(row => !rowIds.includes(row.id))])), total: current.total - rowIds.length });
    try { const { removed } = await remove(); const restore = () => write(source.id, () => store('databaseRowsRestore', { id: source.id, rowIds: removed || rowIds })); record({ label: rowIds.length === 1 ? 'Delete row' : `Delete ${rowIds.length} rows`, undo: restore, redo: remove }); if (!quiet.current && !silent) toast(rowIds.length === 1 ? 'Row moved to the trash' : `${rowIds.length} rows moved to the trash`, false, { label: 'Undo', run: () => void undo() }); } catch { schedule(0); }
  }, [write, record, undo, schedule]);
  const duplicateRows = useCallback(async (rowIds: string[]) => {
    const source = live.current.data?.database.id; if (!source) return; try { const result = await write(source, revision => store('databaseRowsDuplicate', { id: source, revision, rowIds })); record({ label: 'Duplicate', undo: () => write(source, revision => store('databaseRowsRemove', { id: source, revision, rowIds: result.rowIds })), redo: () => write(source, () => store('databaseRowsRestore', { id: source, rowIds: result.rowIds })) }); } catch { /* Shown above the view. */ }
  }, [write, record]);
  const moveRows = useCallback(async (rowIds: string[], targetId: string) => {
    const source = live.current.data?.database.id; if (!source) return; const move = (from: string, to: string) => write(from, async revision => { const result = await store('databaseRowsMove', { id: from, revision, rowIds, targetId: to }); revisions.current.delete(to); return result; });
    try { await move(source, targetId); record({ label: 'Move to database', undo: () => move(targetId, source), redo: () => move(source, targetId) }); toast(rowIds.length === 1 ? 'Row moved' : `${rowIds.length} rows moved`, false, { label: 'Undo', run: () => void undo() }); } catch { /* Shown above the view. */ }
  }, [write, record, undo]);
  /** Puts a row next to another one, together with values that change with the place (group, parent). */
  const placeRow = useCallback((rowId: string, place: { beforeId?: string; afterId?: string } | null, values: Record<string, unknown> = {}) => {
    const current = live.current.data; if (!current) return; const source = current.database.id, row = current.database.rows.find(row => row.id === rowId), neighbors = current.neighbors?.[rowId], rows = Object.keys(values).length ? [{ id: rowId, values }] : undefined;
    const apply = () => write(source, revision => window.localflow.notesDatabasePatch({ id: source, revision, ...(rows ? { rows } : {}), ...(place ? { reorder: { id: rowId, ...place } } : {}) }));
    if (rows) showRows(value => value.id === rowId ? { ...value, values: { ...value.values, ...values } } : value);
    if (place) setData(state => { if (!state) return state; const moved = state.rows.find(value => value.id === rowId), rest = state.rows.filter(value => value.id !== rowId), at = rest.findIndex(value => value.id === (place.beforeId || place.afterId)); if (!moved || at < 0) return state; rest.splice(at + (place.beforeId ? 0 : 1), 0, moved); return { ...state, rows: rest }; });
    const back = neighbors?.after ? { beforeId: neighbors.after } : neighbors?.before ? { afterId: neighbors.before } : null, old = rows && [{ id: rowId, values: Object.fromEntries(Object.keys(values).map(key => [key, row?.values[key] ?? null])) }];
    record({ label: 'Move row', undo: () => write(source, revision => window.localflow.notesDatabasePatch({ id: source, revision, ...(old ? { rows: old } : {}), ...(place && back ? { reorder: { id: rowId, ...back } } : {}) })), redo: apply });
    void apply().catch(() => {});
  }, [write, record]);

  const properties = useMemo(() => database && view ? visibleProperties(database, view) : [], [database?.properties, view?.visible, view?.order]);
  const grouping = view ? groupingOf(view) : undefined;
  const groups = useMemo<RowGroup[] | null>(() => {
    if (!data?.groups?.length || !grouping) return null; const byId = new Map(data.rows.map(row => [row.id, row])), collect = new Map<string, DatabaseRow[]>();
    for (const row of data.rows) for (const place of data.rowGroups?.[row.id] || []) for (const key of [place.group, ...(place.subgroup !== undefined ? [`${place.group}\u0000${place.subgroup}`] : [])]) { const rows = collect.get(key); if (!rows) collect.set(key, [row]); else if (rows.at(-1) !== row) rows.push(row); }
    const rowsOf = (group: GroupSummary, key: string) => group.rowIds ? group.rowIds.map(rowId => byId.get(rowId)).filter((row): row is DatabaseRow => Boolean(row)) : collect.get(key) || [];
    return data.groups.map(group => ({ ...group, rows: group.subgroups?.length ? [...new Set(group.subgroups.flatMap(sub => rowsOf(sub, `${group.key}\u0000${sub.key}`)))] : rowsOf(group, group.key), subgroups: group.subgroups?.map(sub => ({ ...sub, rows: rowsOf(sub, `${group.key}\u0000${sub.key}`), subgroups: undefined })) }));
  }, [data?.groups, data?.rowGroups, data?.rows, grouping?.property]);
  const loadMore = useCallback((group?: string) => {
    const now = live.current.data, amount = saved?.limit || 100; if (!now) return;
    if (group !== undefined) { const count = now.rows.filter(row => now.rowGroups?.[row.id]?.some(place => place.group === group)).length; setGroupWanted(current => ({ ...current, [group]: Math.max(current[group] || 0, count) + Math.max(amount, Math.min(1000, count)) })); }
    else {
      // The next rows are read and put below the shown ones; only when something else changed meanwhile is all read again.
      const target = now.rows.length + Math.max(amount, Math.min(1000, now.rows.length)), base = request(live.current), current = sequence.current;
      if (now.viewId !== live.current.viewId && live.current.viewId) return;
      if (now.groups?.length || writing.current || JSON.stringify(base) !== shownRequest.current) { setWanted(target); return; }
      void window.localflow.notesDatabasePage({ ...base, offset: now.rows.length, limit: Math.min(1000, target - now.rows.length) }).then(next => {
        if (current !== sequence.current || !mounted.current) return;
        if (live.current.data !== now || writing.current || next.total !== now.total) { setWanted(target); return; }
        const result: DatabasePageResult = { ...now, rows: [...now.rows], database: { ...now.database, rows: [...now.database.rows] }, related: now.related.map(database => ({ ...database, rows: [...database.rows] })) }; merge(result, next);
        appended.current = { wanted: target, key: JSON.stringify([id, live.current.viewId, live.current.search, live.current.draft, live.current.groupWanted, live.current.range?.from, live.current.range?.to, live.current.pageId, JSON.stringify(live.current.extraFilter), live.current.expanded, live.current.folded]) };
        setData({ ...result, nested: now.nested }); setWanted(target);
      }, () => { if (current === sequence.current && mounted.current) setWanted(target); });
    }
  }, [saved?.limit]);
  const persons = useMemo<Person[]>(() => { const all = new Map<string, Person>([[localUser.name, localUser]]); for (const person of localPeople) all.set(person.name, person); for (const property of database?.properties || []) if (property.type === 'person') for (const row of data?.rows || []) for (const person of Array.isArray(row.values[property.id]) ? row.values[property.id] as (Person | string)[] : []) { const value = typeof person === 'string' ? { name: person } : person; if (value?.name && !all.has(value.name)) all.set(value.name, { id: value.id, name: value.name }); } return [...all.values()]; }, [data?.rows, database?.properties]);
  /** What a button changed is one step to undo: its new rows go, rows it removed come back, values return; redo does it again. */
  const recordButton = useCallback((label: string, change: DatabaseChange) => {
    if (!change.edits.length && !change.added.length && !change.removed.length) return;
    record({ label, undo: () => replay(change, 'before'), redo: () => replay(change, 'after') });
  }, [replay, record]);
  const run = useCallback(async (row: DatabaseRow, property: Property, confirmed = false): Promise<{ message: string; confirmLabel?: string; cancelLabel?: string } | undefined> => {
    const source = live.current.data?.database.id; if (!source) return;
    try { const result = await write(source, revision => window.localflow.notesDatabasePageAction({ id: source, revision, action: 'run', rowId: row.id, propertyId: property.id, ...(confirmed ? { confirmed } : {}) })); if (result.confirm) return result.confirm; revisions.current.clear(); runEffects(result.effects, open); if (result.undo) recordButton(property.buttonLabel || property.name, result.undo); if (property.actions?.some(action => action.type === 'slack' || (action.type === 'mail' && action.send))) void window.localflow.notesCall('databaseTickNow').catch(() => {}); } catch (failure) { toast(errorText(failure), true); }
  }, [write, open]);
  const runButton = useCallback((row: DatabaseRow, property: Property) => { void run(row, property).then(question => { if (question) setAsking({ ...question, run: () => void run(row, property, true) }); }); }, [run]);
  /** Options of one property: order, colours, new and removed ones, or one new name for all rows. */
  const saveOptions = useCallback((propertyId: string, options: PropertyOption[], renamed?: { from: string; to: string }) => {
    const source = live.current.data?.database; if (!source) return Promise.resolve(); const property = source.properties.find(value => value.id === propertyId)!, put = (options: PropertyOption[]) => (database: Pick<NotesDatabase, 'properties'>) => ({ properties: database.properties.map(value => value.id === propertyId ? { ...value, options } : value) });
    if (!renamed) return editSource(put(options), 'Edit options');
    const change = (from: string, to: string) => { showRows(row => { const value = row.values[propertyId]; return value === from ? { ...row, values: { ...row.values, [propertyId]: to } } : Array.isArray(value) && value.includes(from) ? { ...row, values: { ...row.values, [propertyId]: value.map(item => item === from ? to : item) } } : row; }); return write(source.id, revision => window.localflow.notesDatabasePatch({ id: source.id, revision, renameOption: { property: propertyId, from, to } })); };
    showStructure(source.id, put(options)(source)); record({ label: 'Rename option', undo: () => change(renamed.to, renamed.from), redo: () => change(renamed.from, renamed.to) });
    return change(renamed.from, renamed.to).then(async () => { const before = property.options?.find(option => option.name === renamed.from), after = options.find(option => option.name === renamed.to); if (before?.description !== after?.description) await patchStructure(source.id, put(options)); }).then(() => {}, () => {});
  }, [editSource, write, record, patchStructure]);
  const addOptions = useCallback((wanted: Map<string, Set<string>>) => editSource(database => ({ properties: database.properties.map(property => { const names = wanted.get(property.id); if (!names) return property; const options = [...(property.options || [])]; for (const name of names) if (!options.some(option => option.name === name)) options.push({ name, color: nextColor(options), ...(property.type === 'status' ? { group: 'todo' as const } : {}) }); return { ...property, options }; }) })), [editSource]);
  const collapseGroup = useCallback((key: string, closed: boolean) => {
    const now = live.current, current = now.folded || view?.group?.collapsed || [], next = closed ? [...new Set([...current, key])] : current.filter(value => value !== key);
    if (container?.locked) setFolded(next); else if (grouping) void saveView(stored => ({ group: { ...groupingOf(stored)!, collapsed: next } }));
  }, [container?.locked, grouping, saveView, view?.group?.collapsed]);
  const toggleGroups = useCallback(() => { const keys = live.current.data?.groups?.filter(group => !group.hidden).map(group => group.key) || [], closed = keys.every(key => (view?.group?.collapsed || []).includes(key)); if (!grouping || !keys.length) return; if (container?.locked) setFolded(closed ? [] : keys); else void saveView(stored => ({ group: { ...groupingOf(stored)!, collapsed: closed ? [] : keys } })); }, [grouping, container?.locked, saveView, view?.group?.collapsed]);
  const openRow = useCallback((row: DatabaseRow, mode?: OpenMode) => { if (!row.pageId) return; const how = mode || view?.openIn || (view && ['board', 'gallery', 'calendar', 'timeline'].includes(view.type) ? 'center' : 'side'); if (how === 'side' || how === 'center') setPeek({ rowId: row.id, pageId: row.pageId, mode: how }); else { setPeek(null); openPage(row.pageId, how, open); } }, [view?.openIn, view?.type, open]);
  // An undo can take several writes. What the user does before it is through waits for it, else its last write would put an
  // older value over the new one. The steps of the undo itself use the functions above directly.
  // Only the operations handed to the paste itself can bypass the undo queue.
  const paste = useCallback((work: (parts: { edit: typeof edit; addRows: typeof addRows; addOptions: typeof addOptions }) => Promise<void>) =>
    batch('Paste', () => work({ edit, addRows, addOptions })), [batch, edit, addRows, addOptions]);
  const waiting = { busy: () => steps.current > 0, turn }, after = { edit: useAfterUndo(waiting, edit), addRow: useAfterUndo(waiting, addRow), addRows: useAfterUndo(waiting, addRows), paste: useAfterUndo(waiting, paste), removeRows: useAfterUndo(waiting, removeRows), duplicateRows: useAfterUndo(waiting, duplicateRows), moveRows: useAfterUndo(waiting, moveRows), placeRow: useAfterUndo(waiting, placeRow), run: useAfterUndo(waiting, run), runButton: useAfterUndo(waiting, runButton), saveOptions: useAfterUndo(waiting, saveOptions) };
  return { whenSaved, order, setOrder, peek, setPeek, settings, setSettings, asking, setAsking, addOptions, collapseGroup, toggleGroups, openRow, id, open, openNew, embedded, pageId, data, database, container, holder, views, view, saved, viewId: saved?.id || '', viewStillSelected, selectView, rows: data?.rows || [], related: data?.related || [], results: data?.result as Record<string, string> || {}, groups, grouping, properties, all: database && view ? orderedProperties(database, view) : [], total: data?.total || 0,
    draft, dirty, setDraft, saveDraft, resetDraft, search, setSearch, range, setRange, error, setError, loading, saving, ready, loadMore, setWanted, fresh, setFresh, people: persons, me: localUser, locked: Boolean(container?.locked || database?.locked),
    expanded, setExpanded, checked, setChecked, nested: data?.nested || {}, load, schedule, write, record, undo, redo, editViews, saveView, editSource, saveProperty, patchStructure, ...after, revisions: revisions.current, titleOfRow: (row: DatabaseRow) => database ? rowTitle(database, row) : '' };
}
export type DatabaseApi = ReturnType<typeof useDatabase>;
/** The same api once the database is loaded. */
export type LoadedApi = Omit<DatabaseApi, 'database' | 'view' | 'saved' | 'container' | 'data'> & { database: NotesDatabase; view: DatabaseView; saved: DatabaseView; container: NonNullable<DatabaseApi['container']>; data: Loaded };
const Context = createContext<LoadedApi | null>(null);
export const useOptionalDb = () => useContext(Context);
export const DatabaseProvider = Context.Provider;
export const useDb = () => { const value = useContext(Context); if (!value) throw new Error('This part belongs inside a database.'); return value; };

function merge(result: DatabasePageResult, next: DatabasePageResult) {
  const known = new Set(result.rows.map(row => row.id)), raw = new Set(result.database.rows.map(row => row.id)); result.rows.push(...next.rows.filter(row => !known.has(row.id))); result.database.rows.push(...next.database.rows.filter(row => !raw.has(row.id)));
  for (const group of next.groups || []) { const own = result.groups?.find(value => value.key === group.key); if (own && group.rowIds?.length) { own.rowIds = group.rowIds; if (group.subgroups) own.subgroups = group.subgroups; } }
  result.rowGroups = { ...result.rowGroups, ...next.rowGroups }; result.neighbors = { ...result.neighbors, ...next.neighbors };
  for (const database of next.related) { const own = result.related.find(value => value.id === database.id); if (!own) result.related.push(database); else { const ids = new Set(own.rows.map(row => row.id)); own.rows.push(...database.rows.filter(row => !ids.has(row.id))); } }
}
