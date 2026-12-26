// Direct imports with the user's own key, beside the file imports: Asana projects, Trello boards, Jira issues and
// monday.com boards become normal databases (each row a page with its description and comments), a Confluence space
// becomes a page tree. Runs in the import worker (import-worker.mjs) and returns the same bundle as readDocuments, so
// a second import of the same source updates the first one. The adapters that read the services are in
// host/notes/connect/ (asana.cjs, trello.cjs, services.cjs for Jira, monday.cjs, confluence.cjs).
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { documentOf, escapeHtml, markdownOf, markdownToHtml, normalizeHtml } from './html.mjs';
import { optionsOf } from './guess.mjs';
import { readDocuments } from './documents.mjs';
import { child, children, parseXml, textOf } from './xml.mjs';
import { serviceFiles } from './service-files.mjs';

const require = createRequire(import.meta.url);
const { services } = require('../connect/services.cjs');
const { patient, clean } = require('../connect/common.cjs');

export const serviceImports = ['asana', 'trello', 'jira', 'monday', 'confluence', 'granola'];
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 32);
const stamp = value => { const date = value ? new Date(value) : null; return date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined; };
const day = value => { const text = String(value || ''); return /^\d{4}-\d{2}-\d{2}/.test(text) ? { start: text.length > 10 && /T\d/.test(text) ? stamp(text) : text.slice(0, 10), end: null } : null; };
const people = text => String(text || '').split(',').map(name => name.trim()).filter(Boolean).map(name => ({ name }));
const plain = html => documentOf(html || '').body.textContent.replace(/\s+\n/g, '\n').trim();

/** The identity of a source: the same project, board, query or space keeps it, so that a newer import updates. */
export const serviceSourceId = (id, settings, source) => hash(`service\0${id}\0${settings.base || settings.subdomain || ''}\0${JSON.stringify(Object.entries(source || {}).sort())}`);

