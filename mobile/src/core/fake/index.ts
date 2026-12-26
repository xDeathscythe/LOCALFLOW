import { applyEdit, localView, sampleConversion } from '../layouts';
// Sample data behind the real interface, for the web preview and for screens under construction.
import { sampleActivity } from './activity';
import { placeNear, arrange, groupsOf, sizeOf } from '~/src/garden/geometry.mjs';
import type { Garden, GardenOp, Thought, Verb } from '~/src/garden/types';
import { writableValues } from '../properties';
import { cell, keyed, type Cell } from '../cell';
import { editGarden, newGarden, summarize } from '../garden-ops';
import { defaultSettings, idleVoice, type DatabaseState, type PageState, type Store, type TrashItem } from '../state';
import { fold, quote } from '../text';
import { buildTree, emptyTree, pathOf, type Tree, type TreeEdit } from '../tree';
import type { CoreActions, NoteNode, Page, Meeting, Recording, SearchHit, Settings, VoiceState } from '../types';
import { sampleDatabases, type SampleDatabase } from './databases';
import { sampleGarden } from './garden';
import { samples, type Sample } from './pages';
import { fakeVoice, sampleRecordings } from './voice';

const wait = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));
const now = (): string => new Date().toISOString();
const newId = (kind: string): string => `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function createFake(): { store: Store; actions: CoreActions } {
  const pages = new Map<string, Page>(), databases = new Map<string, SampleDatabase>(sampleDatabases().map(value => [value.id, value]));
  const gardens = new Map<string, Garden>([[sampleGarden().id, sampleGarden()]]), gardenListeners = new Set<(change: { id: string; origin?: string; garden: unknown }) => void>();
  const trashed = new Map<string, { node: NoteNode; parentId?: string }>();

  const node = ({ children = [], content, hours = 0, kind = 'note', ...item }: Sample): NoteNode => {
    const updatedAt = new Date(Date.now() - hours * 3_600_000).toISOString(), made: NoteNode = { ...item, kind, updatedAt, children: children.map(node) };
    if (kind === 'note') pages.set(item.id, { id: item.id, kind, label: item.label, presentation: item.presentation, updatedAt, content: content ?? '', revision: `1-${item.id}`, unsent: false });
    return made;
  };
  const items = samples.map(node);
  const weekly = pages.get('work-0002')!;
  const columns = ['This week', 'Next week'];
  pages.set(weekly.id, { ...weekly, content: columns.join('\n\n'), document: {
    type: 'doc', content: [{ type: 'columns', content: columns.map(text => ({
      type: 'column', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    })) }],
  } });
  for (const database of databases.values()) {
    const find = (nodes: NoteNode[]): NoteNode | undefined => nodes.reduce<NoteNode | undefined>((found, item) => found ?? (item.id === database.id ? item : find(item.children)), undefined);
    find(items)?.children.push(...database.rows.map((row, i) => node({ id: row.id, label: String(row.values.title), hours: 10 + i * 9, content: i % 3 ? '' : 'Notes for this row live on its own page.' })));
  }
  const conflicted = pages.get('work-0008')!;
  pages.set('work-0008', { ...conflicted, unsent: true, conflict: { label: 'Offer, second draft', content: 'We charge for four weeks and include one round of changes.\n\nTravel is billed separately.', revision: '2-work-0008', updatedAt: new Date(Date.now() - 3_600_000).toISOString() } });

  const count = (): { unsent: number; conflicts: number } => ({ unsent: [...pages.values()].filter(page => page.unsent && !page.conflict).length, conflicts: [...pages.values()].filter(page => page.conflict).length });
  const store: Store = {
    link: cell({ phase: 'connecting' }), sync: cell({ phase: 'idle', done: 0, total: 0, unsent: 0, conflicts: 1, lastSync: Date.now() - 40_000 }),
    settings: cell<Settings>({ ...defaultSettings, favorites: ['trip-0001', 'ideas-0003', 'tasks-0001'] }), tree: cell<Tree>(emptyTree),
    voice: cell<VoiceState>(idleVoice), meetings: cell<Meeting[]>([]), recordings: cell<Recording[]>(sampleRecordings()),
    trash: cell<TrashItem[]>([{ id: 'gone-0001', label: 'Old shopping list', kind: 'note', deletedAt: new Date(Date.now() - 86_400_000).toISOString() }]),
    resolve: id => id,
    page: keyed(id => cell<PageState>(read(id))),
    search: query => cell({ hits: search(query), searching: false }),
    database: (id, options) => database(id, options),
  };
  const pageCell = store.page as ReturnType<typeof keyed<Cell<PageState>>>;

  const read = (id: string): PageState => {
    const page = pages.get(id), item = store.tree.get().byId.get(id);
    if (page) return { page, loading: false };
    if (item) return { page: { ...item, content: '', revision: '', unsent: false }, loading: false };
    return store.tree.get().ready ? { loading: false, error: 'This page is not on the phone or the computer any more.' } : { loading: true };
  };
  const change = (id: string, patch: Partial<Page>): void => {
    const page = pages.get(id); if (!page) return;
    pages.set(id, { ...page, ...patch }); (pageCell.peek(id) ?? pageCell(id)).set(read(id)); store.sync.patch(count());
  };
  const edit = (...edits: TreeEdit[]): void => { store.tree.set(buildTree(store.tree.get().items, edits, store.tree.get())); pageCell.each((value, id) => value.set(read(id))); };
  const accept = (id: string): void => void setTimeout(() => { if (!pages.get(id)?.conflict) change(id, { unsent: false, revision: `${Date.now()}-${id}` }); }, 1200);

  const search = (query: string): SearchHit[] => {
    const words = fold(query).split(/\s+/).filter(Boolean), { byId } = store.tree.get();
    if (!words.length) return [];
    return [...byId.values()].flatMap(item => {
      const content = pages.get(item.id)?.content ?? '', text = fold(`${item.label} ${content}`);
      return words.every(word => text.includes(word)) ? [{ id: item.id, kind: item.kind, label: item.label, quote: quote(content, query), path: pathOf(byId, item.id), updatedAt: item.updatedAt }] : [];
    }).sort((a, b) => Number(fold(b.label).includes(words[0])) - Number(fold(a.label).includes(words[0])) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')).slice(0, 50);
  };

  const databaseCells = keyed(key => {
    const [id, viewId, needle, archived, pageId] = JSON.parse(key);
    const load = (): DatabaseState => {
      const value = databases.get(id), actions = { more: () => undefined, refresh: () => state.set(load()) };
      if (!value) return { database: { id, revision: '', properties: [], views: [] }, rows: [], total: 0, loading: false, error: 'This database is not on the computer any more.', ...actions };
      const { rows: all, ...rest } = value, view = value.views.find(item => item.id === viewId) ?? value.views[0];
      const subset = all.filter(row => !archived && (!pageId || (row.pageId ?? row.id) === pageId) && (!needle || fold(JSON.stringify(row.values)).includes(fold(needle))));
      return { ...localView(rest, subset, view.id), ...(pageId ? { rows: subset } : {}), loading: false, ...actions };
    };
    const state = cell<DatabaseState>({ ...({} as DatabaseState) }); state.set(load());
    return state;
  });
  const database: Store['database'] = (id, { viewId, search: needle, archived, pageId }) => databaseCells(JSON.stringify([id, viewId, needle, archived, pageId]));
  const refreshDatabases = (): void => databaseCells.each(value => value.get().refresh());

  const say = (garden: Garden, origin?: string): Garden => { gardens.set(garden.id, garden); gardenListeners.forEach(listener => listener({ id: garden.id, origin, garden })); return garden; };
  const openGarden = (id: string): Garden => { const garden = gardens.get(id); if (!garden) throw new Error('This garden is not on the phone.'); return garden; };
  const IDEAS: Record<Verb, string[]> = {
    further: ['Let it surface one old thought each morning', 'It could start listening when you lift the phone'], challenge: ['Would you still use it if nobody else could see it?'],
    turn: ['What if the computer asked the phone for thoughts?'], question: ['Which of these would you miss after a week without it?'], combine: ['One vibration means heard, two mean saved'], ask: ['Start with the smallest version you would use tomorrow'],
  };
  const summaries = (): { gardens: ReturnType<typeof summarize>[] } => ({ gardens: [...gardens.values()].sort((a, b) => b.updatedAt - a.updatedAt).map(summarize) });
  type GardenValue = { id: string; title?: string; origin?: string; ops: GardenOp[]; ids: string[]; verb: Verb };
  const gardenActions: Record<string, (value: GardenValue) => unknown> = {
    list: summaries,
    open: ({ id }) => openGarden(id),
    create: ({ id, title }) => gardens.get(id) ?? say(newGarden(id ?? newId('garden'), title)),
    remove: ({ id }) => { gardens.delete(id); return summaries(); },
    restore: summaries,
    edit: ({ id, ops, origin }) => say(editGarden(openGarden(id), ops), origin),
    async grow({ id, ids, verb }) {
      await wait(1800);
      const garden = openGarden(id), from = garden.thoughts.find(thought => thought.id === ids[0]), added: string[] = []; let { thoughts } = garden;
      for (const text of IDEAS[verb] ?? IDEAS.further) {
        const base: Thought = { id: newId('thought'), text, x: from?.x ?? 0, y: from?.y ?? 0, kind: 'moss', by: 'niwa', createdAt: Date.now(), parents: ids, verb };
        thoughts = [...thoughts, { ...base, ...placeNear(thoughts, base, sizeOf(base)) }]; added.push(base.id);
      }
      return { garden: say({ ...garden, thoughts, updatedAt: Date.now(), revision: garden.revision + 1 }), added };
    },
    async gather({ id }) {
      await wait(1800);
      const garden = openGarden(id), moves = arrange(garden.thoughts, garden.reading?.groups.map(group => group.ids) ?? groupsOf(garden.thoughts));
      return { garden: say(editGarden(garden, [{ type: 'move', moves }])), moves };
    },
    async read({ id }) {
      await wait(1800);
      const garden = openGarden(id), groups = groupsOf(garden.thoughts).map((ids, i) => garden.reading?.groups[i] ? { ...garden.reading.groups[i], ids } : { name: 'New ground', line: 'Thoughts that arrived last.', ids });
      return say({ ...garden, reading: { at: Date.now(), revision: garden.revision, whole: garden.reading?.whole ?? 'Several beginnings that have not met yet.', tension: garden.reading?.tension ?? 'Nothing pulls in two directions so far.', missing: garden.reading?.missing ?? 'Who it is for.', groups } });
    },
    async echoes() { await wait(300); return { echoes: ['ideas-0003', 'trip-0003'].map(id => ({ noteId: id, label: pages.get(id)!.label, quote: quote(pages.get(id)!.content, ''), updatedAt: pages.get(id)!.updatedAt })) }; },
    async write({ id }) { await wait(1800); const garden = openGarden(id), noteId = await actions.createPage({ label: garden.title || 'From the garden', content: garden.thoughts.map(thought => `- ${thought.text}`).join('\n') }); return { noteId, label: garden.title }; },
  };

  let timer: ReturnType<typeof setInterval> | undefined;
  const patchMeeting = (id: string, patch: Partial<Meeting>) => store.meetings.set(store.meetings.get().map(m => m.id === id ? { ...m, ...patch } : m));
  async function finishMeeting(id: string) {
    patchMeeting(id, { state: 'sending' }); await wait(750);
    patchMeeting(id, { state: 'transcribing' }); await wait(1200);
    const title = 'Garden planning', noteId = await actions.createPage({ label: title,
      content: '## Summary\n\nThe group will plant basil on Saturday.\n\n## Transcript\n\n### 00:00 · Speaker 1\n\nShall we plant basil on Saturday?\n\n### 00:04 · Speaker 2\n\nYes, I’ll bring the seeds.' });
    patchMeeting(id, { state: 'ready', title, noteId });
  }
  const activity = sampleActivity(() => store.link.get().phase === 'online');
  store.link.subscribe(() => {
    const { phase } = store.link.get();
    activity.select(phase === 'unpaired' ? '' : 'sample');
    if (phase === 'online') void activity.refresh();
  });
  const actions: CoreActions = {
    activity,
    async start() {
      await wait(250); store.tree.set(buildTree(items, [], emptyTree)); pageCell.each((value, id) => value.set(read(id)));
      await wait(500); store.link.set({ phase: 'online', computer: 'Studio PC', via: 'home', model: 'large-v3', ai: true });
      store.sync.patch({ phase: 'syncing', total: pages.size }); for (let done = 0; done < pages.size; done += 9) { store.sync.patch({ done }); await wait(120); }
      store.sync.patch({ phase: 'idle', done: 0, total: 0, lastSync: Date.now(), ...count() });
    },
    async pair() { store.link.set({ phase: 'connecting' }); await wait(1200); store.link.set({ phase: 'online', computer: 'Studio PC', via: 'home', model: 'large-v3', ai: true }); return { computer: 'Studio PC' }; },
    async unpair() { store.link.set({ phase: 'unpaired' }); },
    reconnect() { store.link.patch({ phase: 'connecting', error: undefined }); setTimeout(() => store.link.patch({ phase: 'online' }), 700); },
    setSettings(patch) { store.settings.patch(patch); },

    async createPage({ label = 'Untitled', parentId, content = '', kind = 'note' }) {
      const id = newId('page'), updatedAt = now();
      if (kind === 'note') pages.set(id, { id, kind, label, content, updatedAt, revision: '', unsent: true });
      if (kind === 'database') databases.set(id, { id, revision: '1', properties: [{ id: 'title', name: 'Name', type: 'title' }], views: [{ id: 'table', name: 'Table', type: 'table' }], rows: [] });
      edit({ op: 'create', page: id, value: { kind, label, parentId, updatedAt } }); accept(id);
      return id;
    },
    async savePage({ id, label, content, document, html, presentation }) {
      const updatedAt = now(), look = presentation ?? pages.get(id)?.presentation;
      change(id, { label, content, document, html, presentation: look, updatedAt, unsent: true });
      edit({ op: 'look', page: id, value: { label, presentation: look, updatedAt } }); accept(id);
    },
    async appendToPage(id, markdown) { const page = pages.get(id); if (!page) throw new Error('This page is not on the phone.'); await actions.savePage({ ...page, document: undefined, content: [page.content, markdown].filter(Boolean).join('\n\n') }); },
    async renameNode(id, label) { edit({ op: 'rename', page: id, value: { label } }); change(id, { label, unsent: true }); accept(id); },
    async moveNode(id, parentId, beforeId) { edit({ op: 'move', page: id, value: { parentId, beforeId } }); },
    async removeNode(id) {
      const item = store.tree.get().byId.get(id); if (!item) return;
      trashed.set(id, { node: item, parentId: item.parentId });
      store.trash.set([{ id, label: item.label, kind: item.kind, deletedAt: now() }, ...store.trash.get()]); edit({ op: 'remove', page: id, value: undefined });
    },
    async restoreNode(id) {
      const entry = trashed.get(id) ?? { node: { id, kind: 'note' as const, label: store.trash.get().find(item => item.id === id)?.label ?? 'Untitled', updatedAt: now(), children: [] } };
      if (!pages.has(id) && entry.node.kind === 'note') pages.set(id, { ...entry.node, content: 'Bread, apples, coffee.', revision: '1', unsent: false });
      store.trash.set(store.trash.get().filter(item => item.id !== id)); edit({ op: 'restore', page: id, value: entry });
    },
    async resolveConflict(id, keep) {
      const page = pages.get(id); if (!page?.conflict) return;
      const { conflict, ...mine } = page;
      if (keep === 'both') await actions.createPage({ label: `${mine.label} (copy)`, parentId: store.tree.get().byId.get(id)?.parentId, content: mine.content });
      change(id, keep === 'mine' ? { conflict: undefined, revision: conflict.revision } : { ...conflict, conflict: undefined, unsent: false }); if (keep === 'mine') accept(id);
    },
    async assetFile(_id, url) { return url.startsWith('localflow-asset:') ? 'https://picsum.photos/seed/localflow/900/600' : url; },
    async uploadAsset({ uri, name, mime }) { await wait(500); return { name, mime, url: uri, size: 120_000 }; },
    ...fakeVoice(store.voice, store.recordings),
    async startMeeting(pageId) {
      if (timer) return;
      const id = newId('meeting');
      store.meetings.set([{ id, startedAt: Date.now(), seconds: 0, state: 'recording', title: 'Room meeting', pageId }, ...store.meetings.get()]);
      timer = setInterval(() => {
        const m = store.meetings.get()[0];
        if (m.state === 'recording') patchMeeting(id, { seconds: m.seconds + 1 });
      }, 1000);
    },
    pauseMeeting() { patchMeeting(store.meetings.get()[0].id, { state: 'paused' }); },
    resumeMeeting() { patchMeeting(store.meetings.get()[0].id, { state: 'recording' }); },
    async stopMeeting() { clearInterval(timer); timer = undefined; void finishMeeting(store.meetings.get()[0].id); },
    retryMeeting(id) { void finishMeeting(id); },
    async editLayout(edit) {
      const value = databases.get(edit.id)!;
      if (value.revision !== edit.revision) throw new Error('This database changed elsewhere.');
      const { rows, ...database } = value, next = applyEdit({ database, rows }, edit, String(Number(value.revision) + 1));
      databases.set(edit.id, { ...next.database, rows: next.rows }); refreshDatabases();
    },
    resolveLayout() {},
    async convertProperty(request) {
      const value = databases.get(request.id)!;
      if (request.revision !== value.revision) throw new Error('This database changed elsewhere.');
      const { lost, rows } = sampleConversion({ database: value, rows: value.rows }, request);
      if (!request.preview) {
        databases.set(value.id, { ...value, rows, properties: value.properties.map(p => p.id === request.property ? { ...p, type: request.type } : p), revision: String(Number(value.revision) + 1) });
        refreshDatabases();
      }
      return { lost };
    },
    async patchRow(id, rowId, values, before, field) {
      const value = databases.get(id); if (!value) return;
      if (field) {
        const row = value.rows.find(item => item.id === rowId), key = field.propertyId;
        if (!row || value.properties.find(item => item.id === key)?.type !== field.type ||
          JSON.stringify(row.values[key] ?? null) !== JSON.stringify(before?.[key] ?? null))
          throw new Error('This cell changed. Your draft was kept.');
      }
      databases.set(id, { ...value, revision: String(Number(value.revision) + 1), rows: value.rows.map(row => row.id === rowId ? { ...row, values: { ...row.values, ...writableValues(value.properties, values) } } : row) });
      if ('title' in values) edit({ op: 'rename', page: rowId, value: { label: String(values.title) } });
      refreshDatabases();
    },
    async addRow(id, label = 'Untitled', values = {}, templateId) {
      if (templateId === 'review') { label = 'Weekly review'; values = { status: 'Not started', priority: 'High', ...values }; }
      const rowId = await actions.createPage({ label, parentId: id }), value = databases.get(id)!, title = value.properties.find(property => property.type === 'title')!.id;
      databases.set(id, { ...value, revision: String(Number(value.revision) + 1), rows: [...value.rows, { id: rowId, pageId: rowId, values: { ...writableValues(value.properties, values), [title]: label } }] }); refreshDatabases();
      return rowId;
    },
    async garden<T>(action: string, value?: unknown) { if (!gardenActions[action]) throw new Error('The garden cannot do that yet.'); return await gardenActions[action]((value ?? {}) as GardenValue) as T; },
    onGarden(listener) { gardenListeners.add(listener); return () => void gardenListeners.delete(listener); },
  };
  return { store, actions };
}
