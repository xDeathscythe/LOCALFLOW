import { linkError } from './errors.mjs';

// A paired phone may ask questions, never supply tool permissions, file paths or model settings.
export function activityOperations(notes, ai) {
  const chat = async () => {
    if (!ai) throw linkError('unknown', 'Update LocalFlow on the computer to use AI chats.');
    return ai;
  };
  const summary = ({ id, title, running }) => ({ id, title, running });
  return {
    async 'notes.activity'() {
      const { items } = await notes.call('inboxList', { filter: 'all', limit: 1000 });
      const reminders = await notes.call('reminderList', { from: Date.now(), limit: 500 });
      return { items, reminders };
    },
    'notes.inbox'({ id, action, until }) {
      if (!Number.isSafeInteger(id) || id < 1) throw linkError('invalid', 'Choose an inbox item.');
      const ids = [id];
      if (action === 'read' || action === 'unread') return notes.call('inboxRead', { ids, read: action === 'read' });
      if (action === 'archive' || action === 'restore') return notes.call('inboxArchive', { ids, archived: action === 'archive' });
      if (action === 'later' && Number.isSafeInteger(until)) return notes.call('inboxSnooze', { ids, until });
      throw linkError('invalid', 'Choose an inbox action.');
    },
    async 'notes.comments'({ pageId }) {
      const { threads } = await notes.call('commentsList', { pageId });
      return threads.filter(thread => !thread.resolved).flatMap(({ comments }) => comments.map(({ id, by, text }) => ({ id, by, text })));
    },
    'notes.comment'({ pageId, id, text }) {
      return notes.call('commentCreate', { pageId, id, text });
    },
    async 'notes.chats'() {
      const host = await chat();
      return { enabled: (await host.aiSettings()).enabled, chats: (await host.aiChatList()).map(summary) };
    },
    async 'notes.chat'({ id }) {
      const value = await (await chat()).aiChatRead({ id });
      return { ...summary(value), messages: value.messages.map(({ id, role, text, status, error }) => ({ id, role, text, status, error })) };
    },
    async 'notes.ask'({ chatId, text }) {
      if (chatId !== undefined && typeof chatId !== 'string') throw linkError('invalid', 'Choose a chat.');
      return (await chat()).aiChatSend({ chatId, text, mode: 'ask', write: false, web: false, phone: true });
    },
  };
}