export async function readService({ id, settings, source, endpoints = {} }, sourceId, { label, progress = () => {} } = {}) {
  if (!serviceImports.includes(id)) throw new Error('This service cannot be imported.');
  const report = { pages: 0, databases: 0, rows: 0, assets: 0, links: 0, mediaLinks: 0, comments: 0, warnings: [], lost: [], missingLinks: [], sourceId }, extra = new Map();
  const lose = message => { if (report.lost.length < 2000 && !report.lost.includes(message)) report.lost.push(message); };
  const make = (key, title, kind = 'note') => ({ id: `import-${hash(`${sourceId}\0${key}`)}`, kind, label: clean(title, 300) || 'Untitled', children: [], ...(kind === 'note' ? { content: '', html: '' } : {}) });
  const link = value => /^(https?:|mailto:|tel:|localflow-asset:|localflow-note:)/i.test(value || '') ? value : '';
  const setHtml = (item, html) => { const document = documentOf(html || ''); normalizeHtml(document.body, link, report); for (const anchor of [...document.querySelectorAll('a:not([href])')]) anchor.replaceWith(...anchor.childNodes); item.html = document.body.innerHTML.trim(); item.content = markdownOf(document.body); };
  const database = (item, properties, rows, views, format) => { item.kind = 'database'; delete item.content; delete item.html; item.database = { id: item.id, properties, views, rows, source: { format } }; report.databases++; report.rows += rows.length; return item; };
  const call = work => patient(work);
  const adapter = services[id];
  if (!settings?.token) throw new Error('Enter the service key in Settings → Connections first.');

  if (id === 'granola') {
    const root = make('granola', label || 'Granola meetings');
    for await (const note of adapter.notes(settings, source, endpoints)) {
      const page = make(`granola\0${note.id}`, note.title);
      const participants = (note.attendees || []).map(entry => entry.name || entry.email).filter(Boolean);
      const date = stamp(note.calendar_event?.scheduled_start_time || note.created_at);
      let body = `<p>${escapeHtml([date, ...participants].filter(Boolean).join(' · '))}</p>`;
      body += note.summary_markdown ? markdownToHtml(note.summary_markdown) : `<p>${escapeHtml(note.summary_text || '')}</p>`;
      if (note.private_notes_markdown || note.private_notes_text) body += '<h2>Private notes</h2>' + (note.private_notes_markdown ? markdownToHtml(note.private_notes_markdown) : `<p>${escapeHtml(note.private_notes_text)}</p>`);
      if (note.transcript?.length) body += '<h2>Transcript</h2>' + note.transcript.map(line => `<p><strong>${escapeHtml(line.speaker?.name || line.speaker?.source || 'Speaker')}</strong> ${escapeHtml(line.text)}</p>`).join('');
      else if (!note.transcript) lose(`${page.label}: no transcript was available.`);
      if (note.attachments?.length) lose(`${page.label}: meeting photos stay in Granola.`);
      setHtml(page, body); page.sourceUrl = note.web_url; page.createdAt = stamp(note.created_at); page.updatedAt = stamp(note.updated_at);
      root.children.push(page); report.pages++;
      progress({ phase: 'Reading Granola notes', done: report.pages, total: report.pages + 1 });
    }
    if (!root.children.length) throw new Error('Granola returned no summarized notes. Check the date and key permissions.');
    report.pages++;
    return { items: [root], report, assets: [], extra: [] };
  }

  const downloads = serviceFiles({ id, settings, endpoints, adapter, sourceId, extra, report, lose });

  // ── Trello: the board as Trello's own export, read by the file importer. ──
  if (id === 'trello') {
    progress({ phase: 'Reading the board from Trello', done: 0, total: 1 });
    const board = await call(() => adapter.exportBoard(settings, source, endpoints));
    for (const card of board.cards || []) for (const file of card.attachments || []) {
      if (!file.isUpload) continue;
      const name = file.fileName || file.name || 'attachment';
      const address = `${adapter.api(endpoints)}/cards/${encodeURIComponent(card.id)}/attachments/${encodeURIComponent(file.id)}/download/${encodeURIComponent(name)}`;
      const url = await downloads.copy({ label: card.name }, name, address, file.bytes);
      if (url) file.url = url;
      file.isUpload = false;
    }
    const name = `${String(board.name || 'Trello board').replace(/[/\\]/g, ' ')}.json`, bytes = Buffer.from(JSON.stringify(board));
    const files = { names: [name], read: () => bytes, size: () => bytes.length, save: async () => {}, close() {} };
    const bundle = await readDocuments(files, sourceId, { label: label || board.name, progress, single: true });
    for (const item of bundle.items) if (item.kind === 'database') item.sourceUrl = board.url;
    bundle.extra = [...bundle.extra, ...extra]; bundle.report.assets += report.assets; bundle.report.lost.push(...report.lost);
    return bundle;
  }

  // ── Jira: issues of a project or a JQL query. ──
  if (id === 'jira') {
    const text = clean(source.query, 2000); if (!text) throw new Error('Enter a project key or a JQL query.');
    const jql = /^[A-Z][A-Z0-9_]+$/.test(text) ? `project = ${text} ORDER BY key ASC` : text, cloud = adapter.cloud(settings), base = adapter.base(settings), issues = []; let token, start = 0;
    const fields = 'summary,status,assignee,reporter,priority,issuetype,labels,duedate,created,updated,parent,description,comment,resolution,attachment';
    for (let page = 0; page < 100; page++) {
      const path = cloud ? `/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=100&fields=${fields}&expand=renderedFields${token ? `&nextPageToken=${encodeURIComponent(token)}` : ''}` : `/rest/api/2/search?jql=${encodeURIComponent(jql)}&maxResults=100&startAt=${start}&fields=${fields}&expand=renderedFields`;
      const { json } = await call(() => adapter.call(settings, path)); issues.push(...(json.issues || [])); start += (json.issues || []).length; token = json.nextPageToken;
      progress({ phase: 'Reading issues from Jira', done: issues.length, total: Math.max(issues.length, json.total || 0) });
      if (!(json.issues || []).length || issues.length >= 10_000 || (cloud ? json.isLast !== false || !token : start >= (json.total ?? 0))) break;
    }
    const item = make(`jira\0${jql}`, label || (/^[A-Z][A-Z0-9_]+$/.test(text) ? `${text} issues` : 'Jira issues'), 'database'), groups = { new: 'todo', indeterminate: 'in_progress', done: 'complete' }, colors = { todo: 'gray', in_progress: 'blue', complete: 'green' }, statuses = new Map();
    for (const issue of issues) { const status = issue.fields?.status; if (status?.name && !statuses.has(status.name)) { const group = groups[status.statusCategory?.key] || 'todo'; statuses.set(status.name, { name: status.name, color: colors[group], group }); } }
    item.children = issues.map(issue => {
      const fields = issue.fields || {}, rendered = issue.renderedFields || {}, page = make(`jira\0${issue.key}`, fields.summary || issue.key);
      setHtml(page, rendered.description || (typeof fields.description === 'string' ? `<p>${escapeHtml(fields.description).replace(/\n/g, '<br>')}</p>` : ''));
      const said = fields.comment?.comments || [], shown = rendered.comment?.comments || [];
      page.comments = said.map((entry, at) => ({ text: shown[at]?.body ? plain(shown[at].body) : typeof entry.body === 'string' ? entry.body : '', author: entry.author?.displayName, time: entry.created })).filter(entry => entry.text);
      report.comments += page.comments.length; page.createdAt = stamp(fields.created); page.updatedAt = stamp(fields.updated); page.sourceUrl = `${base}/browse/${issue.key}`; report.pages++; return page;
    });
    const rows = issues.map((issue, at) => { const fields = issue.fields || {}; return { id: item.children[at].id, pageId: item.children[at].id, values: { p0: clean(fields.summary, 2000) || issue.key, p1: issue.key, p2: fields.status?.name || null, p3: fields.issuetype?.name || null, p4: fields.priority?.name || null, p5: people(fields.assignee?.displayName), p6: people(fields.reporter?.displayName), p7: (fields.labels || []).map(String), p8: day(fields.duedate), p9: day(fields.created), p10: day(fields.updated), p11: fields.parent?.key || '', p12: `${base}/browse/${issue.key}`, p13: fields.resolution?.name || null } }; });
    const values = key => rows.map(row => row.values[key]).filter(Boolean);
    database(item, [{ id: 'p0', name: 'Summary', type: 'title' }, { id: 'p1', name: 'Key', type: 'text' }, { id: 'p2', name: 'Status', type: 'status', options: [...statuses.values()] }, { id: 'p3', name: 'Type', type: 'select', options: optionsOf(values('p3')) }, { id: 'p4', name: 'Priority', type: 'select', options: optionsOf(values('p4')) }, { id: 'p5', name: 'Assignee', type: 'person' }, { id: 'p6', name: 'Reporter', type: 'person' }, { id: 'p7', name: 'Labels', type: 'multi_select', options: optionsOf(rows.flatMap(row => row.values.p7)) }, { id: 'p8', name: 'Due', type: 'date' }, { id: 'p9', name: 'Created', type: 'date' }, { id: 'p10', name: 'Updated', type: 'date' }, { id: 'p11', name: 'Parent', type: 'text' }, { id: 'p12', name: 'Jira link', type: 'url' }, { id: 'p13', name: 'Resolution', type: 'select', options: optionsOf(values('p13')) }],
      rows, [{ id: 'board', name: 'Board', type: 'board', groupBy: 'p2', sorts: [], colors: [] }, { id: 'all', name: 'All issues', type: 'table', sorts: [], colors: [] }], 'jira');
    for (const [at, issue] of issues.entries()) {
      if (!issue.fields?.attachment?.length) continue;
      const page = item.children[at];
      const files = await downloads.append(page, issue.fields.attachment, file => [file.filename, cloud ? `${base}/rest/api/2/attachment/content/${encodeURIComponent(file.id)}?redirect=false` : file.content, file.size]);
      setHtml(page, page.html + files);
    }
    if (issues.some(issue => issue.fields?.parent)) report.warnings.push('Sub-tasks keep the key of their parent in the Parent column.'); item.sourceUrl = base;
    return { items: [item], report, assets: [], extra: [...extra] };
  }

  // ── Asana: the tasks of a project, by section, with subtasks and comments. ──
  if (id === 'asana') {
    const project = adapter.project(source), fields = 'name,dependencies.gid,html_notes,notes,completed,assignee.name,due_on,due_at,start_on,created_at,modified_at,memberships.section.name,memberships.project.gid,tags.name,custom_fields.name,custom_fields.display_value,custom_fields.resource_subtype,custom_fields.number_value,num_subtasks,permalink_url';
    const { data: info } = await call(() => adapter.call(settings, `/projects/${project}?opt_fields=name,notes,permalink_url`, endpoints)), tasks = []; let offset = '';
    for (let page = 0; page < 100; page++) {
      const json = await call(() => adapter.call(settings, `/projects/${project}/tasks?opt_fields=${fields}&limit=100${offset ? `&offset=${encodeURIComponent(offset)}` : ''}`, endpoints)); tasks.push(...(json.data || []));
      progress({ phase: 'Reading tasks from Asana', done: tasks.length, total: tasks.length + (json.next_page ? 100 : 0) }); offset = json.next_page?.offset; if (!offset || tasks.length >= 10_000) break;
    }
    const item = make(`asana\0${project}`, label || info.name || 'Asana project', 'database'), custom = new Map();
    for (const task of tasks) for (const field of task.custom_fields || []) if (field.name && !custom.has(field.name)) custom.set(field.name, { id: `c${custom.size}`, name: clean(field.name, 200), type: field.resource_subtype === 'number' ? 'number' : field.resource_subtype === 'enum' ? 'select' : field.resource_subtype === 'multi_enum' ? 'multi_select' : 'text' });
    item.children = [];
    for (const [at, task] of tasks.entries()) {
      const page = make(`asana\0${task.gid}`, task.name); let body = task.html_notes ? task.html_notes.replace(/^<body>|<\/body>$/g, '') : task.notes ? `<p>${escapeHtml(task.notes).replace(/\n/g, '<br>')}</p>` : '';
      if (task.num_subtasks) { const { data: subtasks } = await call(() => adapter.call(settings, `/tasks/${task.gid}/subtasks?opt_fields=name,completed,assignee.name,due_on&limit=100`, endpoints)); if (subtasks?.length) body += `<h3>Subtasks</h3><ul data-type="taskList">${subtasks.map(entry => `<li data-type="taskItem" data-checked="${Boolean(entry.completed)}">${escapeHtml(entry.name)}${entry.assignee?.name ? ` · ${escapeHtml(entry.assignee.name)}` : ''}${entry.due_on ? ` · due ${entry.due_on}` : ''}</li>`).join('')}</ul>`; }
      try { body += await downloads.asana(page, task.gid); }
      catch (error) {
        if (error.retryAfter || error.status === 429) throw error;
        lose(`${page.label}: Asana attachments could not be listed.`);
      }
      setHtml(page, body);
      const { data: stories } = await call(() => adapter.call(settings, `/tasks/${task.gid}/stories?opt_fields=type,resource_subtype,text,created_by.name,created_at&limit=100`, endpoints));
      page.comments = (stories || []).filter(story => story.type === 'comment' || story.resource_subtype === 'comment_added').map(story => ({ text: story.text, author: story.created_by?.name, time: story.created_at })).filter(entry => entry.text);
      report.comments += page.comments.length; page.createdAt = stamp(task.created_at); page.updatedAt = stamp(task.modified_at); page.sourceUrl = task.permalink_url; report.pages++; item.children.push(page);
      if (at % 10 === 0) progress({ phase: 'Reading comments from Asana', done: at + 1, total: tasks.length });
    }
    const sectionOf = task => task.memberships?.find(entry => entry.project?.gid === project && entry.section?.name)?.section?.name || task.memberships?.find(entry => entry.section?.name)?.section?.name || null;
    const rows = tasks.map((task, at) => {
      const values = { p0: clean(task.name, 2000) || 'Untitled', p1: sectionOf(task), p2: Boolean(task.completed), p3: people(task.assignee?.name), p4: day(task.due_at || task.due_on), p5: day(task.start_on), p6: (task.tags || []).map(tag => tag.name).filter(Boolean), p7: day(task.created_at), p8: day(task.modified_at), p9: task.permalink_url || null };
      for (const field of task.custom_fields || []) { const own = custom.get(field.name); if (!own) continue; values[own.id] = own.type === 'number' ? (field.number_value ?? null) : own.type === 'multi_select' ? String(field.display_value || '').split(',').map(part => part.trim()).filter(Boolean) : field.display_value || null; }
      return { id: item.children[at].id, pageId: item.children[at].id, values };
    });
    const extraProps = [...custom.values()].map(property => ['select', 'multi_select'].includes(property.type) ? { ...property, options: optionsOf(rows.flatMap(row => [row.values[property.id]].flat()).filter(Boolean)) } : property);
    database(item, [{ id: 'p0', name: 'Name', type: 'title' }, { id: 'p1', name: 'Section', type: 'select', options: optionsOf(rows.map(row => row.values.p1).filter(Boolean)) }, { id: 'p2', name: 'Completed', type: 'checkbox' }, { id: 'p3', name: 'Assignee', type: 'person' }, { id: 'p4', name: 'Due', type: 'date' }, { id: 'p5', name: 'Start', type: 'date' }, { id: 'p6', name: 'Tags', type: 'multi_select', options: optionsOf(rows.flatMap(row => row.values.p6)) }, { id: 'p7', name: 'Created', type: 'date' }, { id: 'p8', name: 'Updated', type: 'date' }, { id: 'p9', name: 'Asana link', type: 'url' }, ...extraProps],
      rows, [{ id: 'board', name: 'Board', type: 'board', groupBy: 'p1', sorts: [], colors: [] }, { id: 'all', name: 'All tasks', type: 'table', sorts: [], colors: [] }], 'asana');
    if (info.notes) item.database.description = clean(info.notes, 2000); item.sourceUrl = info.permalink_url;
    if (tasks.some(task => Array.isArray(task.dependencies))) {
      const byGid = new Map(tasks.map((task, at) => [task.gid, rows[at]]));
      const dependencies = { blockedBy: 'blockedBy', blocking: 'blocking', shift: 'none', dateProperty: 'p4' };
      item.database.dependencies = dependencies;
      item.database.properties.push(
        { id: 'blockedBy', name: 'Blocked by', type: 'relation', target: item.id, inverse: 'blocking' },
        { id: 'blocking', name: 'Blocking', type: 'relation', target: item.id, inverse: 'blockedBy' });
      for (const row of rows) Object.assign(row.values, { blockedBy: [], blocking: [] });
      for (const [at, task] of tasks.entries()) for (const dependency of task.dependencies || []) {
        const before = byGid.get(dependency.gid), after = rows[at];
        if (!before || before === after) { lose(`${task.name}: a dependency outside this project or on itself was skipped.`); continue; }
        if (after.values.blockedBy.includes(before.id)) continue;
        after.values.blockedBy.push(before.id); before.values.blocking.push(after.id);
      }
    }
    report.warnings.push('Asana section order may differ.');
    return { items: [item], report, assets: [], extra: [...extra] };
  }

  // ── monday.com: a board with groups, columns, subitems and updates. ──
  if (id === 'monday') {
    const { board, items } = await adapter.exportBoard(settings, source, endpoints, progress);
    const item = make(`monday\0${board.id}`, label || board.name || 'monday.com board', 'database'), types = { status: 'select', color: 'select', dropdown: 'multi_select', tags: 'multi_select', date: 'date', timeline: 'date', numbers: 'number', numeric: 'number', rating: 'number', people: 'person', multiple_person: 'person', person: 'person', checkbox: 'checkbox', boolean: 'checkbox', link: 'url', email: 'email', phone: 'phone', text: 'text', long_text: 'text' };
    const columns = board.columns.filter(column => column.type !== 'name' && column.type !== 'subtasks' && column.type !== 'subitems').slice(0, 100).map((column, at) => ({ ...column, key: `m${at}`, kind: types[column.type] || 'text' }));
    const groups = new Map(board.groups.map(group => [group.id, group.title])), parse = value => { try { return value ? JSON.parse(value) : null; } catch { return null; } };
    const value = (column, entry) => {
      if (!entry) return column.kind === 'checkbox' ? false : column.kind === 'person' || column.kind === 'multi_select' ? [] : null; const raw = parse(entry.value), text = entry.text || '';
      switch (column.kind) {
        case 'select': return text || null; case 'multi_select': return text.split(',').map(part => part.trim()).filter(Boolean); case 'person': return people(text);
        case 'number': return text === '' || !Number.isFinite(Number(text)) ? null : Number(text); case 'checkbox': return raw?.checked === true || raw?.checked === 'true';
        case 'url': return raw?.url || text || null;
        case 'date': if (column.type === 'timeline') return raw?.from ? { start: raw.from, end: raw.to || null } : null; return raw?.date ? { start: raw.time ? stamp(`${raw.date}T${raw.time}Z`) : raw.date, end: null } : day(text);
        default: return text || null;
      }
    };
    item.children = items.map(entry => {
      const page = make(`monday\0${entry.id}`, entry.name); let body = '';
      if (entry.subitems?.length) body += `<h3>Subitems</h3><ul data-type="taskList">${entry.subitems.map(sub => { const state = (sub.column_values || []).find(value => value.type === 'status')?.text || ''; return `<li data-type="taskItem" data-checked="${/^(done|complete|completed|finished)$/i.test(state)}">${escapeHtml(sub.name)}${state ? ` · ${escapeHtml(state)}` : ''}</li>`; }).join('')}</ul>`;
      setHtml(page, body); page.comments = (entry.updates || []).map(update => ({ text: update.text_body || plain(update.body), author: update.creator?.name, time: update.created_at })).filter(update => update.text).reverse();
      report.comments += page.comments.length; page.createdAt = stamp(entry.created_at); page.updatedAt = stamp(entry.updated_at); report.pages++; return page;
    });
    const rows = items.map((entry, at) => { const byId = new Map((entry.column_values || []).map(value => [value.id, value])); return { id: item.children[at].id, pageId: item.children[at].id, values: { name: clean(entry.name, 2000) || 'Untitled', group: groups.get(entry.group?.id) || null, ...Object.fromEntries(columns.map(column => [column.key, value(column, byId.get(column.id))])) } }; });
    const labelsOf = column => { const settingsOf = parse(column.settings_str) || {}, labels = settingsOf.labels ? Object.values(settingsOf.labels) : []; return (Array.isArray(settingsOf.labels) ? settingsOf.labels.map(label => label.name) : labels).filter(name => typeof name === 'string' && name); };
    const properties = [{ id: 'name', name: 'Name', type: 'title' }, { id: 'group', name: 'Group', type: 'select', options: board.groups.map((group, at) => ({ name: group.title, color: optionsOf(board.groups.map(entry => entry.title))[at].color })) },
      ...columns.map(column => ({ id: column.key, name: clean(column.title, 200) || 'Column', type: column.kind, ...(['select', 'multi_select'].includes(column.kind) ? { options: optionsOf([...labelsOf(column), ...rows.flatMap(row => [row.values[column.key]].flat()).filter(entry => typeof entry === 'string')]) } : {}) }))];
    const status = columns.find(column => column.type === 'status');
    database(item, properties, rows, [{ id: 'table', name: 'Main table', type: 'table', sorts: [], colors: [], group: { property: 'group' } }, ...(status ? [{ id: 'board', name: 'Kanban', type: 'board', groupBy: status.key, sorts: [], colors: [] }] : [])], 'monday');
    if (board.description) item.database.description = clean(board.description, 2000); item.sourceUrl = board.url;
    const odd = [...new Set(columns.filter(column => !types[column.type]).map(column => column.type))]; if (odd.length) report.warnings.push(`Columns of the kinds ${odd.join(', ')} were taken over as text.`);
    for (const [at, entry] of items.entries()) {
      const page = item.children[at];
      const assets = new Map([...(entry.assets || []), ...(entry.updates || []).flatMap(update => update.assets || [])].map(asset => [asset.id, asset]));
      if (assets.size) setHtml(page, page.html + await downloads.append(page, assets.values(), file => [file.name, file.public_url, file.file_size]));
    }
    if (odd.some(type => ['formula', 'mirror'].includes(type))) lose('Formulas and mirrored columns keep their last value as text.');
    return { items: [item], report, assets: [], extra: [...extra] };
  }

  // ── Confluence: a space or a page with everything below it, as a page tree. ──
  const exported = await call(() => adapter.exportSpace(settings, source, progress)), { space, pages } = exported;
  if (!pages.length) throw new Error('There are no pages to import here.');
  const root = make(`confluence\0${space.key}`, label || space.name || space.key), byId = new Map(), byTitle = new Map();
  for (const entry of pages) { const page = make(`confluence\0${entry.id}`, entry.title); page.createdAt = stamp(entry.createdAt); page.updatedAt = stamp(entry.updatedAt); page.sourceUrl = entry.url; byId.set(entry.id, page); if (!byTitle.has(entry.title.toLowerCase())) byTitle.set(entry.title.toLowerCase(), page); }
  let done = 0; const commentsFor = pages.length <= 500;
  for (const entry of pages) {
    const tree = parseXml(decodeEntities(entry.storage)), files = new Map();
    const page = byId.get(entry.id), referenced = new Set(attachmentsOf(tree));
    let other = '';
    try {
      for (const file of await call(() => exported.attachments(entry.id))) {
        const url = await downloads.copy(page, file.title, file.address, file.fileSize);
        if (!url) continue;
        files.set(file.title, url);
        if (!referenced.has(file.title)) other += downloads.link(file.title, url);
      }
    } catch (error) {
      if (error.retryAfter || error.status === 429) throw error;
      lose(`${entry.title}: the attachments could not be listed.`);
    }
    for (const name of referenced) if (!files.has(name)) lose(`${entry.title}: “${name}” was unavailable.`);
    const html = storageHtml(tree, { files, page: title => { const target = byTitle.get(String(title || '').toLowerCase()); if (target) { report.links++; return `localflow-note://${target.id}`; } report.missingLinks.push({ page: entry.title, target: title }); return ''; }, lost: what => lose(`${entry.title}: ${what}`) });
    setHtml(page, html + other); report.pages++;
    if (commentsFor) { try { page.comments = []; for (const comment of await call(() => exported.comments(entry.id))) { const text = textOf(parseXml(decodeEntities(comment.storage))).trim(); if (text) page.comments.push({ text, author: comment.author || await exported.person(comment.authorId), time: comment.time }); } report.comments += page.comments.length; } catch (error) { if (error.retryAfter || error.status === 429) throw error; lose(`${entry.title}: the comments could not be read (${error.message}).`); } }
    progress({ phase: 'Converting pages', done: ++done, total: pages.length });
  }
  if (!commentsFor) lose('Comments are read for spaces of up to 500 pages; they stay in Confluence here.');
  for (const entry of pages) { const parent = entry.parentId && byId.get(entry.parentId); (parent || root).children.push(byId.get(entry.id)); }
  root.html = `<p>Imported from the Confluence space ${escapeHtml(space.name || space.key)}.</p>`; root.content = `Imported from the Confluence space ${space.name || space.key}.`;
  return { items: [root], report, assets: [], extra: [...extra] };
}

