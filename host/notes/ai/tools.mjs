import { Type } from 'typebox';
import { TYPES as COLUMN_TYPES } from './types.mjs';

// The notes tools offered to the AI chat, to agents, to the MCP server and (new names only) to Niwa.
const id = description => Type.String({ description: description || 'Page or database id, or its localflow-note:// link' });
const optional = Type.Optional, text = description => Type.String(description ? { description } : {});
const properties = Type.Record(Type.String(), Type.Unknown(), { description: 'Values by property name. Dates 2026-12-25 or "2026-12-25 → 2026-12-28", lists as arrays, relations by page title or id.' });
const column = Type.Object({ name: text(), type: Type.Union(COLUMN_TYPES.map(type => Type.Literal(type))), options: optional(Type.Array(Type.String())), formula: optional(text('For type formula')), target: optional(text('Database id, for type relation')), description: optional(text()) });
const view = Type.Object({ name: text(), type: Type.Union(['table', 'board', 'list', 'gallery', 'calendar', 'timeline'].map(type => Type.Literal(type))), groupBy: optional(text()), dateProperty: optional(text()), sorts: optional(Type.Array(Type.Object({ property: text(), direction: Type.Union([Type.Literal('asc'), Type.Literal('desc')]) }))) });
const condition = Type.Object({ operator: text('and / or for a group; else is, is_not, contains, not_contains, empty, not_empty, gt, gte, lt, lte, before, after, on_or_before, on_or_after'), property: optional(text()), value: optional(Type.Unknown()), filters: optional(Type.Array(Type.Unknown())) });
const quote = value => value ? `“${String(value).slice(0, 80)}”` : '';
const tool = (name, description, parameters, write, title, execute) => ({ name, description, parameters: Type.Object(parameters), write, title, execute });

export const NOTES_TOOLS = [
  tool('notes_search', 'Search pages and databases by title and content. Use this first to find sources.', { query: text(), limit: optional(Type.Integer({ minimum: 1, maximum: 50 })), parentId: optional(id('Only inside this page')) }, false, (args, value) => `Searched for ${quote(args.query)}${value ? ` · ${value.results.length} found` : ''}`, (access, args) => access.search(args)),
  tool('notes_list', 'List pages, databases and folders with their path.', { parentId: optional(id('Only inside this page')), limit: optional(Type.Integer({ minimum: 1, maximum: 1000 })), depth: optional(Type.Integer({ minimum: 1, maximum: 20 })) }, false, () => 'Listed pages', (access, args) => access.list(args)),
  tool('notes_read', 'Read one page as Markdown with its properties and subpages, or the properties and views of a database.', { id: id(), offset: optional(Type.Integer({ minimum: 0 })), comments: optional(Type.Boolean({ description: 'Include comment threads' })) }, false, (args, value) => value ? `Read ${quote(value.title)}` : 'Reading a page', (access, args) => access.read(args)),
  tool('notes_query', 'Read rows of a database with their property values. Use a view by name, a text search, a filter and sorts; page with offset.', { id: id('Database id'), view: optional(text()), search: optional(text()), filter: optional(condition), sorts: optional(Type.Array(Type.Object({ property: text(), direction: Type.Union([Type.Literal('asc'), Type.Literal('desc')]) }))), limit: optional(Type.Integer({ minimum: 1, maximum: 500 })), offset: optional(Type.Integer({ minimum: 0 })) }, false, (args, value) => value ? `Read ${value.rows.length} of ${value.total} rows of ${quote(value.database.title)}` : 'Reading rows', (access, args) => access.query(args)),
  tool('notes_backlinks', 'Pages that link to a page.', { id: id() }, false, () => 'Read links to the page', (access, args) => access.backlinks(args)),
  tool('notes_history', 'Saved versions of a page.', { id: id() }, false, () => 'Read the version history', (access, args) => access.history(args)),
  tool('notes_create', 'Create a page with Markdown content. A database as parent makes a row; its values go in properties.', { title: text(), markdown: optional(text()), parentId: optional(id('Parent page, folder or database')), properties: optional(properties) }, true, args => `Create the page ${quote(args.title)}`, (access, args) => access.create(args)),
  tool('notes_append', 'Add Markdown at the end (or start) of a page and keep everything that is there.', { id: id(), markdown: text(), position: optional(Type.Union([Type.Literal('start'), Type.Literal('end')])) }, true, () => 'Add text to a page', (access, args) => access.append(args)),
  tool('notes_replace', 'Replace an exact piece of text on a page and keep all formatting. Prefer this for corrections.', { id: id(), find: text('Exact text within one paragraph, without formatting signs'), replacement: text() }, true, () => 'Change text on a page', (access, args) => access.replace(args)),
  tool('notes_update', 'Replace the whole text of a page with new Markdown, or change its title. Colours, columns, embedded databases and other rich blocks are lost: use notes_append or notes_replace when they should stay.', { id: id(), markdown: optional(text()), title: optional(text()), revision: optional(text('Revision from notes_read')) }, true, () => 'Rewrite a page', (access, args) => access.update(args)),
  tool('notes_move', 'Move a page into another page, folder or database.', { id: id(), parentId: optional(id('New parent; omit for the top level')) }, true, () => 'Move a page', (access, args) => access.move(args)),
  tool('notes_trash', 'Move a page to the trash. The user can restore it.', { id: id() }, true, () => 'Move a page to the trash', (access, args) => access.trash(args)),
  tool('notes_restore_version', 'Bring back a saved version of a page.', { id: id(), revision: text('Revision from notes_history') }, true, () => 'Restore an earlier version', (access, args) => access.restoreVersion(args)),
  tool('notes_comment', 'Add a comment to a page.', { id: id(), text: text() }, true, () => 'Comment on a page', (access, args) => access.comment(args)),
  tool('notes_add_row', 'Add a row to a database, with values by property name and optional page text.', { id: id('Database id'), title: text(), properties: optional(properties), markdown: optional(text()) }, true, args => `Add the row ${quote(args.title)}`, (access, args) => access.addRow(args)),
  tool('notes_edit_row', 'Change property values of one database row.', { pageId: id('Page id of the row'), properties }, true, args => `Change ${Object.keys(args.properties || {}).join(', ')}`, (access, args) => access.editRow(args)),
  tool('notes_create_database', 'Create a database with properties, views and rows.', { title: text(), parentId: optional(id('Parent page or folder')), description: optional(text()), properties: Type.Array(column), views: optional(Type.Array(view)), rows: optional(Type.Array(Type.Object({ title: text(), properties: optional(properties), markdown: optional(text()) }))) }, true, args => `Create the database ${quote(args.title)}`, (access, args) => access.createDatabase(args)),
  tool('notes_change_database', 'Add, rename or remove properties of a database, or add views.', { id: id('Database id'), addProperties: optional(Type.Array(column)), renameProperties: optional(Type.Record(Type.String(), Type.String(), { description: 'Old name to new name' })), removeProperties: optional(Type.Array(Type.String())), addViews: optional(Type.Array(view)) }, true, () => 'Change the setup of a database', (access, args) => access.changeSchema(args)),
];

