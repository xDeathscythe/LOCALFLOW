import { randomUUID } from 'node:crypto';
import { basename, join } from 'node:path';
import { createFolderStore } from './store.mjs';
import { runAssistant } from './assistant.mjs';
import { createNotesAccess, undoChanges } from './access.mjs';
import { readAttachment } from './files.mjs';

const MODES = ['ask', 'plan', 'research'], MAX_CONTEXT = 120_000;
const clip = (text, length) => text.length > length ? `${text.slice(0, length)}\n[… cut]` : text;
const titleOf = text => { const line = text.replace(/\s+/g, ' ').trim(); return line.length > 60 ? `${Array.from(line).slice(0, 59).join('')}…` : line || 'New chat'; };

const cell = value => String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
/** The values of a chart as a Markdown table, for pages and files. */
export function chartTable(chart) {
  const { data, settings, title } = chart, series = data.series || []; if (settings.type === 'number') return `**${cell(title)}:** ${data.total ?? '–'}`;
  const head = [chart.properties.find(property => property.id === settings.x?.property)?.name || 'Group', ...series.map(item => item.label || 'No value'), series.length ? 'Total' : 'Value'];
  return `**${cell(title)}**\n\n| ${head.map(cell).join(' | ')} |\n|${head.map(() => ' --- |').join('')}\n${data.points.map(point => `| ${[point.label || 'No value', ...series.map(item => point.series?.find(value => value.key === item.key)?.value ?? 0), point.value ?? '–'].map(cell).join(' | ')} |`).join('\n')}`;
}