// ── Confluence storage format (XHTML with ac: and ri: elements) to plain HTML. ──
const NAMED = { nbsp: '\u00a0', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', times: '×', laquo: '«', raquo: '»', deg: '°', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', egrave: 'è', agrave: 'à', aacute: 'á', oacute: 'ó', iacute: 'í', uacute: 'ú', ntilde: 'ñ', ccedil: 'ç', larr: '←', rarr: '→', uarr: '↑', darr: '↓', hearts: '♥', check: '✓', zwj: '\u200d', shy: '\u00ad' };
export const decodeEntities = text => String(text || '').replace(/&([a-zA-Z]+);/g, (full, name) => NAMED[name] ?? full);
const HTML = new Set(['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'strike', 'sub', 'sup', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'a', 'img', 'span', 'div', 'small', 'mark', 'caption']);
const KEEP = { a: ['href'], img: ['src', 'alt'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'], ol: ['start'] };
const CALLOUTS = new Set(['info', 'note', 'tip', 'warning', 'panel', 'success', 'error', 'callout']);
const SILENT = new Set(['toc', 'anchor', 'children', 'pagetree', 'recently-updated', 'contentbylabel', 'livesearch', 'create-from-template', 'space-details', 'profile', 'details-summary']);
const EMOJI = { smile: '🙂', sad: '🙁', cheeky: '😛', laugh: '😄', wink: '😉', 'thumbs-up': '👍', 'thumbs-down': '👎', information: 'ℹ️', tick: '✅', cross: '❌', warning: '⚠️', plus: '➕', minus: '➖', question: '❓', 'light-on': '💡', 'light-off': '💡', 'yellow-star': '⭐', 'red-star': '⭐', 'green-star': '⭐', 'blue-star': '⭐', heart: '❤️', 'broken-heart': '💔' };
export function attachmentsOf(tree) {
  const names = new Set(); const walk = node => { for (const item of node.children || []) { if (item.name === 'ac:image' || item.name === 'ac:link') { const file = child(item, 'ri:attachment'); if (file?.attrs['ri:filename'] && !child(file, 'ri:page')) names.add(file.attrs['ri:filename']); } walk(item); } };
  walk(tree); return [...names];
}
export function storageHtml(tree, { files = new Map(), page = () => '', lost = () => {} } = {}) {
  const inner = node => (node?.children || []).map(walk).join('');
  const param = (node, name) => textOf(children(node, 'ac:parameter').find(item => item.attrs['ac:name'] === name)).trim();
  function walk(node) {
    if (node.text !== undefined) return escapeHtml(node.text);
    const name = String(node.name || '').toLowerCase();
    if (HTML.has(name)) { const attrs = (KEEP[name] || []).map(key => node.attrs[key] !== undefined ? ` ${key}="${escapeHtml(node.attrs[key])}"` : '').join(''); return ['br', 'hr', 'img'].includes(name) ? `<${name}${attrs}>` : `<${name}${attrs}>${inner(node)}</${name}>`; }
    if (name === 'time') return escapeHtml(node.attrs.datetime || textOf(node));
    if (name === 'ac:structured-macro' || name === 'ac:macro') {
      const kind = String(node.attrs['ac:name'] || '').toLowerCase(), body = child(node, 'ac:rich-text-body'), text = textOf(child(node, 'ac:plain-text-body'));
      if (kind === 'code' || kind === 'noformat') { const language = param(node, 'language'); return `<pre><code${language ? ` class="language-${escapeHtml(language)}"` : ''}>${escapeHtml(text)}</code></pre>`; }
      if (CALLOUTS.has(kind)) { const title = param(node, 'title'); return `<aside>${title ? `<p><strong>${escapeHtml(title)}</strong></p>` : ''}${inner(body)}</aside>`; }
      if (kind === 'expand') return `<p><strong>${escapeHtml(param(node, 'title') || 'Details')}</strong></p>${inner(body)}`;
      if (kind === 'status') return `<code>${escapeHtml(param(node, 'title') || param(node, 'colour') || 'Status')}</code>`;
      if (kind === 'jira') return escapeHtml(param(node, 'key') || 'Jira issues');
      if (kind === 'quote') return `<blockquote>${inner(body)}</blockquote>`;
      if (SILENT.has(kind)) return '';
      if (body) return inner(body);
      if (text) return `<pre>${escapeHtml(text)}</pre>`;
      lost(`the macro “${kind || 'unknown'}” stays in Confluence.`); return '';
    }
    if (name === 'ac:image') {
      const file = child(node, 'ri:attachment'), address = child(node, 'ri:url')?.attrs['ri:value'], alt = escapeHtml(node.attrs['ac:alt'] || node.attrs['ac:title'] || '');
      const src = file ? files.get(file.attrs['ri:filename']) : /^https?:/i.test(address || '') ? address : ''; if (!src) { lost('a picture from another page stays in Confluence.'); return ''; }
      return `<img src="${escapeHtml(src)}" alt="${alt}">`;
    }
    if (name === 'ac:link') {
      const target = child(node, 'ri:page'), file = child(node, 'ri:attachment'), person = child(node, 'ri:user'), address = child(node, 'ri:url')?.attrs['ri:value'];
      const words = textOf(child(node, 'ac:plain-text-link-body')) || inner(child(node, 'ac:link-body')) || '';
      if (person) return escapeHtml(words || '@someone');
      const href = target ? page(target.attrs['ri:content-title']) : file ? files.get(file.attrs['ri:filename']) || '' : address || '', label = words || escapeHtml(target?.attrs['ri:content-title'] || file?.attrs['ri:filename'] || address || node.attrs['ac:anchor'] || '');
      return href ? `<a href="${escapeHtml(href)}">${label}</a>` : label;
    }
    if (name === 'ac:task-list') return `<ul data-type="taskList">${children(node, 'ac:task').map(task => `<li data-type="taskItem" data-checked="${textOf(child(task, 'ac:task-status')).trim() === 'complete'}">${inner(child(task, 'ac:task-body')) || '&nbsp;'}</li>`).join('')}</ul>`;
    if (name === 'ac:emoticon') return escapeHtml(node.attrs['ac:emoji-fallback'] || EMOJI[node.attrs['ac:name']] || '');
    if (name === 'ac:adf-extension') return inner(child(node, 'ac:adf-fallback'));
    if (name === 'ac:placeholder' || name.startsWith('ri:') || name === 'ac:parameter') return '';
    return inner(node);
  }
  return inner(tree);
}