/** What the user sees before a change is allowed. */
export async function previewChange(access, name, args) {
  const value = { page: undefined, before: undefined, after: undefined, lines: [] };
  const target = args.id || args.pageId;
  if (target) { const found = await access.read({ id: target }).catch(() => null); if (found) { value.page = { id: found.id, title: found.title }; value.properties = found.properties; if (name === 'notes_update') { value.before = found.markdown; if (args.title) value.lines.push(`New title: ${args.title}`); } } }
  if (args.parentId) { const parent = await access.read({ id: args.parentId }).catch(() => null); if (parent) value.lines.push(`In: ${parent.title}`); }
  if (name === 'notes_replace') { value.before = args.find; value.after = args.replacement; }
  else if (args.markdown) value.after = args.markdown;
  else if (args.text) value.after = args.text;
  if (args.properties && !Array.isArray(args.properties)) for (const [key, next] of Object.entries(args.properties)) { const show = item => item === undefined || item === null || item === '' ? 'empty' : Array.isArray(item) ? item.join(', ') : typeof item === 'object' ? JSON.stringify(item) : String(item); value.lines.push(name === 'notes_edit_row' ? `${key}: ${show(value.properties?.[key])} → ${show(next)}` : `${key}: ${show(next)}`); }
  if (Array.isArray(args.properties)) value.lines.push(...args.properties.map(item => `Property: ${item.name} (${item.type})`));
  for (const item of args.addProperties || []) value.lines.push(`Add property: ${item.name} (${item.type})`);
  for (const [from, to] of Object.entries(args.renameProperties || {})) value.lines.push(`Rename property: ${from} → ${to}`);
  for (const item of args.removeProperties || []) value.lines.push(`Remove property and its values: ${item}`);
  for (const item of [...(args.views || []), ...(args.addViews || [])]) value.lines.push(`View: ${item.name} (${item.type})`);
  if (args.rows?.length) value.lines.push(`${args.rows.length} rows: ${args.rows.slice(0, 5).map(row => row.title).join(', ')}${args.rows.length > 5 ? ' …' : ''}`);
  delete value.properties; return value;
}
