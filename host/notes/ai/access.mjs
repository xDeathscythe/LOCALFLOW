import { randomUUID } from 'node:crypto';
import { displayValue } from '../database-engine.mjs';
import { appendHtml, parseMarkdown, replaceInDocument, replaceInMarkdown } from './markdown.mjs';
import { canWrite, findProperty, fromStored, toStored } from './values.mjs';

// The one way for AI, agents, the MCP server and the local API to reach notes. It knows which pages are granted,
// whether writing is allowed, and records every change so that it can be undone.
const MAX_TEXT = 200_000;
const cut = (text, length) => text.length > length ? `${text.slice(0, length)}\n\n[… ${text.length - length} more characters. Read again with offset ${length}.]` : text;
const required = (value, name, limit = 300) => { if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error(`${name} needs 1–${limit} characters.`); return value.trim(); };
export const pageUrl = id => `localflow-note://${id}`;
const missing = error => /Unknown notes operation/.test(error.message);

/**
 * @param pages null for the whole workspace, or ids: each grants its page with everything below it
 * @param journal collects { label, undo } entries, newest last
 */
export function createNotesAccess({ notes, pages = null, write = false, journal = [], author = 'AI' }) {
  const load = async () => {
    const { items } = await notes.list(), all = new Map();
    const visit = (nodes, parent, path, granted) => { for (const node of nodes) {
      if (node.presentation?.template) continue; // hidden template pages
      const allowed = granted || pages === null || pages.includes(node.id);
      all.set(node.id, { node, parent, path, allowed }); visit(node.children || [], node, [...path, { id: node.id, label: node.label }], allowed);
    } };
    visit(items, null, [], false); return all;
  };
  const get = async (id, tree) => {
    const clean = String(id || '').replace(/^localflow-note:\/\//, '').split(/[#?]/)[0], entry = (tree || await load()).get(clean);
    if (!entry) throw new Error(`No page with the id “${clean}”. Search for it first.`);
    if (!entry.allowed) throw new Error('This page is not shared with this chat, agent or connection.');
    return entry;
  };
  const database = async (id, tree) => { const entry = await get(id, tree); if (entry.node.kind !== 'database') throw new Error(`“${entry.node.label}” is not a database.`); return entry.node; };
  const canChange = () => { if (!write) throw new Error('Only reading is allowed here.'); };
  const metadata = async id => (await notes.databasePage({ id, metadataOnly: true })).database;
  // A relation may only point to rows that are shared here too; others are neither named nor linked.
  const relationTitles = async target => { if (!target) return []; const options = await notes.databaseOptions(target); if (pages === null) return options; const tree = await load(); return options.filter(option => tree.get(option.value)?.allowed); };
  const record = (label, id, undo) => journal.push({ id: randomUUID(), label, pageId: id, at: Date.now(), undo });
  const describe = ({ node, path }) => ({ id: node.id, title: node.label, kind: node.kind === 'note' ? 'page' : node.kind, path: path.map(item => item.label).join(' / ') || undefined, updatedAt: node.updatedAt, url: pageUrl(node.id) });

  async function savePage(id, change, label) {
    canChange();
    for (let attempt = 0; ; attempt++) {
      const current = await notes.read(id);
      if (current.presentation?.locked) throw new Error(`“${current.label}” is locked. The user has to unlock it first.`);
      const next = { id, label: current.label, content: current.content, document: current.document, html: current.html, revision: current.revision, ...change(current) };
      try {
        const saved = await notes.save(next);
        if (saved.revision !== current.revision) record(label(current), id, { type: 'save', id, before: current.revision, after: saved.revision });
        return saved;
      } catch (error) { if (attempt === 2 || !/changed elsewhere/.test(error.message)) throw error; }
    }
  }
  async function patch(id, change, label) {
    canChange();
    for (let attempt = 0; ; attempt++) {
      const current = await metadata(id), { undo, ...value } = await change(current);
      try { const { revision } = await notes.databasePatch({ id, revision: current.revision, ...value }); record(label, id, { type: 'patch', id, after: revision, ...undo }); return revision; }
      catch (error) { if (attempt === 2 || !/changed elsewhere/.test(error.message)) throw error; }
    }
  }
  const rowOf = async (id, tree) => {
    const entry = await get(id, tree);
    if (entry.parent?.kind !== 'database') throw new Error(`“${entry.node.label}” is not a row of a database.`);
    const found = await notes.databaseRow({ id: entry.parent.id, pageId: entry.node.id });
    return { entry, databaseId: entry.parent.id, database: found.database, row: found.database.rows[0], computed: found.rows[0], related: found.related };
  };
  const schemaOf = value => ({
    properties: value.properties.map(property => ({ name: property.name, type: property.type, ...(property.options?.length ? { options: property.options.map(option => option.name ?? option) } : {}), ...(property.expression ? { formula: property.expression } : {}), ...(property.target ? { target: property.target } : {}), ...(property.description ? { description: property.description } : {}), ...(canWrite(property) ? {} : { calculated: true }) })),
    views: value.views.map(view => ({ id: view.id, name: view.name, type: view.type })), ...(value.description ? { description: value.description } : {}),
  });

  const api = {
    async list({ parentId, limit = 200, depth = 3 } = {}) {
      const tree = await load(); if (parentId) await get(parentId, tree);
      const all = [...tree.values()].filter(entry => entry.allowed && (!parentId || entry.path.some(item => item.id === parentId)));
      const base = parentId ? tree.get(parentId).path.length + 1 : 0, shown = all.filter(entry => pages !== null || entry.path.length - base < depth), size = Math.min(1000, Math.max(1, limit));
      return { pages: shown.slice(0, size).map(describe), total: all.length, ...(shown.length > size || shown.length < all.length ? { note: 'Not all pages are listed. Use search, or list one parent.' } : {}) };
    },
    async search({ query, limit = 12, parentId }) {
      required(query, 'The search', 500); const tree = await load(), size = Math.min(50, Math.max(1, limit));
      const inside = entry => entry?.allowed && (!parentId || entry.path.some(item => item.id === parentId));
      try {
        const { results } = await notes.call('search', { query, limit: Math.min(200, size * (pages === null && !parentId ? 1 : 6)) });
        return { results: results.filter(item => inside(tree.get(item.id))).slice(0, size).map(item => ({ ...describe(tree.get(item.id)), snippet: item.snippet, ...(item.blockId ? { url: `${pageUrl(item.id)}#block-${item.blockId}` } : {}) })) };
      } catch (error) { if (!missing(error)) throw error; }
      // Without the search index: every word has to be in the title or the text.
      const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean), results = [];
      for (const entry of tree.values()) {
        if (!inside(entry)) continue;
        const title = entry.node.label.toLocaleLowerCase(); let text = '';
        if (!words.every(word => title.includes(word)) && entry.node.kind === 'note') text = (await notes.read(entry.node.id)).content;
        const lower = text.toLocaleLowerCase(), hits = words.filter(word => title.includes(word) || lower.includes(word)).length;
        if (!hits) continue;
        const at = Math.max(0, lower.indexOf(words.find(word => lower.includes(word)) ?? '') - 60);
        results.push({ score: hits * 10 + words.filter(word => title.includes(word)).length * 5, value: { ...describe(entry), snippet: text.slice(at, at + 200).replace(/\s+/g, ' ').trim() } });
      }
      const best = Math.max(0, ...results.map(item => item.score));
      return { results: results.filter(item => item.score >= Math.min(best, words.length * 10)).sort((a, b) => b.score - a.score).slice(0, size).map(item => item.value) };
    },
    async read({ id, offset = 0, comments = false }) {
      const tree = await load(), entry = await get(id, tree), { node } = entry, children = (node.children || []).filter(child => !child.presentation?.template);
      if (node.kind === 'database') return { ...describe(entry), ...schemaOf(await metadata(node.id)), rowCount: children.length };
      if (node.kind === 'folder') return { ...describe(entry), pages: children.map(child => describe(tree.get(child.id))) };
      const page = await notes.read(node.id), text = page.content.slice(offset);
      const row = entry.parent?.kind === 'database' ? await rowOf(node.id, tree) : null;
      let threads;
      if (comments) try { threads = (await notes.call('commentsList', { pageId: node.id })).threads.map(thread => ({ id: thread.id, quote: thread.quote, resolved: thread.resolved, comments: thread.comments.map(({ by, text, createdAt }) => ({ by, text, createdAt })) })); } catch (error) { if (!missing(error)) throw error; }
      return { ...describe(entry), revision: page.revision, ...(row ? { database: { id: row.databaseId, title: entry.parent.label }, properties: fromStored(row.database, row.computed || row.row, row.related).properties } : {}), markdown: cut(text, MAX_TEXT), ...(children.length ? { subpages: children.slice(0, 100).map(child => ({ id: child.id, title: child.label, kind: child.kind === 'note' ? 'page' : child.kind })) } : {}), ...(threads?.length ? { comments: threads } : {}) };
    },
    async backlinks({ id }) {
      const tree = await load(), { node } = await get(id, tree);
      try { return { links: (await notes.call('backlinks', { id: node.id })).filter(item => tree.get(item.id)?.allowed) }; } catch (error) { if (!missing(error)) throw error; }
      const links = [];
      for (const entry of tree.values()) if (entry.allowed && entry.node.kind === 'note' && entry.node.id !== node.id && (await notes.read(entry.node.id)).content.includes(pageUrl(node.id))) links.push({ id: entry.node.id, title: entry.node.label, kind: 'link' });
      return { links };
    },
    async history({ id }) { const { node } = await get(id); return { versions: (await notes.history(node.id)).slice(0, 30) }; },
    async create({ title, markdown = '', parentId, properties }) {
      canChange(); const tree = await load(), parent = parentId ? (await get(parentId, tree)).node : null;
      if (!parent && pages !== null) throw new Error('Choose a parent page: only some pages are shared here.');
      if (parent?.kind === 'database') return api.addRow({ id: parent.id, title, markdown, properties });
      if (properties) throw new Error('Only rows of a database have properties.');
      const page = await notes.create({ kind: 'note', label: required(title, 'The title'), parentId: parent?.id, content: markdown, document: markdown ? { type: 'doc', content: parseMarkdown(markdown) } : undefined });
      record(`Created “${page.label}”`, page.id, { type: 'create', id: page.id });
      return { id: page.id, title: page.label, url: pageUrl(page.id), revision: page.revision };
    },
    async update({ id, markdown, title, revision }) {
      const { node } = await get(id); if (node.kind !== 'note') { if (title && markdown === undefined) return api.rename({ id, title }); throw new Error('Only pages have text.'); }
      const saved = await savePage(node.id, current => {
        if (revision && revision !== current.revision) throw new Error('The page changed since it was read. Read it again.');
        return { ...(title ? { label: required(title, 'The title') } : {}), ...(markdown === undefined ? {} : { content: markdown, document: { type: 'doc', content: parseMarkdown(markdown) }, html: undefined }) };
      }, current => `Edited “${current.label}”`);
      return { id: node.id, title: saved.label, revision: saved.revision, url: pageUrl(node.id) };
    },
    async append({ id, markdown, position = 'end' }) {
      required(markdown, 'The text', 1_000_000); const { node } = await get(id);
      const saved = await savePage(node.id, current => {
        const added = parseMarkdown(markdown), joined = position === 'start' ? [markdown, current.content] : [current.content, markdown];
        // A page saved only as HTML stays HTML until the editor converts it.
        const old = current.document?.content || (current.html ? null : parseMarkdown(current.content));
        return { content: joined.filter(Boolean).join('\n\n'), document: old ? { type: 'doc', content: position === 'start' ? [...added, ...old] : [...old.filter((item, index) => index < old.length - 1 || item.type !== 'paragraph' || item.content?.length), ...added] } : undefined, html: old ? undefined : appendHtml(current.html, markdown, position) };
      }, current => `Added to “${current.label}”`);
      return { id: node.id, revision: saved.revision, url: pageUrl(node.id) };
    },
    async replace({ id, find, replacement }) {
      if (typeof find !== 'string' || !find || typeof replacement !== 'string') throw new Error('Give the exact text to find and its replacement.');
      const { node } = await get(id); let count = 0;
      const saved = await savePage(node.id, current => {
        const rich = current.document && replaceInDocument(current.document, find, replacement), html = !current.document && current.html?.includes(find) ? current.html.split(find).join(replacement.replace(/&/g, '&amp;').replace(/</g, '&lt;')) : undefined;
        count = current.document ? rich.count : current.html && !html ? 0 : current.content.split(find).length - 1;
        if (!count) throw new Error('This exact text is not on the page. Read the page and copy the text as it stands, without formatting signs and within one paragraph.');
        return { content: replaceInMarkdown(current.content, current.document, rich?.document, find, replacement), document: rich?.document, html };
      }, current => `Edited “${current.label}”`);
      return { id: node.id, replaced: count, revision: saved.revision, url: pageUrl(node.id) };
    },
    async rename({ id, title }) {
      canChange(); const { node } = await get(id); await notes.rename({ id: node.id, label: required(title, 'The title') });
      record(`Renamed “${node.label}” to “${title}”`, node.id, { type: 'rename', id: node.id, label: node.label, after: title.trim() }); return { id: node.id, title: title.trim() };
    },
    async move({ id, parentId }) {
      canChange(); const tree = await load(), entry = await get(id, tree); if (parentId) await get(parentId, tree); else if (pages !== null) throw new Error('Choose a shared parent page.');
      const siblings = entry.parent ? entry.parent.children : [...tree.values()].filter(item => !item.parent).map(item => item.node), next = siblings[siblings.findIndex(item => item.id === entry.node.id) + 1];
      await notes.move({ id: entry.node.id, parentId: parentId || undefined });
      record(`Moved “${entry.node.label}”`, entry.node.id, { type: 'move', id: entry.node.id, parentId: entry.parent?.id, beforeId: next?.id }); return { id: entry.node.id, parentId: parentId || null };
    },
    async trash({ id }) { canChange(); const { node } = await get(id); if (pages?.includes(node.id)) throw new Error('A page that was shared itself cannot be deleted from here.'); await notes.remove(node.id); record(`Moved “${node.label}” to the trash`, node.id, { type: 'trash', id: node.id }); return { id: node.id, trashed: true }; },
    async restoreVersion({ id, revision }) {
      const { node } = await get(id); canChange(); const before = await notes.read(node.id), saved = await notes.restoreVersion({ id: node.id, revision });
      record(`Restored a version of “${node.label}”`, node.id, { type: 'save', id: node.id, before: before.revision, after: saved.revision }); return { id: node.id, revision: saved.revision };
    },
    async comment({ id, text }) {
      canChange(); const { node } = await get(id), now = new Date().toISOString();
      const thread = await notes.call('commentsSave', { pageId: node.id, thread: { id: randomUUID(), kind: 'page', resolved: false, comments: [{ id: randomUUID(), text: required(text, 'The comment', 20_000), by: author, createdAt: now }] } });
      record(`Commented on “${node.label}”`, node.id, { type: 'comment', id: node.id, threadId: thread.id }); return { id: thread.id, pageId: node.id };
    },
    async query({ id, viewId, view, search, limit = 50, offset = 0, filter, sorts }) {
      const node = await database(id), value = await metadata(node.id), byName = item => item.filters ? { ...item, filters: item.filters.map(byName) } : { ...item, property: findProperty(value, item.property).id };
      const selected = view ? value.views.find(item => item.name === view || item.id === view)?.id : viewId;
      if (view && !selected) throw new Error(`There is no view “${view}”.`);
      const rows = []; let page, at = offset;
      do {
        page = await notes.databasePage({ id: node.id, viewId: selected, search, limit: Math.min(100, limit - rows.length), offset: at, ...(filter || sorts ? { view: { ...(filter ? { filter: byName(filter) } : {}), ...(sorts ? { sorts: sorts.map(sort => ({ ...sort, property: findProperty(value, sort.property).id })) } : {}) } } : {}) });
        rows.push(...page.rows.map(row => fromStored(page.database, row, page.related))); at += page.rows.length;
      } while (page.rows.length && rows.length < Math.min(500, limit) && at < page.total);
      if (page.queryError) throw new Error(page.queryError);
      return { database: { id: node.id, title: node.label }, total: page.total, offset, rows };
    },
    async addRow({ id, title, properties = {}, markdown = '' }) {
      canChange(); const node = await database(id), value = await metadata(node.id), stored = await toStored(value, properties, relationTitles), name = title || displayValue(stored.values[value.properties.find(item => item.type === 'title').id]) || 'Untitled';
      if (stored.properties) await patch(node.id, () => ({ properties: stored.properties, undo: { properties: value.properties } }), `Added options to “${node.label}”`);
      const page = await notes.create({ kind: 'note', label: required(name, 'The title'), parentId: node.id, content: markdown, document: markdown ? { type: 'doc', content: parseMarkdown(markdown) } : undefined });
      if (Object.keys(stored.values).length) { const current = await metadata(node.id), titleId = value.properties.find(item => item.type === 'title').id; await notes.databasePatch({ id: node.id, revision: current.revision, rows: [{ id: page.id, values: { ...stored.values, [titleId]: page.label } }] }); }
      record(`Added “${page.label}” to “${node.label}”`, page.id, { type: 'create', id: page.id }); return { pageId: page.id, title: page.label, url: pageUrl(page.id) };
    },
    async editRow({ pageId, properties }) {
      canChange(); const found = await rowOf(pageId), stored = await toStored(found.database, properties, relationTitles), before = Object.fromEntries(Object.keys(stored.values).map(key => [key, found.row.values[key] ?? null]));
      await patch(found.databaseId, () => ({ rows: [{ id: found.row.id, values: stored.values }], ...(stored.properties ? { properties: stored.properties } : {}), undo: { rows: [{ id: found.row.id, before, after: stored.values }] } }), `Changed ${Object.keys(properties).join(', ')} of “${found.entry.node.label}”`);
      return { pageId: found.entry.node.id, changed: Object.keys(properties) };
    },
    async createDatabase({ title, parentId, properties = [], views = [], rows = [], description }) {
      canChange(); const tree = await load(), parent = parentId ? (await get(parentId, tree)).node : null; if (!parent && pages !== null) throw new Error('Choose a shared parent page.');
      if (parent?.kind === 'database') throw new Error('A database cannot be a row.');
      const node = await notes.create({ kind: 'database', label: required(title, 'The title'), parentId: parent?.id });
      record(`Created the database “${node.label}”`, node.id, { type: 'create', id: node.id });
      const start = journal.length;
      try {
        await api.changeSchema({ id: node.id, addProperties: properties, addViews: views, ...(description ? { description } : {}), first: true });
        for (const row of rows.slice(0, 200)) await api.addRow({ id: node.id, title: row.title, properties: row.properties, markdown: row.markdown });
      } catch (error) { await notes.remove(node.id); journal.length = start - 1; throw error; }
      journal.length = start; // undoing the creation removes the rest with it
      return { id: node.id, title: node.label, url: pageUrl(node.id) };
    },
    async changeSchema({ id, addProperties = [], renameProperties = {}, removeProperties = [], addViews = [], description, first = false }) {
      const node = await database(id), tree = await load();
      await patch(node.id, async current => {
        let properties = structuredClone(current.properties), views = structuredClone(current.views);
        for (const [from, to] of Object.entries(renameProperties)) findProperty({ properties }, from).name = required(to, 'The property name', 100);
        for (const name of removeProperties) { const property = findProperty({ properties }, name); if (property.type === 'title') throw new Error('The title property stays.'); properties = properties.filter(item => item !== property); views = views.map(view => JSON.parse(JSON.stringify(view), (key, value) => Array.isArray(value) ? value.filter(item => item !== property.id && item?.property !== property.id) : value)); }
        for (const item of addProperties) {
          if (item.type === 'title') { properties.find(property => property.type === 'title').name = required(item.name, 'The property name', 100); continue; }
          if (item.target) await database(item.target, tree);
          properties.push({ id: randomUUID(), name: required(item.name, 'The property name', 100), type: item.type || 'text', ...(item.options?.length ? { options: item.options.map(option => typeof option === 'string' ? { name: option } : option) } : {}), ...(item.formula ? { expression: item.formula } : {}), ...(item.target ? { target: item.target } : {}), ...(item.numberFormat ? { numberFormat: item.numberFormat } : {}), ...(item.description ? { description: item.description } : {}) });
        }
        const made = addViews.map(item => { const property = name => name ? findProperty({ properties }, name).id : undefined; return { id: randomUUID(), name: required(item.name || item.type, 'The view name', 100), type: item.type || 'table', sorts: (item.sorts || []).map(sort => ({ property: property(sort.property), direction: sort.direction === 'desc' ? 'desc' : 'asc' })), colors: [], ...(item.groupBy ? { groupBy: property(item.groupBy) } : {}), ...(item.dateProperty ? { dateProperty: property(item.dateProperty) } : {}), ...(item.form ? { form: { ...item.form, questions: (item.form.questions || []).map(question => ({ id: randomUUID(), ...question, property: property(question.property) })) } } : {}) }; });
        views = first && made.length ? made : [...views, ...made];
        return { properties, views, ...(description === undefined ? {} : { metadata: { description } }), undo: { properties: current.properties, views: current.views } };
      }, `Changed the setup of “${node.label}”`);
      return { id: node.id, ...schemaOf(await metadata(node.id)) };
    },
  };
  return { ...api, journal, load, allowed: async id => Boolean((await load()).get(id)?.allowed) };
}

