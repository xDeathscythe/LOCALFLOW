// People and days across the notes: who is named where, and what belongs to a day. People are names only; there are no accounts.
import { displayValue } from './database-engine.mjs';
import { dayKey } from './database-values.mjs';

const lower = value => String(value || '').trim().toLocaleLowerCase();
const listOf = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
const nameOf = value => typeof value === 'string' ? value : value?.name || value?.email || '';
const decode = value => { try { return decodeURIComponent(value); } catch { return value; } };
const MENTION = /localflow-person:([^)\s"]+)/g;
/** Names in a text: chips of the editor. */
const named = text => [...String(text || '').matchAll(MENTION)].map(match => decode(match[1]));
const readable = text => String(text || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

export const createPeople = context => {
  const { storage, find } = context, { db } = storage;
  const visible = id => { const item = find(id); return item && !item.presentation?.template && !context.contentIndex.stateOf(id); };
  const databases = () => context.contentIndex.all().filter(item => item.kind === 'database' && visible(item.id)).map(item => ({ item, ...storage.database.metadata(item.id) }));
  const path = id => `$.values.${JSON.stringify(id)}`;
  const mentioned = () => db.prepare("SELECT id,content FROM documents WHERE content LIKE '%localflow-person:%'").all().filter(row => visible(row.id));
  const threads = () => db.prepare('SELECT payload FROM comment_threads ORDER BY created DESC LIMIT 5000').all().map(row => JSON.parse(row.payload)).filter(thread => visible(thread.pageId));
  const titleOf = database => database.properties.find(property => property.type === 'title').id;
  const methods = {
    peopleList() {
      const me = context.workspace.read('settings').user, found = new Map(), add = (name, extra = {}) => { const key = lower(name); if (key && key !== 'me' && key !== lower(me.name)) found.set(key, { name: String(name).trim(), ...extra, ...found.get(key) }); };
      for (const database of databases()) for (const property of database.properties) if (property.type === 'person') for (const { value } of db.prepare('SELECT DISTINCT json_extract(payload,?) AS value FROM database_rows WHERE database_id=? LIMIT 5000').all(path(property.id), database.id)) { let people = value; try { people = JSON.parse(value); } catch { /* One plain name. */ } for (const person of listOf(people)) if (person?.id !== 'me') add(nameOf(person), person?.email ? { email: person.email } : {}); }
      for (const row of mentioned()) named(row.content).forEach(name => add(name));
      for (const thread of threads()) for (const comment of thread.comments) { add(comment.by); named(comment.text).forEach(name => add(name)); }
      return { people: [{ id: 'me', name: me.name || 'Me', color: me.color }, ...[...found.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 1000)] };
    },
    /** Rows, comments and pages that name a person. */
    personWork({ name, limit = 50 }) {
      const me = context.workspace.read('settings').user, wanted = new Set([lower(name)]); if (wanted.has('me') || wanted.has(lower(me.name))) { wanted.add('me'); wanted.add(lower(me.name)); } wanted.delete('');
      const assigned = [], comments = [], mentions = [];
      for (const database of databases()) {
        const people = database.properties.filter(property => property.type === 'person'), title = titleOf(database), status = database.properties.find(property => property.type === 'status'), date = database.properties.find(property => property.type === 'date'); if (!people.length) continue;
        for (const { payload } of db.prepare('SELECT payload FROM database_rows WHERE database_id=? ORDER BY position LIMIT 50000').iterate(database.id)) { const row = JSON.parse(payload), property = people.find(item => listOf(row.values[item.id]).some(person => wanted.has(lower(nameOf(person))) || person?.id === 'me' && wanted.has('me'))); if (!property || row.pageId && !visible(row.pageId)) continue; assigned.push({ pageId: row.pageId || row.id, title: displayValue(row.values[title]) || 'Untitled', databaseId: database.id, database: database.item.label, property: property.name, ...(status ? { status: row.values[status.id] || null } : {}), ...(date ? { date: displayValue(row.values[date.id]) || null } : {}) }); if (assigned.length >= limit) break; }
      }
      for (const thread of threads()) for (const comment of thread.comments) if (comments.length < limit && (wanted.has(lower(comment.by)) || named(comment.text).some(person => wanted.has(lower(person))))) comments.push({ pageId: thread.pageId, page: find(thread.pageId).label, by: comment.by, at: comment.createdAt, text: readable(comment.text).slice(0, 500), resolved: thread.resolved });
      for (const row of mentioned()) { const line = row.content.split('\n').find(text => named(text).some(person => wanted.has(lower(person)))); if (line && mentions.length < limit) mentions.push({ pageId: row.id, title: find(row.id).label, text: readable(line).slice(0, 300) }); }
      return { name, assigned, comments, mentions };
    },
    /** What belongs to some days: rows with a date there, and pages made or changed then. */
    dayWork({ from, to = from, limit = 100 }) {
      if (![from, to].every(day => /^\d{4}-\d\d-\d\d$/.test(day)) || to < from) throw new Error('Give days such as 2026-12-25.');
      const dated = [], created = [], edited = [], inside = value => { const key = value && dayKey({ start: value }); return key && key >= from && key <= to; };
      for (const database of databases()) for (const property of database.properties) if (property.type === 'date') {
        const at = path(property.id), title = titleOf(database);
        for (const { payload } of db.prepare('SELECT payload FROM database_rows WHERE database_id=? AND substr(json_extract(payload,?),1,10)<=? AND substr(coalesce(json_extract(payload,?),json_extract(payload,?)),1,10)>=? LIMIT ?').all(database.id, `${at}.start`, to, `${at}.end`, `${at}.start`, from, limit)) { const row = JSON.parse(payload), value = row.values[property.id]; if (!row.pageId || visible(row.pageId)) dated.push({ pageId: row.pageId || row.id, title: displayValue(row.values[title]) || 'Untitled', databaseId: database.id, database: database.item.label, property: property.name, start: value.start, ...(value.end ? { end: value.end } : {}) }); }
      }
      for (const item of context.contentIndex.all()) { if (item.kind === 'folder' || !visible(item.id)) continue; if (inside(item.createdAt)) created.push({ id: item.id, title: item.label }); else if (inside(item.updatedAt)) edited.push({ id: item.id, title: item.label }); }
      return { from, to, dated: dated.sort((a, b) => a.start.localeCompare(b.start)).slice(0, limit), created: created.slice(0, limit), edited: edited.slice(0, limit), reminders: context.methods.reminderList({ from: Date.parse(`${from}T00:00`), to: Date.parse(`${to}T23:59:59`), limit }).map(({ pageId, title, text, at }) => ({ pageId, title, text, at: new Date(at).toISOString() })) };
    },
    /** Where the given names are mentioned: how often on each page, and in which comments. */
    mentionsOf({ names, ids }) {
      const wanted = new Map(names.map(name => [lower(name), name])), only = ids && new Set(ids), pages = [], comments = [];
      for (const row of mentioned()) { if (only && !only.has(row.id)) continue; const counts = new Map(); for (const name of named(row.content)) { const known = wanted.get(lower(name)); if (known) counts.set(known, (counts.get(known) || 0) + 1); } for (const [name, count] of counts) pages.push({ pageId: row.id, name, count }); }
      for (const thread of threads()) { if (only && !only.has(thread.pageId)) continue; for (const comment of thread.comments) for (const name of new Set(named(comment.text).map(lower))) if (wanted.has(name)) comments.push({ id: comment.id, pageId: thread.pageId, threadId: thread.id, name: wanted.get(name), by: comment.by, text: readable(comment.text), quote: thread.quote }); }
      return { pages, comments };
    },
    /** Meeting notes whose summary is written: it links to the parts of its transcript. */
    meetingNotes() { return db.prepare("SELECT id FROM documents WHERE content LIKE '%#block-meeting-segment-%'").all().map(row => row.id).filter(visible); },
    /** Takes entries out of their snooze, for undo. */
    inboxWake({ ids }) { db.prepare('UPDATE inbox SET snooze=NULL WHERE id IN (SELECT value FROM json_each(?))').run(JSON.stringify(ids.map(Number))); context.emit({ ids: ['inbox', 'workspace'], tree: false }); return true; },
  };
  return { methods, reads: ['peopleList', 'personWork', 'dayWork', 'mentionsOf', 'meetingNotes'] };
};
