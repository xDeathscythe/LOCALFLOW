// AI entries changed on two computers in the same moment: nothing either side wrote may get lost, also when the change of
// the other computer arrives before the own one is stored, while an answer is being written, or after a restart.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAiSync } from '../host/sync/ai.mjs';
import { mergeEntry, same } from '../host/sync/ai-merge.mjs';
import { folderStore } from '../host/notes/ai/store.mjs';

const root = mkdtempSync(join(tmpdir(), 'localflow-sync-ai-')), copy = value => value && JSON.parse(JSON.stringify(value));
/** The store of the AI entries as host/sync/replica.mjs keeps it, with a slow answer and a hand on what arrives. */
function table() {
  const now = new Map(), seen = new Map(); let changed = new Set(), slow = 0;
  const methods = {
    syncAiPut({ entries }) { const other = []; for (const { key, value } of copy(entries)) { if (!value) { now.delete(key); seen.delete(key); continue; } const current = now.get(key), old = seen.get(key); if (!current && old && same(value, old)) { other.push({ key, value: null }); continue; } const merged = mergeEntry(old, value, current); now.set(key, copy(merged)); seen.set(key, value); if (!same(merged, value)) other.push({ key, value: merged }); } return other; },
    syncAiList: () => [...now].map(([key, value]) => ({ key, value })), syncAiSeenKeys: () => [...seen.keys()],
    syncAiSeen({ entries }) { for (const { key, value } of entries) if (value) seen.set(key, copy(value)); else seen.delete(key); return true; },
    syncAiTake() { const keys = [...changed]; changed = new Set(); return keys.map(key => ({ key, value: copy(now.get(key)) || null })); },
  };
  return { now, set slow(ms) { slow = ms; }, call: async (name, value) => { const result = methods[name](value); if (slow) await new Promise(done => setTimeout(done, slow)); return copy(result); }, arrive(key, value) { if (value) now.set(key, value); else now.delete(key); changed.add(key); } };
}
const message = (id, at, extra = {}) => ({ id, role: 'user', text: id, at, ...extra }), ids = chat => chat.messages.map(item => item.id).join(), rest = ms => new Promise(done => setTimeout(done, ms));
let count = 0; const computer = async (wait = 60) => { const directory = join(root, String(++count)), store = table(), chats = folderStore(join(directory, 'notes', 'ai', 'chats')), prompts = folderStore(join(directory, 'notes', 'ai', 'prompts')), open = () => createAiSync({ directory, wait, computer: () => ({ id: 'here', name: 'Here' }), call: store.call }); return { store, chats, prompts, open, sync: open() }; };
try {
  const base = { id: 'c', title: 'Seeds', createdAt: 1, messages: [message('m1', 1)] };
  { // The other message arrives while the own one still waits to be stored.
    const { store, chats, sync } = await computer(); chats.save(base); await sync.start(); chats.save({ ...base, messages: [...base.messages, message('mine', 2)] });
    store.arrive('chat/c', { ...base, messages: [...base.messages, message('theirs', 3)] }); await sync.take(); assert.equal(ids(chats.get('c')), 'm1,mine', 'the own message is not overwritten'); await rest(120);
    assert.equal(ids(chats.get('c')), 'm1,mine,theirs'); assert.equal(ids(store.now.get('chat/c')), 'm1,mine,theirs'); sync.close();
  }
  { // It arrives while the own one is on its way, and another own one is written meanwhile.
    const { store, chats, sync } = await computer(); chats.save(base); await sync.start(); store.slow = 50; chats.save({ ...base, messages: [...base.messages, message('mine', 2)] }); store.arrive('chat/c', { ...base, title: 'Beans', messages: [...base.messages, message('theirs', 3)] });
    const flushed = sync.flush(); await rest(15); chats.save({ ...chats.get('c'), messages: [...chats.get('c').messages, message('later', 4)] }); await flushed; await sync.flush(); await rest(60); await sync.take();
    assert.equal(ids(chats.get('c')), 'm1,mine,theirs,later'); assert.equal(ids(store.now.get('chat/c')), 'm1,mine,theirs,later'); assert.equal(chats.get('c').title, 'Beans'); sync.close();
  }
  { // While an answer is being written; what stays here stays.
    const { store, chats, sync } = await computer(); chats.save({ ...base, unread: true, messages: [message('m1', 1, { changes: ['undo'] })] }); await sync.start(); chats.save({ ...chats.get('c'), messages: [...chats.get('c').messages, message('answer', 2, { status: 'running' })] });
    store.arrive('chat/c', { ...base, messages: [...base.messages, message('theirs', 3)] }); await sync.take(); assert.equal(ids(chats.get('c')), 'm1,answer'); chats.save({ ...chats.get('c'), messages: chats.get('c').messages.map(item => item.id === 'answer' ? { ...item, status: 'done' } : item) }); await rest(120);
    assert.equal(ids(chats.get('c')), 'm1,answer,theirs'); assert.deepEqual(chats.get('c').messages[0].changes, ['undo']); assert.equal(chats.get('c').unread, true); assert.equal(store.now.get('chat/c').messages[0].changes, undefined); sync.close();
  }
  { // Closed before it was stored, and the other computer went on: after the restart both are there, and what was removed there stays removed.
    const { store, chats, prompts, open, sync } = await computer(10_000); chats.save({ ...base, messages: [message('m1', 1), message('old', 2)] }); prompts.save({ id: 'gone', name: 'Gone', prompt: 'x' }); prompts.save({ id: 'edited', name: 'Edited', prompt: 'x' }); await sync.start(); chats.save({ ...chats.get('c'), messages: [...chats.get('c').messages, message('mine', 3)] }); prompts.save({ id: 'edited', name: 'Edited', prompt: 'mine' }); sync.close();
    store.arrive('chat/c', { ...base, messages: [message('m1', 1), message('theirs', 4)] }); store.arrive('prompt/gone', null); store.arrive('prompt/edited', null); store.arrive('prompt/new', { id: 'new', name: 'New', prompt: 'y' });
    const again = open(); await again.start(); assert.equal(ids(chats.get('c')), 'm1,mine,theirs'); assert.equal(prompts.get('gone'), undefined); assert.equal(prompts.get('edited').prompt, 'mine', 'an entry changed here outlives its deletion there'); assert.equal(prompts.get('new').prompt, 'y'); again.close();
  }
  { // Different fields of one skill, changed on both.
    const { store, prompts, sync } = await computer(); prompts.save({ id: 's', name: 'Shorten', prompt: 'Short', updatedAt: 1 }); await sync.start(); prompts.save({ id: 's', name: 'Shorten', prompt: 'Shorter', updatedAt: 5 }); store.arrive('prompt/s', { id: 's', name: 'Trim', prompt: 'Short', updatedAt: 6 }); await sync.take(); await rest(120);
    assert.deepEqual(prompts.get('s'), { id: 's', name: 'Trim', prompt: 'Shorter', updatedAt: 6 }); assert.deepEqual(store.now.get('prompt/s'), prompts.get('s')); sync.close();
  }
  console.log('SYNC_AI_OK: messages of both in the same moment, on the way, during an answer, after a restart; fields of both; deletions');
} finally { rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
