import { createHash } from 'node:crypto';
// Version history beyond the last 20 saves: while a page is edited, one snapshot is kept every ten minutes.
// Named versions are never removed automatically.
const EVERY = 10 * 60_000, KEEP = 200, BYTES = 60_000_000;

export function createPageVersions({ storage, methods, find, assertUnlocked }) {
  const { db } = storage;
  db.exec(`CREATE TABLE IF NOT EXISTS page_checkpoints(version_id INTEGER PRIMARY KEY,page_id TEXT NOT NULL,revision TEXT NOT NULL,created INTEGER NOT NULL,name TEXT,bytes INTEGER NOT NULL,snapshot TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS page_checkpoints_page ON page_checkpoints(page_id,revision);`);
  const body = page => { const { children, path, ...snapshot } = page; return JSON.stringify(snapshot); };
  const keep = (page, name = null) => {
    const snapshot = body(page), bytes = Buffer.byteLength(snapshot);
    if (bytes > BYTES / 4) return;
    db.prepare('INSERT INTO page_checkpoints(page_id,revision,created,name,bytes,snapshot) VALUES(?,?,?,?,?,?) ON CONFLICT(page_id,revision) DO UPDATE SET name=coalesce(excluded.name,name)').run(page.id, page.revision, Date.parse(page.updatedAt) || Date.now(), name, bytes, snapshot);
    let total = 0;
    db.prepare('SELECT version_id,bytes FROM page_checkpoints WHERE page_id=? AND name IS NULL ORDER BY created DESC').all(page.id).forEach((row, index) => { total += row.bytes; if (index >= KEEP || total > BYTES) db.prepare('DELETE FROM page_checkpoints WHERE version_id=?').run(row.version_id); });
  };
  const save = methods.save;
  methods.save = function (value) {
    const last = db.prepare('SELECT created FROM page_checkpoints WHERE page_id=? ORDER BY created DESC LIMIT 1').get(value.id);
    const before = !last || Date.now() - last.created > EVERY ? methods.read(value.id) : null;
    let result; try { result = save.call(methods, value); } catch (error) { if (/changed elsewhere/.test(error?.message)) error.afterRollback = () => keepRefused(value); throw error; }
    // An empty new page is no version worth keeping.
    if (before && result.revision !== before.revision && (before.content.trim() || before.html)) keep(before);
    return result;
  };
  // A save that another editor overtook is refused; its text stays as a named version, one per page state it began
  // from, so that closing the editor, reloading or quitting never loses it. Named versions are never removed automatically.
  const keepRefused = value => {
    const current = methods.read(value.id), document = value.document || null, html = value.html || null;
    if (typeof value.content !== 'string' || (value.content === current.content && JSON.stringify(document) === JSON.stringify(current.document || null) && (document || html === (current.html || null)))) return;
    const revision = `unsaved-${createHash('sha256').update(String(value.revision)).digest('hex').slice(0, 24)}`, now = new Date().toISOString();
    const snapshot = JSON.stringify({ id: value.id, kind: 'note', label: typeof value.label === 'string' && value.label.trim() ? value.label.trim().slice(0, 300) : current.label, content: value.content.slice(0, 2_000_000), document, html, presentation: current.presentation, updatedAt: now, revision }), bytes = Buffer.byteLength(snapshot);
    if (bytes > BYTES / 4) return;
    db.prepare('INSERT INTO page_checkpoints(page_id,revision,created,name,bytes,snapshot) VALUES(?,?,?,?,?,?) ON CONFLICT(page_id,revision) DO UPDATE SET created=excluded.created,bytes=excluded.bytes,snapshot=excluded.snapshot').run(value.id, revision, Date.now(), `Unsaved draft, changed elsewhere ${now.slice(0, 16).replace('T', ' ')}`, bytes, snapshot);
  };
  const all = id => {
    const found = new Map();
    for (const row of db.prepare('SELECT snapshot,name FROM page_checkpoints WHERE page_id=?').all(id)) { const page = JSON.parse(row.snapshot); found.set(page.revision, { ...page, name: row.name || undefined }); }
    for (const page of storage.history(id)) if (!found.has(page.revision)) found.set(page.revision, page);
    return found;
  };
  const one = ({ id, revision }) => {
    const row = db.prepare('SELECT snapshot,name FROM page_checkpoints WHERE page_id=? AND revision=?').get(id, revision);
    const page = row ? { ...JSON.parse(row.snapshot), name: row.name || undefined } : storage.history(id).find(value => value.revision === revision);
    if (!page) throw new Error('Page version not found.');
    return page;
  };
  // Inline databases have their own history: a page version takes them back to the newest database version of that time.
  const inline = (id, page) => {
    const text = `${JSON.stringify(page.document || '')}${page.content || ''}${page.html || ''}`, at = Date.parse(page.updatedAt) || 0;
    return (find(id)?.children || []).filter(child => child.kind === 'database' && text.includes(child.id)).map(child => {
      let then = null, newest = null; try { then = db.prepare('SELECT max(version) AS version FROM database_versions WHERE database_id=? AND created<=?').get(child.id, at).version; newest = db.prepare('SELECT max(version) AS version FROM database_versions WHERE database_id=?').get(child.id).version; } catch { /* Without history nothing can go back. */ }
      const changed = then !== null && newest !== null && newest > then;
      return { id: child.id, label: child.label || 'Database', version: changed ? then : undefined, changed, kept: then !== null || newest === null };
    });
  };
  return {
    reads: ['versionList', 'versionRead', 'versionDatabases'],
    methods: {
      versionList({ id }) {
        methods.read(id);
        return [...all(id).values()].map(({ revision, label, updatedAt, name, content }) => ({ revision, label, updatedAt, name, characters: content.length, preview: content.slice(0, 200) })).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      },
      versionRead(value) { const { label, content, document, html, updatedAt, name, revision } = one(value); return { label, content, document, html, updatedAt, name, revision }; },
      /** The current state can be named as well. */
      versionName({ id, revision, name }) {
        if (typeof name !== 'string' || name.length > 200) throw new Error('Use a name of at most 200 characters.');
        const current = methods.read(id), page = current.revision === revision ? current : one({ id, revision });
        keep(page, name.trim() || null);
        if (!name.trim()) db.prepare('UPDATE page_checkpoints SET name=NULL WHERE page_id=? AND revision=?').run(id, revision);
        return this.versionList({ id });
      },
      /** The inline databases of a version and whether they changed since. */
      versionDatabases({ id, revision }) { methods.read(id); return inline(id, one({ id, revision })).map(({ version, ...entry }) => { void version; return entry; }); },
      versionRestore({ id, revision, databases = false }) {
        const current = methods.read(id); assertUnlocked(find(id));
        keep(current);
        const page = one({ id, revision });
        if (databases) for (const entry of inline(id, page)) if (entry.version !== undefined) methods.databaseRestoreVersion({ id: entry.id, version: entry.version, revision: methods.databaseSource({ id: entry.id }).revision });
        return methods.save({ id, label: page.label, content: page.content, document: page.document || undefined, html: page.html || undefined, presentation: { ...current.presentation, ...page.presentation }, revision: current.revision });
      },
    },
  };
}
