import { cell } from './cell';
import { isOffline, offline, sentence } from './link/errors';
import type { Context } from './sync/context';

export type InboxItem = { id: number; kind: string; pageId?: string; title: string; text: string; read: boolean; archived: boolean; at: number; snoozedUntil?: number };
export type Reminder = { id?: number; pageId: string; blockId?: string; property?: string; title: string; text: string; at: number };
export type Comment = { id: string; text: string; by: string };
export type Summary = { id: string; title: string; running: boolean };
export type Chat = Summary & { messages: { id: string; role: string; text: string; status?: string; error?: string }[] };
type Snapshot = { items: InboxItem[]; reminders: Reminder[] };
type Change = { id: number; action: 'read' | 'unread' | 'archive' | 'restore' | 'later'; until?: number };
type Pending = Change | { id: string; pageId: string; text: string };
type Cache = Snapshot & { pending: Pending[] };
type Source = Pick<Context, 'values' | 'resolve' | 'newId'> & {
  online(): boolean;
  call<T>(host: string, op: string, args: object): Promise<T>;
};

export function applyChange(items: InboxItem[], { id, action, until }: Change) {
  return items.map(item => {
    if (item.id !== id) return item;
    if (action === 'later') return { ...item, snoozedUntil: until, read: false };
    if (action === 'restore') return { ...item, archived: false };
    if (action === 'archive') return { ...item, archived: true, read: true };
    return { ...item, read: action === 'read' };
  });
}

export function createActivity({ values, resolve, newId, online, call }: Source) {
  // One queue per computer. Nothing for a previous pairing is sent to a different host.
  const empty: Cache = { items: [], reminders: [], pending: [] };
  const state = cell({ ...empty, host: '', error: '' });
  let host = '', running = false, again = false;
  const key = (name: string) => 'activity:' + host + ':' + name;
  function save(patch: Partial<Cache>) {
    const { items, reminders, pending } = { ...state.get(), ...patch };
    values.set(key('inbox'), { items, reminders, pending });
    state.patch({ items, reminders, pending });
  }
  async function request<T>(op: string, args: object = {}) {
    const own = host;
    if (!own || !online()) throw offline();
    const result = await call<T>(own, 'notes.' + op, args);
    if (own !== host) throw offline();
    return result;
  }
  async function refresh() {
    if (running) { again = true; return; }
    if (!online() || !host) return;
    running = true;
    const own = host;
    try {
      let error = '';
      for (const change of state.get().pending) {
        try {
          if ('pageId' in change) {
            const pageId = resolve(change.pageId);
            if (pageId.startsWith('local-')) continue;
            await request('comment', { ...change, pageId });
            const name = key('comments:' + pageId);
            const saved = values.get<Comment[]>(name, []);
            if (!saved.some(c => c.id === change.id)) values.set(name, [...saved, { id: change.id, text: change.text, by: 'Me' }]);
          } else if (!change.until || change.until > Date.now()) await request('inbox', change);
          save({ pending: state.get().pending.filter(item => item !== change) });
        } catch (err) {
          if (isOffline(err) || own !== host) throw err;
          error = sentence(err);
          if (!('pageId' in change)) break;
        }
      }
      const snapshot = await request<Snapshot>('activity');
      for (const change of state.get().pending) if (!('pageId' in change)) snapshot.items = applyChange(snapshot.items, change);
      if (JSON.stringify([snapshot.items, snapshot.reminders]) !== JSON.stringify([state.get().items, state.get().reminders])) save(snapshot);
      if (state.get().error !== error) state.patch({ error });
    } catch (err) {
      if (own === host) state.patch({ error: sentence(err) });
    } finally {
      running = false;
      if (again) { again = false; void refresh(); }
    }
  }
  function comments(pageId: string) {
    const real = resolve(pageId), saved = values.get<Comment[]>(key('comments:' + real), []);
    return saved.concat(state.get().pending.flatMap(item => 'pageId' in item && resolve(item.pageId) === real && !saved.some(c => c.id === item.id)
      ? [{ id: item.id, by: 'Me · Waiting to sync', text: item.text }] : []));
  }
  return {
    state, refresh, comments,
    select(id: string) {
      if (host === id) return;
      host = id;
      state.set({ ...values.get(key('inbox'), empty), host, error: '' });
    },
    change(change: Change) {
      save({ items: applyChange(state.get().items, change), pending: [...state.get().pending, change] });
      void refresh();
    },
    comment(pageId: string, text: string) {
      if (!host) throw new Error('Pair this phone before commenting.');
      save({ pending: [...state.get().pending, { id: newId('comment'), pageId, text }] });
      void refresh();
    },
    async loadComments(id: string) {
      const pageId = resolve(id);
      if (online() && !pageId.startsWith('local-')) values.set(key('comments:' + pageId), await request<Comment[]>('comments', { pageId }));
      return comments(id);
    },
    chats: () => values.get<Summary[]>(key('chats'), []),
    chat: (id: string) => values.get<Chat | undefined>(key('chat:' + id), undefined),
    async loadChats() {
      const result = await request<{ enabled: boolean; chats: Summary[] }>('chats');
      values.set(key('chats'), result.chats);
      return result;
    },
    async loadChat(id: string) {
      const chat = await request<Chat>('chat', { id });
      values.set(key('chat:' + id), chat);
      return chat;
    },
    ask: (text: string, chatId?: string) => request<{ chatId: string }>('ask', { text, chatId }),
  };
}
export type Activity = ReturnType<typeof createActivity>;
