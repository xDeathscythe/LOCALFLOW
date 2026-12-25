// The clock of the notes: reminders, daily backup, emptying the Trash, search index and text of PDF files. Also the
// events of the connected Google calendar (read from the local cache of the account service) and windows for single pages.
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { resolveAsset } = require('../asset-path.cjs');

const timed = value => value?.dateTime || value?.date;
exports.createWorkspaceHost = context => {
  const { directory, native, notify, getNotes, report } = context, root = path.join(directory, 'notes'); let running = false, checked = 0, timer, reading = false, shown = -1, last = '';
  const deliver = async (items, unread) => {
    if (unread !== shown) { shown = unread; void native('notes-badge', unread).catch(() => {}); }
    if (!items.length) return; notify('notes-inbox', { items, unread });
    const notes = await getNotes(), { settings } = await notes.call('workspaceRead', {}); if (settings.notifications === false) return; items = items.filter(item => !settings.quietKinds?.includes(item.kind || 'update')); if (!items.length) return;
    for (const item of items.slice(0, 5)) await native('notes-notify', { title: item.title, body: item.text || '', pageId: item.pageId }).catch(() => {});
    if (items.length > 5) await native('notes-notify', { title: 'LocalFlow', body: `${items.length - 5} more in your inbox` }).catch(() => {});
  };
  const add = async value => { const result = await (await getNotes()).call('inboxAdd', value); await deliver([{ ...value, id: result.id }], result.unread); return result; };
  context.inbox = add;
  async function readFiles(notes) {
    if (reading) return; const urls = await notes.call('attachmentPending', {}); if (!urls.length) return; const files = [];
    for (const url of urls) { try { const file = resolveAsset(root, url); if (fs.statSync(file).size < 100_000_000) { files.push({ url, path: file }); continue; } } catch { /* The file is gone. */ } await notes.call('attachmentStore', { url, text: '' }); }
    if (!files.length) return; reading = true; const worker = new Worker(path.join(__dirname, 'pdf-text-worker.mjs'), { workerData: { files } }), stop = setTimeout(() => void worker.terminate(), 120_000), left = new Set(urls); stop.unref?.();
    worker.on('message', ({ url, text }) => { left.delete(url); void notes.call('attachmentStore', { url, text }).catch(() => {}); }); worker.on('error', () => {});
    worker.on('exit', async () => { clearTimeout(stop); for (const url of left) await notes.call('attachmentStore', { url, text: '' }).catch(() => {}); reading = false; });
  }
  async function tick() {
    if (running) return; running = true;
    try {
      const notes = await getNotes(); for (let turn = 0; turn < 40; turn++) { const { left } = await notes.call('searchIndex', { budget: 60 }); if (!left) break; await new Promise(resolve => setTimeout(resolve, 30)); }
      const { items, unread, nextAt } = await notes.call('reminderTick', {}); await deliver(items, unread); await readFiles(notes);
      if (Date.now() - checked > 600_000) { checked = Date.now(); await notes.call('trashExpire', {}); try { const backup = await context.dailyBackup?.(); if (backup?.error) await add({ kind: 'backup', title: 'Automatic backup', text: backup.error }); } catch (error) { if (last !== error.message) { last = error.message; await add({ kind: 'backup', title: 'Automatic backup failed', text: error.message }); } } }
      schedule(nextAt);
    } catch (error) { if (!/closed|closing|stopped/i.test(error.message)) { report(error); schedule(); } } finally { running = false; }
  }
  // Every half minute, and exactly when the next reminder is due.
  const schedule = nextAt => { clearTimeout(timer); timer = setTimeout(() => void tick(), Math.max(250, Math.min(30_000, (nextAt || Infinity) - Date.now()))); timer.unref?.(); };
  if (!process.env.LOCALFLOW_TEST_NO_WARMUP || process.env.LOCALFLOW_TEST_NOTES_CLOCK) { timer = setTimeout(() => void tick(), process.env.LOCALFLOW_TEST_NOTES_CLOCK ? 200 : 6000); timer.unref?.(); }

  return {
    /** Saves and looks at the clock at once, so that a reminder in a few seconds is not late. */
    async reminderSave(value) { const result = await (await getNotes()).call('reminderSave', value); if (!process.env.LOCALFLOW_TEST_NO_WARMUP || process.env.LOCALFLOW_TEST_NOTES_CLOCK) void tick(); return result; },
    async inboxAdd(value) { return add(value); },
    async calendarGoogle({ from, to }) {
      let data; try { data = JSON.parse(fs.readFileSync(path.join(directory, 'account', 'calendar.json'), 'utf8')); } catch { return { connected: false, calendars: [], entries: [] }; }
      if (!data.ownerId || !data.enabled) return { connected: false, calendars: [], entries: [] }; const first = Date.parse(`${from}T00:00`), end = Date.parse(`${to}T23:59:59`), entries = [];
      const calendars = (data.calendars || []).filter(calendar => data.selected.includes(calendar.id)).map(calendar => ({ id: calendar.id, label: calendar.summaryOverride || calendar.summary || calendar.id, color: calendar.backgroundColor }));
      for (const calendar of calendars) for (const event of data.entries?.[calendar.id]?.items || []) {
        const start = timed(event.start), finish = timed(event.end); if (!start || event.status === 'cancelled') continue; const allDay = !event.start.dateTime, starts = Date.parse(allDay ? `${start}T00:00` : start), stops = finish ? Date.parse(allDay ? `${finish}T00:00` : finish) : starts; if (starts > end || stops < first) continue;
        // Google names the day after the last one as the end of an all-day event.
        const lastDay = allDay && finish ? new Date(stops - 43_200_000) : null, pad = value => String(value).padStart(2, '0');
        entries.push({ kind: 'event', id: `${calendar.id}:${event.id}`, title: event.summary || 'Busy', start, end: lastDay ? `${lastDay.getFullYear()}-${pad(lastDay.getMonth() + 1)}-${pad(lastDay.getDate())}` : finish || null, allDay, color: calendar.color || 'gray', editable: false, location: event.location, link: event.hangoutLink || event.htmlLink, calendar: calendar.id, ...(event.attendees?.some(person => person.self && person.responseStatus === 'declined') ? { declined: true } : {}) });
      }
      return { connected: true, calendars, entries };
    },
    async pageWindow({ id }) { if (typeof id !== 'string' || !/^[\w-]{1,100}([?#][\w=#-]{1,200})?$/.test(id)) throw new Error('Invalid page.'); const [reference] = [id.split(/[?#]/)[0]], title = (await (await getNotes()).call('exportTitles', { ids: [reference] }))[reference]; if (title === undefined) throw new Error('This page is no longer here.'); await native('notes-window', { id, title }); return true; },
  };
};
