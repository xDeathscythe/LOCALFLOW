// Reminders (set on a page, or part of a date in a property or in the text) and the inbox they arrive in.
import { dayKey, nextRepeat } from './dates.mjs';

const DAY = 86_400_000;
export const createReminders = context => {
  const { storage, find, emit } = context, db = storage.db;
  db.exec(`CREATE TABLE IF NOT EXISTS reminders(id INTEGER PRIMARY KEY,page TEXT NOT NULL,block TEXT,property TEXT,at INTEGER NOT NULL,text TEXT NOT NULL,repeat TEXT,done INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS reminders_at ON reminders(done,at); CREATE TABLE IF NOT EXISTS reminders_fired(key TEXT PRIMARY KEY,at INTEGER NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,kind TEXT NOT NULL,page TEXT,block TEXT,title TEXT NOT NULL,text TEXT NOT NULL,url TEXT,read INTEGER NOT NULL DEFAULT 0,archived INTEGER NOT NULL DEFAULT 0,snooze INTEGER);
    CREATE INDEX IF NOT EXISTS inbox_at ON inbox(archived,at);`);
  const changed = () => emit({ ids: ['inbox', 'workspace'], tree: false }), visible = id => find(id) && !context.contentIndex.stateOf(id);
  const kinds = new Set(['reminder', 'mention', 'comment', 'automation', 'import', 'backup', 'update', 'verification']);
  const add = ({ kind = 'update', pageId, blockId, title, text = '', url, at = Date.now() }) => Number(db.prepare('INSERT INTO inbox(at,kind,page,block,title,text,url) VALUES(?,?,?,?,?,?,?)').run(at, kinds.has(kind) ? kind : 'update', pageId || null, blockId || null, String(title || find(pageId)?.label || 'LocalFlow').slice(0, 300), String(text).slice(0, 2000), url ? String(url).slice(0, 2000) : null).lastInsertRowid);
  const item = row => { const page = row.page && find(row.page); return { id: row.id, at: row.at, kind: row.kind, pageId: page ? row.page : undefined, blockId: row.block || undefined, title: row.title, text: row.text, url: row.url || undefined, read: Boolean(row.read), archived: Boolean(row.archived), snoozedUntil: row.snooze || undefined, ...(page ? { page: page.label, path: context.contentIndex.pathOf(row.page), ...context.contentIndex.looks(page) } : {}) }; };
  const unread = () => db.prepare('SELECT count(*) AS count FROM inbox WHERE read=0 AND archived=0 AND (snooze IS NULL OR snooze<=?)').get(Date.now()).count;
  const chosen = (value, extra = '') => value.all ? [`archived=0 ${extra}`, []] : [`id IN (SELECT value FROM json_each(?)) ${extra}`, [JSON.stringify((value.ids || []).map(Number))]];
  return { methods: {
    reminderList({ from = 0, to = Number.MAX_SAFE_INTEGER, pageId, limit = 500 } = {}) {
      context.contentIndex.work(200); const own = db.prepare('SELECT * FROM reminders WHERE done=0 AND at BETWEEN ? AND ? ORDER BY at LIMIT ?').all(from, to, limit).map(row => ({ id: row.id, pageId: row.page, blockId: row.block || undefined, property: row.property || undefined, at: row.at, text: row.text, repeat: row.repeat ? JSON.parse(row.repeat) : undefined }));
      const dated = db.prepare('SELECT * FROM page_reminders WHERE at BETWEEN ? AND ? ORDER BY at LIMIT ?').all(from, to, limit).map(row => ({ pageId: row.page, blockId: row.block || undefined, property: row.key.startsWith('property:') ? row.key.slice(9).split('#')[0] : undefined, at: row.at, text: row.text, date: row.date }));
      return [...own, ...dated].filter(entry => (!pageId || entry.pageId === pageId) && visible(entry.pageId)).sort((a, b) => a.at - b.at).slice(0, limit).map(entry => ({ ...entry, title: find(entry.pageId).label, ...context.contentIndex.looks(find(entry.pageId)) }));
    },
    reminderSave({ id, pageId, blockId, property, at, text = '', repeat }) {
      const time = typeof at === 'number' ? at : Date.parse(at); if (!Number.isFinite(time)) throw new Error('Choose a date and time for the reminder.'); if (!find(pageId)) throw new Error('Page not found.'); if (repeat && !nextRepeat(time, repeat, time)) throw new Error('Invalid repeat.');
      const values = [pageId, blockId || null, property || null, time, String(text).slice(0, 500), repeat ? JSON.stringify(repeat) : null];
      if (id) db.prepare('UPDATE reminders SET page=?,block=?,property=?,at=?,text=?,repeat=?,done=0 WHERE id=?').run(...values, id); else id = Number(db.prepare('INSERT INTO reminders(page,block,property,at,text,repeat) VALUES(?,?,?,?,?,?)').run(...values).lastInsertRowid); changed(); return { id };
    },
    reminderRemove({ id }) { db.prepare('DELETE FROM reminders WHERE id=?').run(Number(id)); changed(); return true; },
    /** Moves what is due into the inbox. Dates that passed long before LocalFlow saw them stay quiet. */
    reminderTick({ now = Date.now() } = {}) {
      context.contentIndex.work(200); const due = [];
      for (const row of db.prepare('SELECT * FROM reminders WHERE done=0 AND at<=? ORDER BY at').all(now)) { const repeat = row.repeat && nextRepeat(row.at, JSON.parse(row.repeat), now); if (repeat) db.prepare('UPDATE reminders SET at=? WHERE id=?').run(repeat, row.id); else db.prepare('UPDATE reminders SET done=1 WHERE id=?').run(row.id); if (visible(row.page)) due.push({ kind: 'reminder', pageId: row.page, blockId: row.block, title: find(row.page).label, text: row.text }); }
      for (const row of db.prepare('SELECT * FROM page_reminders WHERE at BETWEEN ? AND ? ORDER BY at').all(now - DAY, now)) { const key = `${row.page}\0${row.key}\0${row.at}`; if (db.prepare('SELECT 1 FROM reminders_fired WHERE key=?').get(key)) continue; db.prepare('INSERT INTO reminders_fired VALUES(?,?)').run(key, now); if (visible(row.page)) due.push({ kind: 'reminder', pageId: row.page, blockId: row.block, title: find(row.page).label, text: `${row.key.startsWith('property:') ? `${row.text}: ` : ''}${new Date(row.date.length === 10 ? `${row.date}T12:00` : row.date).toLocaleString(undefined, row.date.length === 10 ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' })}` }); }
      const today = dayKey(now); for (const page of context.contentIndex.all()) { const { verification } = page.presentation || {}; if (verification?.state !== 'verified' || !verification.until || verification.until.slice(0, 10) >= today) continue; const key = `verified\0${page.id}\0${verification.until}`; if (db.prepare('SELECT 1 FROM reminders_fired WHERE key=?').get(key)) continue; db.prepare('INSERT INTO reminders_fired VALUES(?,?)').run(key, now + 3650 * DAY); if (visible(page.id)) due.push({ kind: 'verification', pageId: page.id, title: page.label, text: 'The verification of this page has expired.' }); }
      db.prepare('DELETE FROM reminders_fired WHERE at<?').run(now - 3 * DAY); const woke = db.prepare('SELECT * FROM inbox WHERE snooze IS NOT NULL AND snooze<=? AND archived=0').all(now); if (woke.length) db.prepare('UPDATE inbox SET snooze=NULL,read=0,at=? WHERE snooze IS NOT NULL AND snooze<=?').run(now, now);
      const items = [...due.map(entry => ({ ...entry, id: add({ ...entry, at: now }) })), ...woke.map(item)]; if (items.length) changed();
      const next = [db.prepare('SELECT min(at) AS at FROM reminders WHERE done=0').get().at, db.prepare('SELECT min(at) AS at FROM page_reminders WHERE at>?').get(now).at, db.prepare('SELECT min(snooze) AS at FROM inbox WHERE archived=0').get().at].filter(Boolean); return { items, unread: unread(), nextAt: next.length ? Math.min(...next) : null };
    },
    inboxAdd(value) { const id = add(value); changed(); return { id, unread: unread() }; },
    inboxList({ filter = 'open', kinds: only, limit = 200 } = {}) {
      const where = { open: 'archived=0 AND (snooze IS NULL OR snooze<=$now)', unread: 'archived=0 AND read=0 AND (snooze IS NULL OR snooze<=$now)', archived: 'archived=1 AND $now>0', snoozed: 'archived=0 AND snooze>$now', all: '$now>0' }[filter]; if (!where) throw new Error('Unknown inbox filter.');
      const rows = db.prepare(`SELECT * FROM inbox WHERE ${where} ORDER BY at DESC LIMIT $limit`).all({ $now: Date.now(), $limit: Math.min(1000, limit) }); return { items: rows.map(item).filter(entry => !only?.length || only.includes(entry.kind)), unread: unread() };
    },
    inboxRead({ read = true, ...value }) { const [where, args] = chosen(value); db.prepare(`UPDATE inbox SET read=${read ? 1 : 0} WHERE ${where}`).run(...args); changed(); return { unread: unread() }; },
    inboxArchive({ archived = true, onlyRead = false, ...value }) { const [where, args] = chosen(value, onlyRead ? 'AND read=1' : ''); db.prepare(`UPDATE inbox SET archived=${archived ? 1 : 0}${archived ? ',read=1' : ''} WHERE ${where}`).run(...args); changed(); return { unread: unread() }; },
    inboxSnooze({ until, ...value }) { const time = typeof until === 'number' ? until : Date.parse(until); if (!(time > Date.now())) throw new Error('Choose a later time.'); const [where, args] = chosen(value); db.prepare(`UPDATE inbox SET snooze=? WHERE ${where}`).run(time, ...args); changed(); return { unread: unread() }; },
  }, reads: ['inboxList'] };
};
