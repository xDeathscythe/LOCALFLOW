// Skills, agents and chats of the AI are files of the host. While their own switch is on, they are kept the same as a
// table that syncs like the notes, in a store of its own, so that a computer without the switch never receives them.
import { join } from 'node:path';
import { elsewhere, folderStore, onFolderChange, thisComputer } from '../notes/ai/store.mjs';

const kinds = { prompt: 'prompts', agent: 'agents', chat: 'chats' };
/** What stays here: when an agent ran, what it may do without asking, undo data, answers that are still being written. */
const shared = { prompt: value => value, agent: ({ nextAt, lastRunAt, error, allowed, ...agent }) => agent, chat: ({ unread, allowAll, ...chat }) => chat.messages?.some(message => message.status === 'running') ? undefined : { ...chat, messages: (chat.messages || []).map(({ changes, undone, ...message }) => message) } };
const local = { prompt: () => ({}), agent: ({ nextAt, lastRunAt, error, allowed }) => Object.fromEntries(Object.entries({ nextAt, lastRunAt, error, allowed }).filter(([, value]) => value !== undefined)), chat: ({ unread, allowAll }) => ({ ...(unread ? { unread } : {}), ...(allowAll ? { allowAll } : {}) }) };
export function createAiSync({ directory, call, computer, notify = () => {}, wait = 400 }) {
  const root = join(directory, 'notes', 'ai'), folders = new Map(Object.entries(kinds).map(([kind, name]) => [join(root, name), kind])), store = kind => folderStore(join(root, kinds[kind])), waiting = new Map(); let stop = null, timer = null, chain = Promise.resolve();
  const later = work => { const run = chain.then(work, work); chain = run.catch(() => {}); return run; };
  const own = (kind, value) => { if (kind !== 'agent' || value.computer?.id) return value; const next = { ...value, computer: computer() }; store(kind).put(next); return next; };
  const parts = key => { const at = key.indexOf('/'); return { kind: key.slice(0, at), id: key.slice(at + 1) }; };
  const answering = id => store('chat').get(id)?.messages?.some(message => message.status === 'running');
  /** The files now, for the store. What the other computer wrote at the same time comes back merged and goes into the file. */
  const put = async entries => { if (!entries.length) return; await write(await call('syncAiPut', { entries })); };
  const flush = () => { clearTimeout(timer); timer = null; const entries = [...waiting].map(([key, value]) => ({ key, value })); waiting.clear(); return put(entries); };
  const soon = () => { timer ||= setTimeout(() => void later(flush).catch(() => {}), wait); timer.unref?.(); };
  function heard(folder, id, value) {
    const kind = folders.get(folder); if (!kind) return; const next = value ? shared[kind](own(kind, value)) : null; if (next === undefined) return; waiting.set(`${kind}/${id}`, next); soon();
  }
  function show(kind, id, value) { if (kind === 'prompt') notify({ type: 'prompts' }); else if (!value) notify(kind === 'agent' ? { type: 'agent-removed', id } : { type: 'chat-removed', chatId: id }); else if (kind === 'agent') notify({ type: 'agent', agent: { ...value, ...(elsewhere(value) ? { elsewhere: value.computer.name } : {}), running: false } }); else { const { messages, ...chat } = value; notify({ type: 'chat', chat: { ...chat, count: messages.length, running: false } }); notify({ type: 'reload', chatId: id }); } }
  /** Entries for the files of this computer. One that was changed here since, or a chat being answered, is left alone: its own change goes to the store next and comes back with both. */
  async function write(entries) {
    const done = [];
    for (const { key, value } of entries) {
      const { kind, id } = parts(key); if (!kinds[kind] || waiting.has(key) || (kind === 'chat' && answering(id))) continue; const files = store(kind), before = files.get(id); done.push({ key, value });
      if (!value) { if (before) { files.drop(id); show(kind, id, null); } continue; }
      const next = { ...value, ...(before ? local[kind](before) : {}) };
      if (kind === 'chat') { const mine = new Map((before?.messages || []).map(message => [message.id, message])); next.messages = (value.messages || []).map(message => { const { changes, undone } = mine.get(message.id) || {}; return { ...message, ...(changes ? { changes } : {}), ...(undone ? { undone } : {}) }; }); }
      files.put(next); show(kind, id, next);
    }
    if (done.length) await call('syncAiSeen', { entries: done });
  }
  const take = async () => write(await call('syncAiTake', {}));
  return {
    take: () => stop ? later(() => take()) : null,
    /** What changed while the switch was off goes in first; nothing is deleted because one side was empty. */
    start: () => later(async () => {
      if (stop) return; thisComputer.id ||= computer().id; const known = await call('syncAiList', {}), seen = new Set(await call('syncAiSeenKeys', {})); stop = onFolderChange(heard);
      const entries = [], here = new Set(); for (const kind of Object.keys(kinds)) for (const value of store(kind).all()) { here.add(`${kind}/${value.id}`); const next = shared[kind](own(kind, value)); if (next) entries.push({ key: `${kind}/${value.id}`, value: next }); }
      for (const key of seen) if (!here.has(key)) entries.push({ key, value: null });
      await put(entries); await take(); await write(known.filter(entry => !here.has(entry.key) && !seen.has(entry.key)));
    }),
    flush: () => later(flush), close() { stop?.(); stop = null; clearTimeout(timer); timer = null; },
    /** Moves an agent to this computer. */
    adopt(id) { const agents = store('agent'), agent = agents.find(id, 'Agent'); agents.save({ ...agent, computer: computer() }); return true; },
    agents: () => store('agent').all().filter(elsewhere).map(agent => ({ id: agent.id, name: agent.name, computer: agent.computer.name || 'another computer', paused: Boolean(agent.paused) })),
  };
}
