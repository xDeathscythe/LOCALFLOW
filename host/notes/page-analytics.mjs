// Openings of a page per day and by whom, on this computer. Wraps pageVisit of the workspace, which keeps the total.
const day = (time = new Date()) => `${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, '0')}-${String(time.getDate()).padStart(2, '0')}`;
export const createPageAnalytics = context => {
  const { methods, find, storage } = context, db = storage.db, visit = methods.pageVisit;
  db.exec('CREATE TABLE IF NOT EXISTS visit_days(page TEXT NOT NULL,day TEXT NOT NULL,viewer TEXT NOT NULL,count INTEGER NOT NULL,last TEXT NOT NULL,PRIMARY KEY(page,day,viewer)) WITHOUT ROWID;');
  const viewer = () => String(context.workspace?.read('settings')?.user?.name || '').trim().slice(0, 100);
  methods.pageVisit = function (value) { const done = visit.call(this, value); if (done && context.workspace?.read('settings')?.recordViews !== false) db.prepare('INSERT INTO visit_days VALUES(?,?,?,1,?) ON CONFLICT(page,day,viewer) DO UPDATE SET count=count+1,last=excluded.last').run(value.id, day(), viewer(), new Date().toISOString()); return done; };
  for (const name of ['trashDelete', 'trashExpire']) { const before = methods[name]; if (!before) continue; methods[name] = function (value) { const result = before.call(this, value); for (const { page } of db.prepare('SELECT DISTINCT page FROM visit_days').all()) if (!find(page) && !(context.state.trash || []).some(entry => entry.item.id === page || JSON.stringify(entry.item).includes(`"id":"${page}"`))) db.prepare('DELETE FROM visit_days WHERE page=?').run(page); return result; }; }
  return { methods: {
    /** Views of the last `days` days, oldest first, days without a view included. */
    pageAnalytics({ id, days = 30 } = {}) {
      if (!find(id)) throw new Error('Page not found.'); const span = Math.max(1, Math.min(365, Math.floor(Number(days) || 30))), start = new Date(); start.setHours(12, 0, 0, 0); start.setDate(start.getDate() - span + 1);
      const rows = db.prepare('SELECT day,viewer,count,last FROM visit_days WHERE page=? ORDER BY day').all(id), total = db.prepare('SELECT count,last FROM visits WHERE page=?').get(id), byDay = new Map();
      for (const row of rows) byDay.set(row.day, (byDay.get(row.day) || 0) + row.count);
      const list = Array.from({ length: span }, (_value, at) => { const date = new Date(start); date.setDate(start.getDate() + at); const key = day(date); return { day: key, count: byDay.get(key) || 0 }; });
      const people = new Map(); for (const row of rows) { const entry = people.get(row.viewer) || { name: row.viewer, count: 0, last: '' }; entry.count += row.count; if (row.last > entry.last) entry.last = row.last; people.set(row.viewer, entry); }
      return { total: total?.count || 0, last: total?.last, since: rows[0]?.day, days: list, inRange: list.reduce((sum, entry) => sum + entry.count, 0), activeDays: list.filter(entry => entry.count).length, viewers: [...people.values()].sort((a, b) => b.count - a.count) };
    },
  }, reads: ['pageAnalytics'] };
};
