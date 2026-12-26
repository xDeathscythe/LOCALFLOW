// The store side of an import. Pages wait in a table of their own until the import is complete, so a cancelled or
// broken import leaves nothing behind; the commit is one transaction.
import { createHash, randomUUID } from 'node:crypto';
import { parseDate } from './guess.mjs';
import { validateDatabase } from '../database-store.mjs';
import { validatePresentation } from '../presentation.mjs';

const isoTime = value => { const time = Date.parse(value || '') || Date.parse(parseDate(String(value || ''))?.start || ''); return time ? new Date(time).toISOString() : undefined; };
const digest = (content, rich) => createHash('sha256').update(content || '').update('\0').update(rich || '').digest('hex');
const older = { created_time: 'date', last_edited_time: 'date', created_by: 'person', last_edited_by: 'person', unique_id: 'number', place: 'text', verification: 'text' };
const flatten = items => items.flatMap(item => [item, ...flatten(item.children || [])]);
export const createImports = context => {
  const { storage, methods, find, commit, emit, databases } = context;
  const db = storage.db;
  db.exec(`CREATE TABLE IF NOT EXISTS import_staging(job TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(job,id)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS import_pages(id TEXT PRIMARY KEY,source TEXT NOT NULL,hash TEXT NOT NULL,applied TEXT NOT NULL,at TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS import_log(id INTEGER PRIMARY KEY,at TEXT NOT NULL,label TEXT NOT NULL,report TEXT NOT NULL);
    DELETE FROM import_staging;`);
  const payload = db.prepare('SELECT payload FROM import_staging WHERE job=? AND id=?'), stage = db.prepare('INSERT OR REPLACE INTO import_staging VALUES(?,?,?)'), clear = db.prepare('DELETE FROM import_staging WHERE job=?');
  const origin = db.prepare('SELECT hash,applied FROM import_pages WHERE id=?'), remember = db.prepare('INSERT OR REPLACE INTO import_pages VALUES(?,?,?,?,?)'), current = id => { const row = db.prepare('SELECT content,rich FROM documents WHERE id=?').get(id); return row && digest(row.content, row.rich); };
  const edited = id => { const known = origin.get(id)?.applied; return known ? current(id) !== known : Boolean(db.prepare('SELECT 1 FROM versions WHERE id=? LIMIT 1').get(id)); };
  const accept = database => {
    try { validateDatabase(database); return database; }
    catch (error) { if (!/Invalid property/.test(error.message)) throw error; const plain = { ...database, properties: database.properties.map(property => ({ ...property, type: older[property.type] || property.type })) }; validateDatabase(plain); return plain; }
  };
  // Columns are matched by name; what was changed or added here stays, imported values are renewed.
  const merge = (id, next) => {
    const before = databases.read(id), ids = new Map(), properties = structuredClone(before.properties);
    for (const property of next.properties) {
      const own = property.type === 'title' ? properties.find(item => item.type === 'title') : properties.find(item => item.name === property.name);
      if (own) { ids.set(property.id, own.id); if (own.options || property.options) { const known = new Set((own.options || []).map(option => option.name)); own.options = [...(own.options || []), ...(property.options || []).filter(option => !known.has(option.name))]; } if (!own.target && property.target) own.target = property.target; }
      else { let key = property.id; for (let count = 1; properties.some(item => item.id === key); count++) key = `${property.id}-${count}`; ids.set(property.id, key); properties.push({ ...property, id: key }); }
    }
    for (const property of next.properties) { const own = properties.find(item => item.id === ids.get(property.id)); if (property.type === own.type && property.inverse && !own.inverse && own.type === 'relation') own.inverse = property.target === id ? ids.get(property.inverse) || property.inverse : property.inverse; }
    const known = new Map(before.rows.map(row => [row.id, row])), same = new Map(next.properties.map(property => [property.id, properties.find(item => item.id === ids.get(property.id)).type === property.type || property.type === 'title'])); let kept = 0;
    for (const row of next.rows) { const values = Object.fromEntries(Object.entries(row.values).filter(([key]) => same.get(key)).map(([key, value]) => [ids.get(key), value])), own = known.get(row.id); if (own) { own.values = { ...own.values, ...values }; for (const key of ['createdAt', 'editedAt', 'createdBy', 'editedBy']) if (row[key]) own[key] = row[key]; } else { before.rows.push({ ...row, values }); known.set(row.id, row); } }
    const wanted = new Set(next.rows.map(row => row.id)); for (const row of before.rows) if (!wanted.has(row.id)) kept++;
    const dependencies = next.dependencies && !before.dependencies && same.get(next.dependencies.blockedBy) && same.get(next.dependencies.blocking)
      ? { ...next.dependencies, blockedBy: ids.get(next.dependencies.blockedBy), blocking: ids.get(next.dependencies.blocking), dateProperty: ids.get(next.dependencies.dateProperty) } : before.dependencies;
    const { revision, ...rest } = before; storage.database.write(accept({ ...rest, properties, ...(dependencies ? { dependencies } : {}), ...(next.subitems && !before.subitems ? { subitems: { parent: ids.get(next.subitems.parent), children: ids.get(next.subitems.children) } } : {}) }), revision); return kept;
  };
  return { methods: {
    importPlan({ ids }) { const existing = ids.filter(id => find(id)); return { existing: existing.length, edited: existing.filter(id => find(id).kind === 'note' && edited(id)).map(id => find(id).label).slice(0, 200), source: existing.map(id => db.prepare('SELECT source FROM import_pages WHERE id=?').get(id)?.source).find(Boolean), trashed: (context.state.trash || []).filter(entry => { const list = new Set(flatten([entry.item]).map(item => item.id)); return ids.some(id => list.has(id)); }).length }; },
    importStage({ job, pages }) { for (const page of pages) { if (typeof page.id !== 'string' || !/^[\w-]{1,100}$/.test(page.id)) throw new Error('Invalid import ID.'); if ((page.content || '').length > 2_000_000) { page.content = `${page.content.slice(0, 1_999_900)}\n\n…`; page.cut = true; } stage.run(job, page.id, JSON.stringify(page)); } return pages.length; },
    importDiscard({ job }) { clear.run(job); return true; },
    importCommit({ job, items, sourceId, parentId, label, report = { warnings: [] }, replaceEdited = false }) {
      const parent = parentId ? find(parentId) : null; if (parentId && (!parent || parent.kind === 'database')) throw new Error('Choose a page or folder as destination.');
      const { state } = context, now = new Date().toISOString(), result = { added: 0, updated: 0, unchanged: 0, kept: [], rowsKept: 0, roots: [] }, warnings = [...(report.warnings || [])], seen = new Set();
      const take = id => { const row = payload.get(job, id); return row ? JSON.parse(row.payload) : {}; };
      const body = value => ({ content: value.content || '', rich: JSON.stringify({ document: null, html: value.html || null }) });
      // Comments live beside the page and need it in the tree, so they are written after the commit.
      const talks = [], comment = (item, comments) => { for (const entry of comments || []) if (String(entry.text || '').trim()) talks.push([item.id, entry]); };
      const presentation = item => { try { return item.presentation && Object.keys(item.presentation).length ? validatePresentation(item.presentation) : undefined; } catch { warnings.push(`${item.label}: its cover or icon could not be used.`); return undefined; } };
      const visit = (item, target) => {
        if (seen.has(item.id)) throw new Error('Duplicate import ID.'); seen.add(item.id);
        const own = find(item.id), value = item.kind === 'folder' ? {} : take(item.id), label = String(item.label || 'Untitled').slice(0, 300); let node = own;
        if (own && own.kind !== item.kind) { warnings.push(`${label}: a different kind of page with this identity already exists; it was left as it is.`); return; }
        if (!own) {
          node = { id: item.id, kind: item.kind, label, children: [], updatedAt: item.updatedAt || now, createdAt: item.createdAt || now, ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}) }; const look = presentation(item); if (look) node.presentation = look;
          if (item.kind === 'note') { const { content, rich } = body(value); storage.write(item.id, content); storage.writeRich(item.id, null, rich); comment(item, value.comments); remember.run(item.id, sourceId, digest(content, rich), current(item.id), now); }
          if (item.kind === 'database') { const { revision, ...database } = value.database; if (storage.database.exists(item.id)) storage.database.write(accept({ ...database, id: item.id }), storage.database.metadata(item.id).revision); else databases.create(item.id, accept(database)); remember.run(item.id, sourceId, '', '', now); }
          if (value.cut) warnings.push(`${label}: the plain text of this page was cut at 2 million characters.`);
          target.push(node); if (item.kind !== 'folder') result.added++;
        } else if (item.kind === 'note') {
          const { content, rich } = body(value), next = digest(content, rich), changed = edited(item.id);
          if (origin.get(item.id)?.hash === next || current(item.id) === next) result.unchanged++;
          else if (own.presentation?.locked || (changed && !replaceEdited)) result.kept.push(own.label);
          else { storage.remember(methods.read(item.id)); storage.write(item.id, content); storage.writeRich(item.id, null, rich); comment(item, value.comments); remember.run(item.id, sourceId, next, current(item.id), now); own.label = label; own.updatedAt = now; const look = presentation(item); if (look) own.presentation = { ...own.presentation, ...look }; result.updated++; }
        } else if (item.kind === 'database') { result.rowsKept += merge(item.id, value.database); own.label = label; result.updated++; }
        for (const entry of item.children || []) visit(entry, node.children ||= []);
        return node;
      };
      const target = parent ? (parent.children ||= []) : state.items; for (const item of items) { const known = Boolean(find(item.id)), node = visit(item, target); if (node) result.roots.push({ id: node.id, label: node.label, known }); }
      // A page that came back through the import cannot be restored a second time.
      // What was inside it in the Trash and did not come back stays there, as its own entry.
      const left = [], keep = (item, parentId, entry) => { if (seen.has(item.id)) { for (const child of item.children || []) keep(child, item.id, entry); return; } item.children = lift(item.children || [], entry); left.push({ ...entry, item, parentId, row: undefined }); };
      const lift = (children, entry) => children.flatMap(child => { if (!seen.has(child.id)) { child.children = lift(child.children || [], entry); return [child]; } for (const inner of child.children || []) keep(inner, child.id, entry); return []; });
      for (const entry of state.trash || []) { if (seen.has(entry.item.id)) { for (const child of entry.item.children || []) keep(child, entry.item.id, entry); continue; } entry.item.children = lift(entry.item.children || [], entry); left.push(entry); }
      state.trash = left;
      state.imports ||= {}; state.imports[sourceId] = now; clear.run(job); const summary = { ...report, warnings, ...result };
      db.prepare('INSERT INTO import_log(at,label,report) VALUES(?,?,?)').run(now, String(label || 'Import').slice(0, 300), JSON.stringify(summary)); db.exec('DELETE FROM import_log WHERE id NOT IN (SELECT id FROM import_log ORDER BY id DESC LIMIT 20)');
      commit([...seen]);
      for (const [pageId, entry] of talks) { const createdAt = isoTime(entry.time) || now, by = String(entry.author || 'Unknown').slice(0, 200), text = String(entry.text).slice(0, 90_000); if (methods.commentsList({ pageId }).threads.some(thread => thread.comments.some(known => known.text === text && known.by === by))) continue; methods.commentsSave({ pageId, thread: { id: randomUUID(), kind: 'page', resolved: false, createdAt, comments: [{ id: randomUUID(), text, by, createdAt }] } }); }
      emit({ ids: [...seen], tree: true }); return summary;
    },
    importLog() { return db.prepare('SELECT id,at,label,report FROM import_log ORDER BY id DESC').all().map(row => ({ ...row, report: JSON.parse(row.report) })); },
  }, reads: ['importPlan', 'importLog'] };
};
