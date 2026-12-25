// Skills, agents and chats of the AI are files of the host. While their own switch is on, they are kept the same as a
// table that syncs like the notes, in a store of its own, so that a computer without the switch never receives them.
import { join } from 'node:path';
import { elsewhere, folderStore, onFolderChange, thisComputer } from '../notes/ai/store.mjs';

const kinds = { prompt: 'prompts', agent: 'agents', chat: 'chats' };
/** What stays here: when an agent ran, what it may do without asking, undo data, answers that are still being written. */
const shared = { prompt: value => value, agent: ({ nextAt, lastRunAt, error, allowed, ...agent }) => agent, chat: ({ unread, allowAll, ...chat }) => chat.messages?.some(message => message.status === 'running') ? undefined : { ...chat, messages: (chat.messages || []).map(({ changes, undone, ...message }) => message) } };
const local = { prompt: () => ({}), agent: ({ nextAt, lastRunAt, error, allowed }) => Object.fromEntries(Object.entries({ nextAt, lastRunAt, error, allowed }).filter(([, value]) => value !== undefined)), chat: ({ unread, allowAll }) => ({ ...(unread ? { unread } : {}), ...(allowAll ? { allowAll } : {}) }) };
export function createAiSync({ directory, call, computer, notify = () => {}, wait = 400 }) {
  const root = join(directory, 'notes', 'ai'), folders = new Map(Object.entries(kinds).map(([kind, name]) => [join(root, name), kind])), store = kind => folderStore(join(root, kinds[kind])), waiting = new Map(), held = new Set(); let stop = null, timer = null, chain = Promise.resolve();
  const later = work => { const run = chain.then(work, work); chain = run.catch(() => {}); return run; };
  const own = (kind, value) => { if (kind !== 'agent' || value.computer?.id) return value; const next = { ...value, computer: computer() }; store(kind).put(next); return next; };
  const flush = () => { clearTimeout(timer); timer = null; const entries = [...waiting].map(([key, value]) => ({ key, value })); waiting.clear(); return entries.length ? call('syncAiPut', { entries }) : null; };
  const answering = id => store('chat').get(id)?.messages?.some(message => message.status === 'running');
  function heard(folder, id, value) {
    const kind = folders.get(folder); if (!kind) return; const key = `${kind}/${id}`; if (value) { const next = shared[kind](own(kind, value)); if (next === undefined) return; if (held.has(key)) { void later(() => take([key])); return; } waiting.set(key, next); } else { held.delete(key); waiting.set(key, null); } timer ||= setTimeout(() => void later(flush).catch(() => {}), wait); timer.unref?.();
  }
  function show(kind, id, value) { if (kind === 'prompt') notify({ type: 'prompts' }); else if (!value) notify(kind === 'agent' ? { type: 'agent-removed', id } : { type: 'chat-removed', chatId: id }); else if (kind === 'agent') notify({ type: 'agent', agent: { ...value, ...(elsewhere(value) ? { elsewhere: value.computer.name } : {}), running: false } }); else { const { messages, ...chat } = value; notify({ type: 'chat', chat: { ...chat, count: messages.length, running: false } }); notify({ type: 'reload', chatId: id }); } }
  /** Entries from another computer. A chat that is being answered here gets them afterwards, with the messages of both. */
  async function take(again = []) {
    for (const key of again) held.delete(key); const changed = await call('syncAiTake', {}), table = again.length ? new Map((await call('syncAiList', {})).map(entry => [entry.key, entry.value])) : new Map(), entries = [...changed, ...again.filter(key => !changed.some(entry => entry.key === key)).map(key => ({ key, value: table.get(key) ?? null }))], back = [];
    for (const { key, value } of entries) {
      const at = key.indexOf('/'), kind = key.slice(0, at), id = key.slice(at + 1); if (!kinds[kind]) continue; const files = store(kind), before = files.get(id); if (kind === 'chat' && answering(id)) { held.add(key); continue; } if (!value) { if (before) { files.drop(id); show(kind, id, null); } continue; }
      let next = { ...value, ...(before ? local[kind](before) : {}) };
      if (kind === 'chat') { const mine = new Map((before?.messages || []).map(message => [message.id, message])), theirs = value.messages || [], messages = theirs.map(message => { const { changes, undone } = mine.get(message.id) || {}; return { ...message, ...(changes ? { changes } : {}), ...(undone ? { undone } : {}) }; }); if (again.includes(key)) { const known = new Set(theirs.map(message => message.id)); messages.push(...[...mine.values()].filter(message => !known.has(message.id))); messages.sort((a, b) => (a.at || 0) - (b.at || 0)); back.push({ key, value: shared.chat({ ...next, messages }) }); } next = { ...next, messages }; }
      files.put(next); show(kind, id, next);
    }
    if (back.length) await call('syncAiPut', { entries: back });
  }
  return {
    take: () => stop ? later(() => take()) : null,
    /** What changed while the switch was off goes in first; nothing is deleted because one side was empty. */
    start: () => later(async () => {
      if (stop) return; thisComputer.id ||= computer().id; const known = await call('syncAiList', {}), first = !known.length; stop = onFolderChange(heard); if (!first) await take();
      const entries = []; for (const kind of Object.keys(kinds)) { for (const value of store(kind).all()) { const next = shared[kind](own(kind, value)); if (next) entries.push({ key: `${kind}/${value.id}`, value: next }); } for (const { key } of known) if (key.startsWith(`${kind}/`) && !store(kind).get(key.slice(kind.length + 1))) entries.push({ key, value: null }); } if (entries.length) await call('syncAiPut', { entries });
    }),
    flush: () => later(flush), close() { stop?.(); stop = null; clearTimeout(timer); timer = null; },
    /** Moves an agent to this computer. */
    adopt(id) { const agents = store('agent'), agent = agents.find(id, 'Agent'); agents.save({ ...agent, computer: computer() }); return true; },
    agents: () => store('agent').all().filter(elsewhere).map(agent => ({ id: agent.id, name: agent.name, computer: agent.computer.name || 'another computer', paused: Boolean(agent.paused) })),
  };
}
