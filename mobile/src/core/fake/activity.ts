import { applyChange, createActivity, type Chat, type InboxItem } from '../activity';

export function sampleActivity(online: () => boolean) {
  const data = new Map<string, unknown>();
  const chats: Chat[] = [{ id: 'sample', title: 'Plans for spring', running: false, messages: [{ id: '1', role: 'user', text: 'Where are we going?' }, { id: '2', role: 'assistant', text: 'Your spring trip is to Montenegro.' }] }];
  let items: InboxItem[] = [
    { kind: 'mention', title: 'Mira mentioned you', text: 'Can you check the route to Kotor?', pageId: 'trip-0001' },
    { kind: 'reminder', title: 'Spring trip to Montenegro', text: 'Check the train timetable', pageId: 'trip-0001' },
    { kind: 'update', title: 'Import complete', text: 'Three pages were added.' },
  ].map((item, i) => ({ ...item, id: i + 1, at: Date.now() - (i + 1) * 600000, read: i === 2, archived: false }));
  const comments = new Map<string, object[]>();
  const activity = createActivity({
    online, values: { get: <T>(key: string, fallback: T) => data.get(key) as T ?? fallback, set: (key, value) => data.set(key, value) },
    resolve: id => id, newId: kind => kind + Date.now(),
    async call<T>(_: string, op: string, args: any) {
      switch (op) {
        case 'notes.inbox': items = applyChange(items, args); break;
        case 'notes.activity': return { items, reminders: [] } as T;
        case 'notes.comment': comments.set(args.pageId, [...comments.get(args.pageId) ?? [], { ...args, by: 'Me' }]); break;
        case 'notes.comments': return (comments.get(args.pageId) ?? []) as T;
        case 'notes.chats': return { chats: chats.slice(), enabled: true } as T;
        case 'notes.chat': {
          const chat = chats.find(chat => chat.id === args.id);
          if (!chat) throw new Error('Chat not found.');
          return { ...chat, messages: chat.messages.slice() } as T;
        }
        case 'notes.ask': {
          if (!args.chatId) chats.unshift({ id: String(Date.now()), title: args.text, messages: [], running: false });
          const chat = chats.find(chat => chat.id === args.chatId) ?? chats[0];
          chat.messages.push({ id: String(chat.messages.length + 1), role: 'user', text: args.text }, { id: String(chat.messages.length + 2), role: 'assistant', text: 'Your notes mention Kotor and the train to Bar.' });
          return { chatId: chat.id } as T;
        }
      }
      return null as T;
    },
  });
  activity.select('sample');
  return activity;
}
