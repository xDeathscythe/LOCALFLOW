// Search text, links between pages and date reminders of every page, kept beside the pages. Triggers only note which
// page changed; the work happens in small steps before a search or in the background.
import { displayValue } from '../database-engine.mjs';
import { fold, marksIn, parseQuery, plainText, snippetOf, spread } from './words.mjs';
import { dayKey, reminderAt } from './dates.mjs';
import { occurrences } from './calendar-events.mjs';
/** Reminders of a date property; a repeating date reminds before each repeat of the coming year (key property:id#day). */
const dateReminders = (property, value) => (value?.repeat && value.reminder ? occurrences(value, dayKey(Date.now() - 86_400_000), dayKey(Date.now() + 400 * 86_400_000)).slice(0, 120).map(at => [`property:${property}#${at.occurrence}`, reminderAt({ ...value, start: at.start }), at.start]) : [[`property:${property}`, reminderAt(value), value?.start]]).filter(([, time]) => Number.isFinite(time));

const link = /localflow-note:\/\/([\w-]{1,100})(?:#block-([\w-]{1,100}))?/g;
export const createContentIndex = context => {
  const { storage, find, parentOf } = context, db = storage.db;
  db.exec(`CREATE TABLE IF NOT EXISTS search_pages(rowid INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE);
    CREATE VIRTUAL TABLE IF NOT EXISTS search_text USING fts5(title,body,content='',contentless_delete=1,tokenize='unicode61 remove_diacritics 2',prefix='1 2 3');
    CREATE TABLE IF NOT EXISTS search_dirty(id TEXT PRIMARY KEY) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS page_links(source TEXT NOT NULL,target TEXT NOT NULL,block TEXT,kind TEXT NOT NULL,text TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS page_links_target ON page_links(target); CREATE INDEX IF NOT EXISTS page_links_source ON page_links(source);
    CREATE TABLE IF NOT EXISTS page_reminders(page TEXT NOT NULL,key TEXT NOT NULL,at INTEGER NOT NULL,date TEXT NOT NULL,text TEXT NOT NULL,block TEXT,PRIMARY KEY(page,key)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS page_reminders_at ON page_reminders(at);
    CREATE TABLE IF NOT EXISTS attachment_text(url TEXT PRIMARY KEY,text TEXT) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS attachment_pages(url TEXT NOT NULL,page TEXT NOT NULL,PRIMARY KEY(url,page)) WITHOUT ROWID;`);
  // The conflict rule of the outer statement would win over OR IGNORE inside a trigger, so the trigger looks first.
  const mark = 'INSERT OR IGNORE INTO search_dirty(id)';
  for (const [name, event, when, value] of [['documents_insert', 'INSERT ON documents', '', 'new.id'], ['documents_update', 'UPDATE ON documents', 'WHEN old.content IS NOT new.content OR old.rich IS NOT new.rich', 'new.id'], ['pages_insert', 'INSERT ON pages', '', 'new.id'], ['pages_update', 'UPDATE ON pages', "WHEN json_extract(old.metadata,'$.label','$.presentation') IS NOT json_extract(new.metadata,'$.label','$.presentation')", 'new.id'], ['pages_delete', 'DELETE ON pages', '', 'old.id'], ['rows_insert', 'INSERT ON database_rows', '', "json_extract(new.payload,'$.pageId')"], ['rows_update', 'UPDATE OF payload ON database_rows', 'WHEN old.payload IS NOT new.payload', "json_extract(new.payload,'$.pageId')"], ['rows_delete', 'DELETE ON database_rows', '', "json_extract(old.payload,'$.pageId')"]])
    db.exec(`CREATE TRIGGER IF NOT EXISTS search_${name} AFTER ${event} ${when} BEGIN INSERT INTO search_dirty(id) SELECT ${value} WHERE ${value} IS NOT NULL AND NOT EXISTS(SELECT 1 FROM search_dirty WHERE id=${value}); END;`);
  if (!db.prepare('SELECT 1 FROM search_pages LIMIT 1').get()) db.exec(`${mark} SELECT id FROM pages`);
  const statements = Object.fromEntries(Object.entries({
    preview: 'SELECT content FROM documents WHERE id=?',
    dirty: 'SELECT id FROM search_dirty LIMIT ?', clean: 'DELETE FROM search_dirty WHERE id=?', left: 'SELECT count(*) AS count FROM search_dirty', rowid: 'SELECT rowid FROM search_pages WHERE id=?', add: 'INSERT INTO search_pages(id) VALUES(?)', drop: 'DELETE FROM search_pages WHERE rowid=?',
    text: 'INSERT INTO search_text(rowid,title,body) VALUES(?,?,?)', erase: 'DELETE FROM search_text WHERE rowid=?', unlink: 'DELETE FROM page_links WHERE source=?', link: 'INSERT INTO page_links VALUES(?,?,?,?,?)', unremind: 'DELETE FROM page_reminders WHERE page=?', remind: 'INSERT OR REPLACE INTO page_reminders VALUES(?,?,?,?,?,?)',
    file: 'SELECT text FROM attachment_text WHERE url=?', files: 'DELETE FROM attachment_pages WHERE page=?', attach: 'INSERT OR IGNORE INTO attachment_pages VALUES(?,?)', document: 'SELECT content,rich FROM documents WHERE id=?', row: "SELECT payload FROM database_rows INDEXED BY database_rows_page WHERE database_id=? AND json_extract(payload,'$.pageId')=?",
  }).map(([name, sql]) => [name, db.prepare(sql)]));
  const metadata = new Map(), propertiesOf = id => { if (!metadata.has(id)) { try { metadata.set(id, storage.database.metadata(id).properties); } catch { metadata.set(id, []); } } return metadata.get(id); };
  /** Hidden pages are templates; archived ones take their sub-pages with them. */
  const stateOf = id => { for (let item = find(id); item; item = parentOf(item.id)) { if (item.presentation?.template) return 'hidden'; if (item.presentation?.archived) return 'archived'; } return find(id) ? '' : 'gone'; };
  const nodeText = node => node.text || (node.content || []).map(nodeText).join(node.type === 'paragraph' || !node.content?.[0]?.type ? '' : '');
  function linksOf(id, content, rich) {
    const found = [], add = (target, block, kind, text) => { if (target !== id && found.length < 5000) found.push([target, block || null, kind, String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240)]); };
    if (rich?.document) {
      const visit = (node, block, text) => {
        const attrs = node.attrs || {}, own = attrs.blockId || block, inside = node.content?.some(child => child.type === 'text' || child.marks) ? nodeText(node) : text, seen = new Set();
        for (const mark of node.marks || []) for (const match of String(mark.attrs?.href || '').matchAll(link)) add(match[1], own, 'link', inside || node.text);
        for (const [name, value] of Object.entries(attrs)) if (typeof value === 'string' && value.length < 300 && !['blockId', 'text', 'label', 'title'].includes(name)) { const targets = value.includes('localflow-note://') ? [...value.matchAll(link)].map(match => match[1]) : /^[\w-]{1,100}$/.test(value) && (/id$/i.test(name) || name === 'page') && find(value) ? [value] : []; for (const target of targets) if (!seen.has(target)) { seen.add(target); add(target, own, /mention/i.test(node.type) ? 'mention' : 'link', inside || attrs.label || ''); } }
        for (const child of node.content || []) visit(child, own, inside);
      }; visit(rich.document, '', '');
    } else { const source = rich?.html || content; for (const match of source.matchAll(link)) { const before = source.lastIndexOf('\n', match.index), start = Math.max(rich?.html ? source.lastIndexOf('<p', match.index) : before + 1, match.index - 600, 0); add(match[1], null, 'link', plainText(source.slice(start, match.index + 400).replace(/^[^<]*>/, '')).slice(0, 240)); } if (rich?.html) for (const match of rich.html.matchAll(/data-(?:id|source-id)="([\w-]{1,100})"/g)) if (find(match[1])) add(match[1], null, 'link', ''); }
    return found;
  }
  function remindersOf(document) { const found = []; const visit = (node, block) => { const own = node.attrs?.blockId || block; for (const value of [node.attrs, ...Object.values(node.attrs || {})]) if (value && typeof value === 'object' && value.start && value.reminder) { found.push([value, own]); break; } for (const child of node.content || []) visit(child, own); }; if (document) visit(document, ''); return found; }
  function index(id) {
    const known = statements.rowid.get(id)?.rowid, item = find(id), state = stateOf(id); statements.clean.run(id); statements.unlink.run(id); statements.unremind.run(id); statements.files.run(id); if (known) statements.erase.run(known);
    if (!item || state === 'hidden') { if (known) statements.drop.run(known); return; }
    const parent = parentOf(id), entry = item.kind === 'note' ? statements.document.get(id) : null, rich = entry?.rich ? JSON.parse(entry.rich) : null, parts = [entry ? plainText(entry.content) : ''];
    if (entry) {
      for (const [target, block, kind, text] of linksOf(id, entry.content, rich)) statements.link.run(id, target, block, kind, text);
      remindersOf(rich?.document).forEach(([value, block], at) => { const time = reminderAt(value); if (Number.isFinite(time)) statements.remind.run(id, `mention:${at}`, time, value.start, item.label, block || null); });
      for (const url of new Set([...entry.content.matchAll(/localflow-asset:\/\/[a-f0-9]{32}\/[^\s)"'<>]+\.pdf/gi)].map(match => match[0]))) { statements.attach.run(url, id); const text = statements.file.get(url)?.text; if (text) parts.push(text); }
    }
    if (parent?.kind === 'database') {
      const row = statements.row.get(parent.id, id); if (row) { const { values } = JSON.parse(row.payload); for (const property of propertiesOf(parent.id)) { const value = values[property.id]; if (value === undefined || value === null || property.type === 'title') continue; if (property.type === 'relation') { for (const target of Array.isArray(value) ? value : []) if (find(target)) { statements.link.run(id, target, null, 'relation', property.name); parts.push(find(target).label); } } else { for (const part of Array.isArray(value?.rich) ? value.rich : []) if (part.mention?.page && find(part.mention.page)) statements.link.run(id, part.mention.page, null, 'mention', property.name); const text = displayValue(value); if (text && property.type !== 'checkbox') parts.push(text); if (property.type === 'date') { for (const [key, time, start] of dateReminders(property.id, value)) statements.remind.run(id, key, time, start, property.name, null); } } } }
    }
    if (item.kind === 'database') for (const property of propertiesOf(id)) parts.push(property.name);
    const rowid = known || Number(statements.add.run(id).lastInsertRowid); statements.text.run(rowid, spread(item.label), spread(parts.join('\n').slice(0, 1_000_000)));
  }
  const work = (budget = 40) => { metadata.clear(); const until = performance.now() + budget; for (;;) { const list = statements.dirty.all(50); if (!list.length) break; for (const { id } of list) { index(id); if (performance.now() > until) return statements.left.get().count; } } return 0; };
  const pathOf = id => { const path = []; for (let item = parentOf(id); item; item = parentOf(item.id)) path.unshift({ id: item.id, label: item.label }); return path; };
  const all = () => { const list = []; const visit = items => { for (const item of items) { list.push(item); visit(item.children || []); } }; visit(context.state.items); return list; };
  const looks = item => ({ icon: item.presentation?.icon || undefined, iconText: item.presentation?.iconText || undefined });
  context.contentIndex = { work, stateOf, pathOf, all, looks };
  // A title can be edited in place. Retain its search form only while the page is in this workspace.
  const titles = new WeakMap();
  function foldedTitle(item) {
    const known = titles.get(item);
    if (known?.label === item.label) return known.text;
    const text = fold(item.label);
    titles.set(item, { label: item.label, text });
    return text;
  }

  return { methods: {
    searchPreviewRead({ id }) {
      if (find(id)?.kind !== 'note') throw new Error('Note not found.');
      return statements.preview.get(id).content.slice(0, 6000);
    },
    searchIndex({ budget = 60 } = {}) { return { left: work(Math.min(500, budget)) }; },
    /** filters: { title, in, database, kind: [], createdFrom, createdTo, editedFrom, editedTo, archived }; sort: best, edited, edited_old, created, created_old */
    /** `accept(id)`: a further test of other modules (the people filter), applied to every match before the limit. */
    search({ query = '', scope, filters = {}, sort = 'best', limit = 30, accept } = {}) {
      const left = work(), { terms, match } = parseQuery(query), within = filters.in || scope, max = Math.min(200, Math.max(1, Number(limit) || 30)), scores = new Map(); if (query.trim() && !terms.length) return { results: [], left, total: 0 };
      const inside = id => { for (let item = parentOf(id); item; item = parentOf(item.id)) if (item.id === within) return true; return false; };
      const narrow = Boolean(within || filters.database || filters.kind?.length || filters.createdFrom || filters.createdTo || filters.editedFrom || filters.editedTo || sort !== 'best');
      if (terms.length) {
        const found = db.prepare(`SELECT p.id AS id, bm25(search_text,8.0,1.0) AS score FROM search_text JOIN search_pages p ON p.rowid=search_text.rowid WHERE search_text MATCH ? ORDER BY score LIMIT ?`).all(filters.title ? `title : (${match})` : match, narrow ? 50_000 : 600); for (const { id, score } of found) scores.set(id, -score);
        // Titles also match inside a word: "flow" finds "LocalFlow".
        if (terms.some(term => term.text.length > 1)) {
          const phrase = terms.map(term => term.text).join(' ');
          for (const item of all()) {
            const title = foldedTitle(item);
            if (terms.every(term => title.includes(term.text))) scores.set(item.id, (scores.get(item.id) || 0) + (title === phrase ? 60 : title.startsWith(terms[0].text) ? 30 : 12));
          }
        }
      } else for (const item of all()) scores.set(item.id, 0);
      let list = []; for (const [id, score] of scores) {
        const item = find(id); if (!item) continue; const created = item.createdAt || item.updatedAt || '', edited = item.updatedAt || '';
        if (filters.kind?.length && !filters.kind.includes(item.kind)) continue; if (filters.database && parentOf(id)?.id !== filters.database) continue; if (within && !inside(id)) continue;
        if ((filters.createdFrom && created < filters.createdFrom) || (filters.createdTo && created > filters.createdTo) || (filters.editedFrom && edited < filters.editedFrom) || (filters.editedTo && edited > filters.editedTo)) continue;
        list.push({ item, score, created, edited });
      }
      const order = { best: (a, b) => b.score - a.score || (b.edited > a.edited ? 1 : -1), edited: (a, b) => (b.edited > a.edited ? 1 : -1), edited_old: (a, b) => (a.edited > b.edited ? 1 : -1), created: (a, b) => (b.created > a.created ? 1 : -1), created_old: (a, b) => (a.created > b.created ? 1 : -1) }[sort] || ((a, b) => b.score - a.score);
      list.sort(order); if (typeof accept === 'function') list = list.filter(entry => accept(entry.item.id)); const results = [], total = list.length;
      for (const { item, created, edited } of list) {
        const state = stateOf(item.id); if (state === 'hidden' || state === 'gone' || (state === 'archived' && !filters.archived)) continue;
        const entry = item.kind === 'note' ? statements.document.get(item.id) : null, parent = parentOf(item.id); let text = entry ? plainText(entry.content.slice(0, 400_000)) : '', cut = snippetOf(text, terms);
        if (terms.length && !cut.marks.length && entry) for (const { url } of db.prepare('SELECT url FROM attachment_pages WHERE page=?').all(item.id)) { const other = snippetOf(statements.file.get(url)?.text || '', terms); if (other.marks.length) { cut = other; break; } }
        let blockId; if (terms.length && cut.marks.length && entry?.rich) { const visit = node => { if (blockId) return; for (const child of node.content || []) visit(child); if (!blockId && node.attrs?.blockId && marksIn(nodeText(node), terms, 1).length) blockId = node.attrs.blockId; }; const document = entry.rich.length < 3_000_000 && entry.rich.includes('"blockId":"') ? JSON.parse(entry.rich).document : null; if (document) visit(document); }
        results.push({ id: item.id, kind: item.kind, title: item.label, titleMarks: marksIn(item.label, terms, 20, true), path: pathOf(item.id), snippet: cut.text, marks: cut.marks, blockId, updatedAt: edited || undefined, createdAt: created || undefined, ...looks(item), ...(state === 'archived' ? { archived: true } : {}), ...(item.presentation?.verification?.state === 'verified' ? { verified: true } : {}), ...(parent?.kind === 'database' ? { databaseId: parent.id } : {}) });
        if (results.length >= max) break;
      }
      return { results, left, total };
    },
    backlinks({ id }) {
      work(400); const seen = new Set();
      return db.prepare('SELECT source,block,kind,text FROM page_links WHERE target=?').all(id).flatMap(row => { const item = find(row.source), key = `${row.source}\0${row.kind}\0${row.text}`; if (!item || stateOf(row.source) || seen.has(key)) return []; seen.add(key); return [{ id: row.source, title: item.label, ...(row.block ? { blockId: row.block } : {}), text: row.text, kind: row.kind, path: pathOf(row.source), ...looks(item) }]; });
    },
    attachmentPending() { return db.prepare('SELECT DISTINCT p.url FROM attachment_pages p LEFT JOIN attachment_text t ON t.url=p.url WHERE t.url IS NULL LIMIT 20').all().map(row => row.url); },
    attachmentStore({ url, text }) { db.prepare('INSERT OR REPLACE INTO attachment_text VALUES(?,?)').run(url, String(text || '').slice(0, 500_000)); for (const { page } of db.prepare('SELECT page FROM attachment_pages WHERE url=?').all(url)) db.prepare(`${mark} VALUES(?)`).run(page); return true; },
  }, reads: ['attachmentPending', 'searchPreviewRead'] };
};
