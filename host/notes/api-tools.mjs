import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { Type } from 'typebox';
import assetPath from './asset-path.cjs';
import { storeUploads } from './uploads.mjs';
import { findProperty } from './ai/values.mjs';

// More tools for the local API, its MCP server and the command line program: files of a page, the local people,
// page templates and views of databases, search with filters. Every tool goes through the same page grants as the
// others (access.read throws for a page that is not shared), and writing tools need a token that may write.
// execute(access, args, { notes, root, write }) — root is the notes folder.
const id = description => Type.String({ description: description || 'Page or database id, or its localflow-note:// link' });
const optional = Type.Optional, text = description => Type.String(description ? { description } : {});
const tool = (name, description, parameters, write, title, execute) => ({ name, description, parameters: Type.Object(parameters), write, title, execute });
const FILE_LIMIT = 10_000_000, assetsOf = value => [...new Set([...JSON.stringify(value ?? '').matchAll(/localflow-asset:\/\/[a-f0-9]{32}\/[^\s"'<>\\)]+/g)].map(match => match[0]))];
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.json': 'application/json', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.zip': 'application/zip', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const canChange = context => { if (!context.write) throw new Error('Only reading is allowed here.'); };
const cleanId = value => String(value || '').replace(/^localflow-note:\/\//, '').split(/[#?]/)[0];
async function databaseOf(access, context, value) { const found = await access.read({ id: value }); if (found.kind !== 'database') throw new Error(`“${found.title}” is not a database.`); return { found, metadata: (await context.notes.databasePage({ id: found.id, metadataOnly: true })).database }; }
async function filesOf(access, context, value) {
  const found = await access.read({ id: value }), page = found.kind === 'page' ? await context.notes.read(found.id) : null;
  const urls = assetsOf([page?.content, page?.document, page?.html, page?.presentation, found.properties]), files = [];
  for (const url of urls) { try { const file = assetPath.resolveAsset(context.root, url), info = await stat(file); files.push({ url, name: basename(file), type: TYPES[extname(file).toLowerCase()] || 'application/octet-stream', size: info.size }); } catch { files.push({ url, name: decodeURIComponent(url.split('/').pop()), missing: true }); } }
  return { page: { id: found.id, title: found.title }, files };
}
// Views are stored with property ids; the API speaks in property names.
const viewOut = (database, view) => { const name = key => database.properties.find(property => property.id === key)?.name; const filter = value => value && (value.filters ? { ...value, filters: value.filters.map(filter) } : { ...value, property: name(value.property) ?? value.property }); return { id: view.id, name: view.name, type: view.type, ...(view.sorts?.length ? { sorts: view.sorts.map(sort => ({ property: name(sort.property), direction: sort.direction })) } : {}), ...(view.filter ? { filter: filter(view.filter) } : {}), ...(view.groupBy || view.group?.property ? { groupBy: name(view.groupBy || view.group.property) } : {}), ...(view.dateProperty ? { dateProperty: name(view.dateProperty) } : {}), ...(view.defaultTemplate ? { defaultTemplate: view.defaultTemplate } : {}) }; };
const VIEW_TYPES = ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'chart', 'feed', 'map', 'form'];
const sorts = Type.Array(Type.Object({ property: text(), direction: Type.Union([Type.Literal('asc'), Type.Literal('desc')]) }));
const condition = Type.Object({ operator: text('and / or for a group; else is, is_not, contains, not_contains, empty, not_empty, gt, gte, lt, lte, before, after, on_or_before, on_or_after'), property: optional(text()), value: optional(Type.Unknown()), filters: optional(Type.Array(Type.Unknown())) });
async function patchViews(access, context, value, change, label) {
  canChange(context);
  for (let attempt = 0; ; attempt++) {
    const { found, metadata } = await databaseOf(access, context, value), views = change(structuredClone(metadata.views), metadata);
    try { await context.notes.databasePatch({ id: found.id, revision: metadata.revision, views }); return { database: { id: found.id, title: found.title }, label, views: views.map(view => viewOut(metadata, view)) }; }
    catch (error) { if (attempt === 2 || !/changed elsewhere/.test(error.message)) throw error; }
  }
}

export const API_TOOLS = [
  tool('notes_files', 'Files and pictures on a page or in the properties of a row: name, type, size and their localflow-asset:// address.', { id: id() }, false, (_, value) => value ? `Listed the files of “${value.page.title}”` : 'Listing files', (access, args, context) => filesOf(access, context, args.id)),
  tool('notes_file_read', 'Read one file of a page as base64 (at most 10 MB).', { id: id('The page the file is on'), url: text('localflow-asset:// address from notes_files') }, false, (_, value) => value ? `Read the file “${value.name}”` : 'Reading a file', async (access, args, context) => {
    const { files } = await filesOf(access, context, args.id), entry = files.find(file => file.url === args.url || decodeURIComponent(file.url) === decodeURIComponent(args.url));
    if (!entry) throw new Error('This file is not on that page.'); if (entry.missing) throw new Error(`“${entry.name}” cannot be found any more.`); if (entry.size > FILE_LIMIT) throw new Error(`“${entry.name}” is larger than 10 MB.`);
    return { ...entry, base64: (await readFile(assetPath.resolveAsset(context.root, entry.url))).toString('base64') };
  }),
  tool('notes_file_add', 'Put a file on a page (at most 10 MB): it is stored with the notes and shown at the end (or start) of the page; pictures appear as pictures.', { id: id(), name: text('File name with extension'), base64: text('The file, base64'), position: optional(Type.Union([Type.Literal('start'), Type.Literal('end')])) }, true, args => `Add the file “${String(args.name).slice(0, 80)}”`, async (access, args, context) => {
    canChange(context); const found = await access.read({ id: args.id }); if (found.kind !== 'page') throw new Error('Files can be added to pages only.');
    if (!/^[A-Za-z0-9+/=\s]+$/.test(args.base64)) throw new Error('Send the file as base64.'); const data = Buffer.from(args.base64, 'base64'); if (!data.length || data.length > FILE_LIMIT) throw new Error('Files must be 1 byte to 10 MB.');
    const [stored] = await storeUploads(context.root, [{ name: args.name, data: new Uint8Array(data) }]), label = stored.name.replace(/[[\]]/g, '');
    await access.append({ id: found.id, markdown: stored.mime.startsWith('image/') ? `![${label}](${stored.url})` : `[${label}](${stored.url})`, position: args.position || 'end' });
    return { page: { id: found.id, title: found.title }, url: stored.url, name: stored.name, type: stored.mime, size: stored.size };
  }),
  tool('notes_people', 'The people of this computer\'s notes: the user (name and color from Settings) and every name used in person properties of the shared databases. With a name: the rows, comments and pages of this person.', { name: optional(text()) }, false, args => args.name ? `Looked up “${args.name}”` : 'Listed people', async (access, args, context) => {
    if (args.name) return access.people({ name: args.name });
    const { settings } = await context.notes.call('workspaceRead', {}), people = new Map(), { pages } = await access.list({ limit: 1000, depth: 20 });
    for (const page of pages.filter(item => item.kind === 'database').slice(0, 100)) {
      const value = await context.notes.call('exportDatabase', { id: page.id }).catch(() => null); if (!value) continue;
      for (const property of value.properties.filter(item => ['person', 'created_by', 'last_edited_by'].includes(item.type))) for (const row of value.rows) for (const item of [row.values[property.id]].flat()) { const name = String(item?.name || item || '').trim(); if (name && !people.has(name.toLocaleLowerCase())) people.set(name.toLocaleLowerCase(), { name, ...(item?.email ? { email: item.email } : {}) }); }
    }
    return { me: { name: settings.user?.name || '', color: settings.user?.color || '' }, people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)) };
  }),
  tool('notes_templates', 'Page templates of a database: name, the id of the hidden template page and whether a view uses it for new rows.', { id: id('Database id') }, false, () => 'Listed templates', async (access, args, context) => {
    const { found, metadata } = await databaseOf(access, context, args.id);
    return { database: { id: found.id, title: found.title }, templates: (metadata.templates || []).map(item => ({ id: item.id, name: item.name, pageId: item.pageId, ...(item.repeat ? { repeat: item.repeat } : {}), defaultIn: metadata.views.filter(view => view.defaultTemplate === item.id).map(view => view.name) })) };
  }),
  tool('notes_template_read', 'Read the content of a page template as Markdown.', { id: id('Database id'), templateId: text() }, false, () => 'Read a template', async (access, args, context) => {
    const { metadata } = await databaseOf(access, context, args.id), found = (metadata.templates || []).find(item => item.id === args.templateId); if (!found) throw new Error('Template not found.');
    const page = await context.notes.read(found.pageId); return { id: found.id, name: found.name, markdown: page.content };
  }),
  tool('notes_template_create', 'Make a new page template in a database, optionally with Markdown content.', { id: id('Database id'), name: text(), markdown: optional(text()) }, true, args => `Create the template “${String(args.name).slice(0, 80)}”`, async (access, args, context) => {
    canChange(context); const { found } = await databaseOf(access, context, args.id), made = await context.notes.call('databaseTemplateCreate', { id: found.id, name: args.name });
    if (args.markdown) { const page = await context.notes.read(made.pageId); await context.notes.save({ id: page.id, label: page.label, revision: page.revision, content: args.markdown }); }
    return { database: { id: found.id, title: found.title }, template: { id: made.template.id, name: made.template.name, pageId: made.pageId } };
  }),
  tool('notes_template_remove', 'Remove a page template of a database.', { id: id('Database id'), templateId: text() }, true, () => 'Remove a template', async (access, args, context) => {
    canChange(context); const { found } = await databaseOf(access, context, args.id); await context.notes.call('databaseTemplateRemove', { id: found.id, templateId: args.templateId }); return { database: { id: found.id, title: found.title }, removed: args.templateId };
  }),
  tool('notes_views', 'Views of a database with their type, filter, sorts and grouping, by property name.', { id: id('Database id') }, false, () => 'Listed views', async (access, args, context) => { const { found, metadata } = await databaseOf(access, context, args.id); return { database: { id: found.id, title: found.title }, views: metadata.views.map(view => viewOut(metadata, view)) }; }),
  tool('notes_view_save', 'Add a view to a database, or change one by its id: name, type, filter, sorts, grouping, date property. Missing fields stay as they are.', { id: id('Database id'), viewId: optional(text('Omit to add a new view')), name: optional(text()), type: optional(Type.Union(VIEW_TYPES.map(type => Type.Literal(type)))), filter: optional(Type.Union([condition, Type.Null()])), sorts: optional(sorts), groupBy: optional(Type.Union([text(), Type.Null()])), dateProperty: optional(text()) }, true, args => args.viewId ? 'Change a view' : `Add the view “${String(args.name || args.type || 'Table').slice(0, 80)}”`, (access, args, context) => patchViews(access, context, args.id, (views, database) => {
    const property = name => findProperty(database, name).id, byName = item => item.filters ? { ...item, filters: item.filters.map(byName) } : { ...item, property: property(item.property) };
    const patch = { ...(args.name !== undefined ? { name: String(args.name).trim().slice(0, 100) || 'View' } : {}), ...(args.type ? { type: args.type } : {}), ...(args.filter !== undefined ? { filter: args.filter ? byName(args.filter) : undefined } : {}), ...(args.sorts ? { sorts: args.sorts.map(sort => ({ property: property(sort.property), direction: sort.direction })) } : {}), ...(args.groupBy !== undefined ? { groupBy: args.groupBy ? property(args.groupBy) : undefined, group: undefined } : {}), ...(args.dateProperty ? { dateProperty: property(args.dateProperty) } : {}) };
    if (!args.viewId) return [...views, { id: crypto.randomUUID(), name: 'Table', type: 'table', sorts: [], colors: [], ...patch }];
    if (!views.some(view => view.id === args.viewId)) throw new Error('View not found.'); return views.map(view => view.id === args.viewId ? Object.fromEntries(Object.entries({ ...view, ...patch }).filter(([, item]) => item !== undefined)) : view);
  }, args.viewId ? 'Changed a view' : 'Added a view')),
  tool('notes_view_remove', 'Remove a view of a database. The last view stays.', { id: id('Database id'), viewId: text() }, true, () => 'Remove a view', (access, args, context) => patchViews(access, context, args.id, views => { if (!views.some(view => view.id === args.viewId)) throw new Error('View not found.'); if (views.length === 1) throw new Error('A database keeps at least one view.'); return views.filter(view => view.id !== args.viewId); }, 'Removed a view')),
  tool('notes_find', 'Search with filters: only titles, only some kinds, inside a page, rows of a database, created or edited between dates; sorted by relevance, edit or creation time.', { query: optional(text()), titlesOnly: optional(Type.Boolean()), kinds: optional(Type.Array(Type.Union([Type.Literal('page'), Type.Literal('database'), Type.Literal('folder')]))), inside: optional(id('Only inside this page')), database: optional(id('Only rows of this database')), editedFrom: optional(text('2026-01-31')), editedTo: optional(text()), createdFrom: optional(text()), createdTo: optional(text()), sort: optional(Type.Union([Type.Literal('relevance'), Type.Literal('edited'), Type.Literal('created')])), limit: optional(Type.Integer({ minimum: 1, maximum: 100 })) }, false, (args, value) => `Searched${args.query ? ` for “${String(args.query).slice(0, 60)}”` : ''}${value ? ` · ${value.results.length} found` : ''}`, async (access, args, context) => {
    const tree = await access.load(), size = args.limit || 20, date = (value, end) => value ? new Date(`${value}${/T/.test(value) ? '' : end ? 'T23:59:59' : 'T00:00'}`).toISOString() : undefined;
    for (const key of ['inside', 'database']) if (args[key]) await access.read({ id: args[key] });
    const filters = { ...(args.titlesOnly ? { title: true } : {}), ...(args.kinds ? { kind: args.kinds.map(kind => kind === 'page' ? 'note' : kind) } : {}), ...(args.inside ? { in: cleanId(args.inside) } : {}), ...(args.database ? { database: cleanId(args.database) } : {}), ...(args.editedFrom ? { editedFrom: date(args.editedFrom) } : {}), ...(args.editedTo ? { editedTo: date(args.editedTo, true) } : {}), ...(args.createdFrom ? { createdFrom: date(args.createdFrom) } : {}), ...(args.createdTo ? { createdTo: date(args.createdTo, true) } : {}) };
    const { results } = await context.notes.call('search', { query: args.query || '', filters, ...(args.sort && args.sort !== 'relevance' ? { sort: args.sort } : {}), limit: 200 });
    return { results: results.filter(item => tree.get(item.id)?.allowed).slice(0, size).map(item => ({ id: item.id, title: item.title, kind: item.kind === 'note' ? 'page' : item.kind, path: (item.path || []).map(entry => entry.label).join(' / ') || undefined, snippet: item.snippet, updatedAt: item.updatedAt, url: `localflow-note://${item.id}${item.blockId ? `#block-${item.blockId}` : ''}` })) };
  }),
];