export function createChats({ directory, client, notes: getNotes, emit, settings, memory, calendar, saveImage, external, handOver = () => null }) {
  const store = createFolderStore(join(directory, 'chats')), live = new Map();
  for (const chat of store.all()) if (chat.messages.some(message => message.status === 'running')) store.save({ ...chat, messages: chat.messages.map(message => message.status === 'running' ? { ...message, status: 'failed', error: 'LocalFlow closed before the answer was finished.' } : message) });
  const summary = ({ messages, ...chat }) => ({ ...chat, count: messages.length, running: live.has(chat.id) });
  const publish = chat => emit({ type: 'chat', chat: summary(chat) });
  const publicMessage = message => ({ ...message, changes: message.changes?.map(({ id, label, pageId }) => ({ id, label, pageId })) });
  const send = (chat, message) => emit({ type: 'message', chatId: chat.id, message: publicMessage(message) });

  async function context(notes, value) {
    const parts = [], used = [], images = [], access = createNotesAccess({ notes, calendar });
    const add = async (id, label) => {
      try {
        const tree = (await notes.list()).items, find = nodes => { for (const node of nodes) { if (node.id === id) return node; const inside = find(node.children || []); if (inside) return inside; } };
        const node = find(tree); if (!node) return;
        // A database comes with its properties, views and first rows; the tools read the rest.
        const text = node.kind === 'note' ? (await notes.read(id)).content : node.kind === 'database' ? JSON.stringify({ ...await access.read({ id }), firstRows: (await access.query({ id, limit: 30 })).rows.map(({ pageId, title, properties }) => ({ pageId, title, properties })) }) : JSON.stringify(await access.read({ id }));
        parts.push(`<${label} id="${id}" title=${JSON.stringify(node.label)} kind="${node.kind === 'note' ? 'page' : node.kind}">\n${clip(text, MAX_CONTEXT / 2)}\n</${label}>`); used.push({ id, title: node.label, kind: label === 'open_page' ? 'open' : 'page' });
      } catch { /* A page deleted in the meantime is left out. */ }
    };
    if (value.pageId) await add(value.pageId, 'open_page');
    for (const id of (value.pageIds || []).slice(0, 20)) if (id !== value.pageId) await add(id, 'chosen_page');
    if (value.selection?.trim()) { parts.push(`<selected_text>\n${clip(value.selection, MAX_CONTEXT / 2)}\n</selected_text>`); used.push({ title: titleOf(value.selection), kind: 'selection' }); }
    for (const name of (value.people || []).slice(0, 10)) { parts.push(`<person name=${JSON.stringify(name)}>\n${clip(JSON.stringify(await access.people({ name })), 20_000)}\n</person>`); used.push({ title: name, kind: 'person' }); }
    for (const { from, to = from, label } of (value.dates || []).slice(0, 5)) { parts.push(`<days from="${from}" to="${to}">\n${clip(JSON.stringify(await access.agenda({ from, to })), 30_000)}\n</days>`); used.push({ title: label || (to === from ? from : `${from} – ${to}`), kind: 'date' }); }
    for (const file of (value.files || []).slice(0, 10)) {
      const attachment = await readAttachment(file);
      if (attachment.kind === 'image') images.push({ title: attachment.name, url: attachment.url }); else parts.push(`<attached_file name=${JSON.stringify(attachment.name)}>\n${attachment.text}\n</attached_file>`);
      used.push({ title: attachment.name, kind: 'file' });
    }
    return { parts, used, images };
  }
  const transcript = messages => {
    let left = 60_000; const lines = [];
    for (const message of [...messages].reverse()) { const text = `${message.role === 'user' ? 'User' : 'Assistant'}: ${clip(message.text || (message.error ? '(no answer)' : ''), 12_000)}`; if ((left -= text.length) < 0) { lines.push('[Earlier messages left out]'); break; } lines.push(text); }
    return lines.reverse().join('\n\n');
  };

  async function answer(chat, question, value) {
    const controller = new AbortController(), run = { controller, approvals: new Map() }; live.set(chat.id, run);
    const reply = { id: randomUUID(), role: 'assistant', text: '', at: Date.now(), status: 'running', steps: [], ...(value.mode !== 'ask' ? { mode: value.mode } : {}) };
    const earlier = chat.messages.slice(0, chat.messages.indexOf(question)); chat.messages.push(reply); store.save(chat); send(chat, reply); publish(chat);
    let timer; const deltas = () => { timer = undefined; emit({ type: 'delta', chatId: chat.id, messageId: reply.id, text: reply.text }); };
    let item;
    try {
      const workspace = await getNotes(), notes = value.phone && workspace.main ? workspace.main : workspace, options = settings(), prepared = await context(notes, value);
      question.context = prepared.used; send(chat, question);
      const approve = (value.approval || options.approval) === 'auto' || chat.allowAll ? undefined : (request, abort) => new Promise(resolve => {
        if (chat.allowAll) return resolve(true);
        const id = randomUUID(), finish = allowed => { if (!run.approvals.delete(id)) return; abort?.removeEventListener('abort', decline); emit({ type: 'approval-resolved', chatId: chat.id, id }); resolve(allowed); }, decline = () => finish(false);
        run.approvals.set(id, { id, ...request, finish }); abort?.addEventListener('abort', decline, { once: true });
        emit({ type: 'approval', chatId: chat.id, approval: { id, ...request } });
      });
      // Sites and connector tools are asked for one by one, also when notes may be changed freely.
      const ask = (request, key, abort) => chat.allowed?.includes(key) ? true : new Promise(resolve => {
        const id = randomUUID(), finish = allowed => { if (!run.approvals.delete(id)) return; abort?.removeEventListener('abort', decline); emit({ type: 'approval-resolved', chatId: chat.id, id }); if (allowed === 'all') chat.allowed = [...new Set([...(chat.allowed || []), key])]; resolve(Boolean(allowed)); }, decline = () => finish(false);
        run.approvals.set(id, { id, key, ...request, finish }); abort?.addEventListener('abort', decline, { once: true }); emit({ type: 'approval', chatId: chat.id, approval: { id, key, ...request } });
      });
      const helper = value.write === false ? null : handOver({ count: 0 }), outside = external && (value.browser || value.connectors?.length) ? external.tools({ connectors: value.connectors, browser: value.browser, session: chat.id, ask }) : [];
      const extra = [...outside, ...(helper ? [{ ...helper, async execute(args, abort) { if (approve && !await approve({ tool: helper.name, title: helper.title(args), lines: ['The agent works with its own rights and pages.'], after: args.task }, abort)) throw new Error('The user declined this.'); return helper.execute(args, abort); } }] : [])];
      const result = await runAssistant({ extra, calendar, saveImage,
        client, notes, write: value.write !== false, author: options.name || 'AI', mode: value.mode, web: value.web, model: value.model, effort: value.effort, images: prepared.images, approve, signal: controller.signal,
        instructions: await options.fullInstructions(), memory: options.memory ? await memory() : '',
        input: [earlier.length ? `<conversation>\n${transcript(earlier)}\n</conversation>` : '', ...prepared.parts, `<request>\n${question.prompt || question.text}\n</request>`].filter(Boolean).join('\n\n'),
        onDelta: (text, id) => { if (item && item !== id && reply.text) reply.text += '\n\n'; item = id; reply.text += text; timer ||= setTimeout(deltas, 60); },
        onStep: step => { const index = reply.steps.findIndex(value => value.id === step.id); if (index < 0) reply.steps.push(step); else reply.steps[index] = step; if (reply.steps.length > 200) reply.steps.shift(); emit({ type: 'step', chatId: chat.id, messageId: reply.id, step }); },
      });
      Object.assign(reply, { text: result.text, sources: result.sources, changes: result.journal, ...(result.charts.length ? { charts: result.charts } : {}), status: 'done' });
    } catch (error) { Object.assign(reply, { status: controller.signal.aborted ? 'stopped' : 'failed', error: controller.signal.aborted ? undefined : error.message, changes: error.journal }); }
    clearTimeout(timer); live.delete(chat.id); reply.endedAt = Date.now(); chat.updatedAt = Date.now(); chat.unread = true;
    if (store.get(chat.id)) { store.save(chat); send(chat, reply); publish(chat); }
  }
  const idle = id => { if (live.has(id)) throw new Error('Wait for the answer, or stop it first.'); };
  const check = value => {
    if (typeof value.text !== 'string' || !value.text.trim() || value.text.length > 100_000) throw new Error('Write a message of 1–100000 characters.');
    if (!MODES.includes(value.mode || 'ask')) throw new Error('Unknown mode.');
    return { ...value, mode: value.mode || 'ask' };
  };
  const start = (chat, question, value) => { void answer(chat, question, value); return { chatId: chat.id }; };
  return {
    list: ({ search = '' } = {}) => { const words = search.toLocaleLowerCase().split(/\s+/).filter(Boolean); return store.all().filter(chat => words.every(word => chat.title.toLocaleLowerCase().includes(word) || chat.messages.some(message => message.text?.toLocaleLowerCase().includes(word)))).sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt).map(summary); },
    read: ({ id }) => { const chat = store.find(id, 'Chat'); if (chat.unread) { chat.unread = false; store.save(chat); publish(chat); } return { ...summary(chat), messages: chat.messages.map(publicMessage), approvals: [...(live.get(id)?.approvals.values() || [])].map(({ finish, ...approval }) => approval) }; },
    send(input) {
      const value = check(input); settings().assertEnabled(); if (input.chatId) idle(input.chatId);
      const chat = input.chatId ? store.find(input.chatId, 'Chat') : { id: randomUUID(), title: titleOf(value.text), createdAt: Date.now(), messages: [] };
      const question = { id: randomUUID(), role: 'user', text: value.text, ...(value.prompt ? { prompt: value.prompt } : {}), at: Date.now(), request: { mode: value.mode, web: Boolean(value.web), pageId: value.pageId, pageIds: value.pageIds, people: value.people, dates: value.dates, connectors: value.connectors, browser: value.browser, selection: value.selection, files: value.files, model: value.model, effort: value.effort, approval: value.approval, write: value.write } };
      chat.messages.push(question); chat.updatedAt = Date.now(); store.save(chat); send(chat, question); return start(chat, question, value);
    },
    /** Answers a question again, or an edited one; later messages are dropped. */
    retry({ chatId, messageId, text }) {
      settings().assertEnabled(); idle(chatId); const chat = store.find(chatId, 'Chat'); let index = chat.messages.findIndex(message => message.id === messageId);
      while (index >= 0 && chat.messages[index].role !== 'user') index--; if (index < 0) throw new Error('Message not found.');
      if (chat.messages.slice(index + 1).some(message => message.changes?.length && !message.undone)) throw new Error('Undo the changes of the later answers first, or ask in a new message.');
      const question = chat.messages[index]; if (text) { question.text = check({ text }).text; delete question.prompt; }
      chat.messages = chat.messages.slice(0, index + 1); store.save(chat); emit({ type: 'reload', chatId }); return start(chat, question, question.request);
    },
    stop: ({ chatId }) => { const run = live.get(chatId); if (!run) return false; for (const approval of [...run.approvals.values()]) approval.finish(false); run.controller.abort(); return true; },
    /** allow: true, false, or 'all' for the rest of this chat */
    approve({ chatId, id, allow }) { const approval = live.get(chatId)?.approvals.get(id); if (!approval) throw new Error('This request is no longer open.'); if (approval.key) approval.finish(allow === 'all' ? 'all' : allow === true); else if (allow === 'all') { const chat = store.find(chatId, 'Chat'); chat.allowAll = true; store.save(chat); for (const other of [...live.get(chatId).approvals.values()]) if (!other.key) other.finish(true); } else approval.finish(allow === true); return true; },
    async undo({ chatId, messageId }) {
      idle(chatId); const chat = store.find(chatId, 'Chat'), message = chat.messages.find(item => item.id === messageId);
      if (!message?.changes?.length || message.undone) throw new Error('There is nothing to undo.');
      await undoChanges(await getNotes(), message.changes); message.undone = true; store.save(chat); send(chat, message); return true;
    },
    feedback({ chatId, messageId, rating }) { const chat = store.find(chatId, 'Chat'), message = chat.messages.find(item => item.id === messageId); if (!message || ![1, -1, 0].includes(rating)) throw new Error('Invalid rating.'); message.rating = rating || undefined; store.save(chat); send(chat, message); return true; },
    change({ id, title, pinned, icon, unread, allowAll }) {
      const chat = store.find(id, 'Chat');
      if (title !== undefined) { if (typeof title !== 'string' || !title.trim() || title.length > 200) throw new Error('Enter a name of 1–200 characters.'); chat.title = title.trim(); }
      if (icon !== undefined) chat.icon = String(icon).slice(0, 200) || undefined;
      if (pinned !== undefined) chat.pinned = Boolean(pinned); if (unread !== undefined) chat.unread = Boolean(unread); if (allowAll !== undefined) chat.allowAll = Boolean(allowAll);
      store.save(chat); publish(chat); return summary(chat);
    },
    /** The whole talk as a page: questions as headings, answers below, charts as tables. */
    async page({ id, parentId }) {
      const chat = store.find(id, 'Chat'), notes = await getNotes(), parts = [];
      for (const message of chat.messages) { if (message.role === 'user') { const [first, ...rest] = message.text.trim().split('\n'); parts.push(`## ${first.slice(0, 300)}${rest.length || first.length > 300 ? `\n\n${message.text.trim()}` : ''}`); } else if (message.text) parts.push([message.text, ...(message.charts || []).map(chartTable), message.sources?.length ? `Sources: ${message.sources.map(source => `[${source.title.replace(/[[\]\\]/g, '\\$&')}](localflow-note://${source.id})`).join(', ')}` : ''].filter(Boolean).join('\n\n')); }
      const access = createNotesAccess({ notes, write: true, author: settings().name || 'AI' }); return access.create({ title: chat.title, markdown: parts.join('\n\n'), parentId });
    },
    remove({ id }) { store.find(id, 'Chat'); void external?.closeSession(id).catch(() => {}); live.get(id)?.controller.abort(); live.delete(id); store.remove(id); emit({ type: 'chat-removed', chatId: id }); return true; },
    fileName: file => basename(file),
    close: () => { for (const run of live.values()) run.controller.abort(); },
  };
}