/** Takes back recorded changes, newest first. Stops with a message when the page changed since. */
export async function undoChanges(notes, entries) {
  // A restored version gets a new revision, so several changes of one page are followed by what they restored.
  const restored = new Map();
  for (const { undo, label } of [...entries].reverse()) {
    const changed = () => new Error(`“${label}” cannot be undone: it was changed again later. Use the version history of the page.`);
    if (undo.type === 'create') { try { await notes.remove(undo.id); } catch (error) { if (!/not found/i.test(error.message)) throw error; } }
    if (undo.type === 'save') { const { revision } = await notes.read(undo.id), last = restored.get(undo.id); if (revision !== undo.after && !(last?.now === revision && last.stands === undo.after)) throw changed(); const saved = await notes.restoreVersion({ id: undo.id, revision: undo.before }); restored.set(undo.id, { now: saved.revision, stands: undo.before }); }
    if (undo.type === 'rename') await notes.rename({ id: undo.id, label: undo.label });
    if (undo.type === 'move') { try { await notes.move({ id: undo.id, parentId: undo.parentId, beforeId: undo.beforeId }); } catch (error) { if (!/Invalid position/.test(error.message)) throw error; await notes.move({ id: undo.id, parentId: undo.parentId }); } }
    if (undo.type === 'trash') await notes.restore(undo.id);
    if (undo.type === 'comment') await notes.call('commentsRemove', { pageId: undo.id, threadId: undo.threadId });
    if (undo.type === 'patch') {
      const { database } = await notes.databasePage({ id: undo.id, metadataOnly: true });
      for (const row of undo.rows || []) {
        const { database: { rows: [now] } } = await notes.databaseRow({ id: undo.id, rowId: row.id });
        if (!now || Object.entries(row.after).some(([key, value]) => JSON.stringify(now.values[key] ?? null) !== JSON.stringify(value ?? null))) throw changed();
      }
      const last = restored.get(undo.id);
      if ((undo.properties || undo.views) && database.revision !== undo.after && last?.now !== database.revision) throw changed();
      const { revision } = await notes.databasePatch({ id: undo.id, revision: database.revision, ...(undo.properties ? { properties: undo.properties } : {}), ...(undo.views ? { views: undo.views } : {}), ...(undo.rows ? { rows: undo.rows.map(row => ({ id: row.id, values: row.before })) } : {}) }); restored.set(undo.id, { now: revision });
    }
  }
}
