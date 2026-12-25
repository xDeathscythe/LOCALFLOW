// What happened to a page: written, renamed, moved, commented, restored. Loaded last, so that it sees the methods of all
// other areas; it only adds lines and never changes what they do.

const PAUSE = 30 * 60_000, KEEP = 500;
export const createActivity = context => {
  const { storage, methods, find, parentOf } = context, db = storage.db;
  db.exec(`CREATE TABLE IF NOT EXISTS page_activity(id INTEGER PRIMARY KEY,page TEXT NOT NULL,at INTEGER NOT NULL,since INTEGER NOT NULL,kind TEXT NOT NULL,detail TEXT,actor TEXT,count INTEGER NOT NULL DEFAULT 1);
    CREATE INDEX IF NOT EXISTS page_activity_page ON page_activity(page,at); CREATE INDEX IF NOT EXISTS page_activity_at ON page_activity(at);`);
  const last = db.prepare('SELECT * FROM page_activity WHERE page=? ORDER BY id DESC LIMIT 1'), add = db.prepare('INSERT INTO page_activity(page,at,since,kind,detail,actor) VALUES(?,?,?,?,?,?)'), again = db.prepare('UPDATE page_activity SET at=?,count=count+1,detail=? WHERE id=?'), trim = db.prepare('DELETE FROM page_activity WHERE page=? AND id<=(SELECT id FROM page_activity WHERE page=? ORDER BY id DESC LIMIT 1 OFFSET ?)');
  let actor = null, quiet = 0; const place = id => parentOf(id)?.label || null;
  /** Writing for a while is one line; so are several values of one row. */
  function note(page, kind, detail = {}, joined = false) {
    if (quiet || !page) return; const now = Date.now(), before = last.get(page), same = joined && before?.kind === kind && before.actor === actor && now - before.at < PAUSE;
    if (same) { const old = JSON.parse(before.detail || '{}'), names = [...new Set([...(old.names || []), ...(detail.names || [])])].slice(0, 20); again.run(now, JSON.stringify({ ...old, ...detail, ...(names.length ? { names } : {}) }), before.id); return; }
    add.run(page, now, now, kind, JSON.stringify(detail), actor); trim.run(page, page, KEEP);
  }
  const silent = work => { quiet++; try { return work(); } finally { quiet--; } };
  const wrap = (name, around) => { const original = methods[name]; if (original) methods[name] = function (...args) { return around(() => original.apply(this, args), ...args); }; };
  wrap('create', (run, value) => { const made = run(); note(made.id, 'created', { to: value.parentId ? find(value.parentId)?.label : null }); return made; });
  wrap('save', (run, value) => {
    const old = find(value.id), label = old?.label, look = JSON.stringify(old?.presentation || {}), locked = Boolean(old?.presentation?.locked), revision = value.revision, saved = run(); if (saved.revision === revision) return saved;
    if (label !== saved.label) note(value.id, 'renamed', { from: label, to: saved.label }); const nowLocked = Boolean(saved.presentation?.locked);
    if (locked !== nowLocked) note(value.id, nowLocked ? 'locked' : 'unlocked'); else if (label === saved.label) note(value.id, look === JSON.stringify(saved.presentation || {}) ? 'edited' : 'look', {}, true); return saved;
  });
  wrap('rename', (run, { id, label }) => { const before = find(id)?.label, result = run(); if (before !== label.trim()) note(id, 'renamed', { from: before, to: label.trim() }); return result; });
  wrap('move', (run, { id }) => { const from = parentOf(id), label = place(id), result = run(); if (parentOf(id)?.id !== from?.id) note(id, 'moved', { from: label, to: place(id) }); return result; });
  wrap('remove', (run, id) => { const from = place(id), result = run(); note(id, 'trashed', { from }); return result; });
  wrap('restore', (run, id) => { const result = run(); note(id, 'returned', { to: place(id) }); return result; });
  wrap('duplicate', (run, { id }) => { const made = silent(run); note(made.id, 'duplicated', { from: find(id)?.label }); return made; });
  for (const name of ['restoreVersion', 'versionRestore']) wrap(name, (run, { id, revision }) => { const version = methods.versionRead ? methods.versionRead({ id, revision }) : null, result = silent(run); note(id, 'restored', { version: version?.updatedAt, name: version?.name }); return result; });
  wrap('pagesMerge', (run, { id, from }) => { const label = find(from)?.label, result = silent(run); note(id, 'merged', { from: label }); return result; });
  wrap('pageArchive', (run, { id, archived }) => { const result = run(); note(id, archived ? 'archived' : 'unarchived'); return result; });
  wrap('pageLock', (run, { id, locked }) => { const result = run(); note(id, locked ? 'locked' : 'unlocked'); return result; });
  wrap('pagesLook', (run, { ids }) => { const result = run(); for (const id of ids) if (find(id)) note(id, 'look', {}, true); return result; });
  wrap('commentsSave', (run, value) => {
    const before = methods.commentsList({ pageId: value.pageId }).threads.find(thread => thread.id === value.thread?.id), saved = run(), text = saved.comments.at(-1)?.text.slice(0, 200), detail = { thread: saved.id, text, blockId: saved.blockId };
    if (!before) note(value.pageId, 'commented', detail); else if (!before.resolved && saved.resolved) note(value.pageId, 'resolved', detail); else if (before.resolved && !saved.resolved) note(value.pageId, 'reopened', detail); else if (saved.comments.length > before.comments.length) note(value.pageId, 'replied', detail); return saved;
  });
  wrap('commentsRemove', (run, value) => { const result = run(); note(value.pageId, 'uncommented'); return result; });
  wrap('databasePatch', (run, value) => {
    const result = run(); if (quiet) return result;
    for (const change of (value.rows || []).slice(0, 200)) { const row = storage.database.rows(value.id, [change.id])[0]; if (!row?.pageId || !change.values) continue; const properties = storage.database.metadata(value.id).properties, names = Object.keys(change.values).map(id => properties.find(property => property.id === id)).filter(property => property && property.type !== 'title').map(property => property.name); if (names.length) note(row.pageId, 'values', { names }, true); }
    if (value.properties || value.views) note(value.id, 'structure', {}, true); return result;
  });
  wrap('syncApply', (run, value) => { const before = actor; actor = value.deviceId === 'local-meetings' ? 'Meetings' : 'Another device'; try { return run(); } finally { actor = before; } });
  const inside = item => [item.id, ...(item.children || []).flatMap(inside)];

  return { methods: {
    /** The newest first; with `subpages` those of all pages inside too. Without a page: everything that happened. */
    pageUpdates({ id, subpages = false, before, limit = 60 } = {}) {
      const item = id && find(id); if (id && !item) throw new Error('Page not found.'); const size = Math.max(1, Math.min(300, Number(limit) || 60)), where = [...(id ? ['page IN (SELECT value FROM json_each(?))'] : []), ...(before ? ['id<?'] : [])], args = [...(id ? [JSON.stringify(subpages ? inside(item) : [id])] : []), ...(before ? [Number(before)] : [])];
      const rows = db.prepare(`SELECT * FROM page_activity ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`).all(...args, size + 1), me = context.workspace.read('settings').user.name;
      return { more: rows.length > size, items: rows.slice(0, size).flatMap(row => { const page = find(row.page); return !page && !id && row.kind !== 'trashed' ? [] : [{ id: row.id, pageId: row.page, at: row.at, since: row.since, kind: row.kind, count: row.count, by: row.actor || me || 'You', ...JSON.parse(row.detail || '{}'), page: page?.label, exists: Boolean(page), ...(page ? context.contentIndex.looks(page) : {}) }]; }) };
    },
    /** Empties this workspace; the settings stay. The host makes a backup first. */
    notesReset({ confirm }) {
      if (confirm !== 'delete all notes') throw new Error('This has to be confirmed.'); const settings = context.workspace.read('settings');
      for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND sql NOT LIKE 'CREATE VIRTUAL%'").all()) if (!/^(sqlite_|search_|remote_sync_|workspace_meta)/.test(name)) db.exec(`DELETE FROM "${name}"`);
      db.exec("DELETE FROM workspace_meta WHERE key!='migration-complete'; INSERT INTO search_dirty(id) SELECT id FROM search_pages WHERE id NOT IN (SELECT id FROM search_dirty);"); context.workspace.save('settings', settings);
      for (const key of Object.keys(context.state)) delete context.state[key]; Object.assign(context.state, { items: [], imported: true, trash: [] }); context.commit(); context.emit({ ids: ['workspace', 'inbox'], tree: true }); return { empty: true };
    },
  }, reads: ['pageUpdates'] };
};
