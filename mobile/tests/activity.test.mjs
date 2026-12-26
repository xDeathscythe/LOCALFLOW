import assert from 'node:assert/strict';
import { createHost, until } from './host.mjs';
import { activityOperations } from '../../host/link/activity.mjs';
import { createChats } from '../../host/notes/ai/chats.mjs';

let chats, enabled = true, request;
const ai = {
  aiSettings: () => ({ enabled, instructions: 'private' }),
  aiChatList: () => chats.list(),
  aiChatRead: args => chats.read(args),
  aiChatSend: args => { request = args; return chats.send(args); },
};
const host = await createHost({ ai }), { notes } = host;
try {
  chats = createChats({ directory: host.directory, notes: async () => notes, emit() {},
    settings: () => ({ assertEnabled() { if (!enabled) throw Error('AI is turned off.'); }, fullInstructions: () => '' }),
    client: { async run() { return 'Mail the postcards.'; } } });
  const { id: pageId } = await notes.create({ label: 'Postcards' });
  const { id } = await notes.call('inboxAdd', { kind: 'mention', pageId, title: 'Mira', text: 'Hello' });
  const at = Date.now() + 3600000;
  await notes.call('reminderSave', { pageId, at, text: 'Mail them' });
  const { id: db } = await notes.create({ kind: 'database', label: 'Outings' });
  const { database } = await notes.databasePage({ id: db, metadataOnly: true });
  await notes.databasePatch({ id: db, revision: database.revision, properties: [...database.properties, { id: 'due', type: 'date', name: 'Due' }] });
  const { rows } = await notes.databaseAddRow({ id: db, label: 'Tickets', values: { due: { start: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10), reminder: { at: '09:00' } } } });
  const phone = host.phone('first'); await phone.start(); await phone.pair(await host.code()); await phone.settled();
  const { activity } = phone, snapshot = activity.state.get;
  await until(() => snapshot().items.some(item => item.id === id), () => JSON.stringify(snapshot()));
  assert.equal(snapshot().reminders.find(entry => entry.pageId === pageId).at, at);
  const row = snapshot().reminders.find(entry => entry.property === 'due');
  assert.equal(row?.pageId, rows[0].pageId || rows[0].id);
  assert.ok(phone.tree().byId.has(row.pageId));
  assert.equal((await activity.loadChats()).enabled, true);
  const { chatId } = await activity.ask('Any postcards?');
  assert.equal(request.write, false); assert.equal(request.web, false);
  assert.equal((await activity.loadChats()).chats[0].id, chatId);
  await until(async () => !(await activity.loadChat(chatId)).running, 'model answer');
  const answer = await activity.loadChat(chatId);
  assert.equal(answer.messages.at(-1).text, 'Mail the postcards.');
  assert.equal(answer.messages[0].text, 'Any postcards?');
  assert.ok(!('request' in answer.messages[0]));
  enabled = false;
  assert.equal((await activity.loadChats()).enabled, false);
  await assert.rejects(activity.ask('Again'), /turned off/);
  phone.cut(); await until(() => phone.store.link.get().phase === 'offline', 'offline');
  await assert.rejects(activity.ask('Again'), /not reachable/);
  activity.change({ id, action: 'read' }); activity.change({ id, action: 'archive' });
  activity.comment(pageId, 'From the train');
  assert.ok(snapshot().items.find(item => item.id === id).archived);
  assert.equal(activity.comments(pageId)[0].text, 'From the train');
  await phone.quit();
  const next = host.phone('first'); await next.start(); await next.settled();
  const current = next.activity;
  await until(() => !current.state.get().pending.length, () => JSON.stringify(current.state.get()));
  assert.equal(current.chat(chatId).title, 'Any postcards?');
  assert.ok((await notes.call('inboxList', { filter: 'archived' })).items.find(item => item.id === id).read);
  const thread = (await notes.call('commentsList', { pageId })).threads[0];
  assert.equal(thread.comments[0].text, 'From the train');
  thread.comments.push({ id: 'reply', text: 'On my desk' });
  await notes.call('commentsSave', { pageId, thread });
  await notes.call('commentCreate', { pageId, id: thread.id, text: 'From the train' });
  assert.equal((await current.loadComments(pageId))[1].text, 'On my desk');
  current.change({ id, action: 'restore' });
  current.change({ id, action: 'later', until: at });
  await until(async () => (await notes.call('inboxList', { filter: 'snoozed' })).items.some(item => item.id === id), 'snooze');
  await next.unpair();
  assert.equal(current.state.get().items.length, 0); assert.equal(current.chat(chatId), undefined);
  assert.throws(() => activityOperations(notes)['notes.inbox']({ id, action: 'delete' }), /Choose/);
  await assert.rejects(activityOperations(notes)['notes.chats'](), /Update/);
  console.log('Inbox, offline restart, comments, local reminders and Notes AI over the real link.');
} finally { chats?.close(); await host.close(); }
