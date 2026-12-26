// The further connections with the user's own key, against local stand-in servers with made-up data only: Asana,
// Trello, Figma, Zendesk, Salesforce, Dropbox, Box, Confluence, monday.com, Zoom links without a request; two-way Jira,
// GitHub and Asana with conflicts and failures; pull request activity as comments on tasks; direct imports into normal
// databases and page trees through the import job.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOperations } from '../host/link/operations.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { webStandIn } from './connect-standins.mjs';

const require = createRequire(import.meta.url);
const { createConnect } = require('../host/notes/connect/connect-host.cjs');
const { createImportHost } = require('../host/notes/import/import-host.cjs');
const { services } = require('../host/notes/connect/services.cjs');

const root = mkdtempSync(join(tmpdir(), 'localflow-connect-services-')), listeners = [], inbox = [];
const notes = createNotesService(root, change => { for (const listener of listeners) listener(change); });
const phone = createOperations({ directory: root, notes, transcriber: {} });
let vaultText = null; const vault = { read: async () => vaultText && JSON.parse(vaultText), write: async value => { vaultText = value ? JSON.stringify(value) : null; } };
const tests = [], test = (name, run) => tests.push([name, run]);
const flatten = items => items.flatMap(item => [item, ...flatten(item.children || [])]);
const json = (status, value, headers) => ({ status, json: value, headers });

// ── Made-up data at the stand-ins ──
const jiraIssue = { key: 'OPS-4', fields: { summary: 'Rotate keys', status: { name: 'To Do', statusCategory: { key: 'new' } }, assignee: null, duedate: null, issuetype: { name: 'Task' }, labels: [], created: '2026-12-01T00:00:00.000+0000', updated: '2026-12-04T00:00:00.000+0000' } };
const jiraStatuses = { 'To Do': 'new', 'In Progress': 'indeterminate', Done: 'done' }, jiraLog = [];
const asanaTasks = { 11: { gid: '11', name: 'Write launch plan', completed: false, assignee: null, due_on: null, memberships: [{ project: { gid: '900' }, section: { name: 'Planning' } }], tags: [{ gid: '42', name: 'launch' }], created_at: '2026-12-01T00:00:00Z', modified_at: '2026-12-02T00:00:00Z', permalink_url: 'https://app.asana.com/1/1/project/900/task/11', html_notes: '<body>Plan the <strong>launch</strong></body>', num_subtasks: 1, custom_fields: [{ name: 'Effort', resource_subtype: 'number', number_value: 3, display_value: '3' }] },
  12: { gid: '12', dependencies: [{ gid: '11' }], name: 'Book the venue', completed: true, assignee: { name: 'Kim Example' }, due_on: '2026-12-20', memberships: [{ project: { gid: '900' }, section: { name: 'Done' } }], tags: [], created_at: '2026-12-01T00:00:00Z', modified_at: '2026-12-03T00:00:00Z', permalink_url: 'https://app.asana.com/1/1/project/900/task/12', notes: 'Hall B', num_subtasks: 0, custom_fields: [] } };
let asanaBusy = 1, githubIssue = { number: 7, title: 'Broken link', state: 'open', assignees: [], labels: [], user: { login: 'robin' }, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', html_url: 'https://github.example.test/acme/rocket/issues/7' };
let zendeskBusy = 0, mondayBusy = 1;
const salesforceRecords = [{ attributes: { type: 'Opportunity' }, Id: '006000000000001AAA', Name: 'Made-up deal', StageName: 'Prospecting', Amount: 1200, CloseDate: '2027-01-31', Owner: { Name: 'Kim Example' }, CreatedDate: '2026-12-01T00:00:00.000+0000', LastModifiedDate: '2026-12-02T00:00:00.000+0000' }, { attributes: { type: 'Opportunity' }, Id: '006000000000002AAA', Name: 'Second deal', StageName: 'Closed Won', Amount: 800, CloseDate: '2026-12-15', Owner: null, CreatedDate: '2026-12-01T00:00:00.000+0000', LastModifiedDate: '2026-12-03T00:00:00.000+0000' }];
const storage = {
  101: '<p>Welcome to the made-up space&nbsp;handbook.</p><ac:structured-macro ac:name="info"><ac:parameter ac:name="title">Read first</ac:parameter><ac:rich-text-body><p>Be kind.</p></ac:rich-text-body></ac:structured-macro><p>See <ac:link><ri:page ri:content-title="Onboarding" /></ac:link>.</p><ac:image><ri:attachment ri:filename="map.png" /></ac:image>',
  102: '<h2>Day one</h2><ac:task-list><ac:task><ac:task-id>1</ac:task-id><ac:task-status>complete</ac:task-status><ac:task-body>Get a laptop</ac:task-body></ac:task><ac:task><ac:task-id>2</ac:task-id><ac:task-status>incomplete</ac:task-status><ac:task-body>Meet the team</ac:task-body></ac:task></ac:task-list><ac:structured-macro ac:name="code"><ac:parameter ac:name="language">bash</ac:parameter><ac:plain-text-body><![CDATA[npm ci && npm test]]></ac:plain-text-body></ac:structured-macro><ac:structured-macro ac:name="toc" />',
  103: '<p>Leaf page <ac:emoticon ac:name="smile" /></p>',
};
const pixel = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

const creations = [];
const web = await webStandIn({
  'POST /rest/api/3/issue': (req, body) => json(201, { key: 'OPS-30', fields: JSON.parse(body).fields }),
  'GET /rest/api/3/search/jql': () => ({ json: { isLast: true, issues: [{ key: 'OPS-30', fields: { summary: 'Cloud', description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] }, attachment: [{ id: '33', filename: 'cloud.pdf' }] } }] } }),
  'GET /rest/api/2/attachment/content/33': (req, body, url) => url.searchParams.get('redirect') === 'false' ? { text: 'Cloud file' } : json(404, {}),
  'GET /wiki/api/v2/spaces': () => ({ json: { results: [{ id: '1', name: 'Space', key: 'OPS' }] } }),
  'GET /wiki/api/v2/spaces/1/pages': () => ({ json: { results: [{ id: '2', title: 'Cloud page', body: { storage: { value: '<p>Hello</p>' } } }] } }),
  'GET /wiki/api/v2/pages/2/footer-comments': () => ({ json: { results: [] } }),
  'GET /wiki/api/v2/pages/2/attachments': () => ({ json: { results: [{ title: 'document.pdf', downloadLink: '/wiki/download/attachments/2/document.pdf' }] } }),
  'GET /wiki/download/attachments/2/document.pdf': () => ({ text: 'Cloud handbook' }),
  'GET /clickup/user': req => req.headers.authorization === 'madeup-click' ? { json: { user: { username: 'Kim' } } } : json(401, {}),
  'GET /clickup/task/ABC-2': (req, body, url) => url.searchParams.get('team_id') === '52' && url.searchParams.has('custom_task_ids') ? { json: { name: 'Order cake', status: { status: 'Baking', type: 'open' }, priority: { priority: 'high' } } } : json(404, {}),
  'GET /granola/notes': (req, body, url) => req.headers.authorization !== 'Bearer madeup-granola' ? json(401, {}) : url.searchParams.has('cursor') ? { json: { notes: [{ id: 'not_2' }] } } : { json: { notes: [{ id: 'not_1' }], hasMore: true, cursor: 'abc=' } },
  'GET /granola/notes/not_1': () => ({ json: { id: 'not_1', title: 'Launch chat', summary_markdown: '**Launch** on Monday', private_notes_text: 'Buy cake', transcript: [{ speaker: { source: 'microphone' }, text: 'Sounds good' }] } }),
  'GET /granola/notes/not_2': (req, body, url) => url.searchParams.has('include') ? json(413, {}) : { json: { id: 'not_2', title: 'Long chat', summary_text: 'Details' } },
  'GET /granola/notes/not_2/transcript': (req, body, url) => ({ json: url.searchParams.has('cursor') ? { transcript: [{ text: 'Last part' }] } : { transcript: [{ text: 'First part' }], cursor: 'two', hasMore: true } }),
  'POST /jira/rest/api/2/issue': (req, body) => {
    const { fields } = JSON.parse(body); creations.push(fields);
    if (fields.summary === 'Rate limited') return json(429, {}, { 'Retry-After': '60' });
    if (fields.summary === 'Uncertain') return { status: 503, text: 'Unavailable' };
    return json(201, { key: 'OPS-8' });
  },
  'POST /api/v3/repos/acme/rocket/issues': (req, body) => { creations.push(JSON.parse(body)); return json(201, { number: 97, html_url: 'https://github.example.test/acme/rocket/issues/97' }); },
  'POST /asana/tasks': (req, body) => { creations.push(JSON.parse(body).data); return json(201, { data: { gid: '55' } }); },
  'GET /asana/workspaces/1/tags': () => ({ json: { data: [{ gid: '98', name: 'new' }] } }),
  'GET /asana/attachments': (req, body, url) => ({ json: { data: url.searchParams.get('parent') === '11' ? [{ name: 'Launch.pdf', host: 'asana', download_url: web.url + '/asana/file?signature=temporary' }] : [] } }),
  'GET /asana/file': () => ({ text: 'Asana file' }),
  'GET /jira/file': req => req.headers.authorization === 'Bearer jira-madeup' ? { text: 'Jira file' } : json(403, {}),
  'GET /jira/redirect': () => ({ status: 302, headers: { Location: 'http://127.0.0.1:1/blocked' } }),
  'GET /monday/file': req => !req.headers.authorization ? { text: 'Monday file' } : json(403, {}),
  'GET /trello/cards/5f0000000000000000000001/attachments/f1/download/party.txt': req => req.headers.authorization?.includes('madeup-token') ? { text: 'Trello file' } : json(403, {}),
  'GET /cf/download/extra': () => ({ text: 'Confluence file' }),
  // Jira (Server form: a bearer token), with transitions and people.
  'GET /jira/rest/api/2/myself': () => ({ json: { displayName: 'Robin Example' } }),
  'GET /jira/rest/api/2/search': () => ({ json: { total: 1, issues: [{ ...jiraIssue, renderedFields: { description: '<p>Rotate the <b>made-up</b> keys.</p>' } }] } }),
  'GET /jira/rest/api/2/issue/OPS-4': () => ({ json: jiraIssue }),
  'PUT /jira/rest/api/2/issue/OPS-4': (request, body) => { const { fields } = JSON.parse(body); jiraLog.push(['edit', fields]); Object.assign(jiraIssue.fields, fields); return { status: 204, text: '' }; },
  'GET /jira/rest/api/2/issue/OPS-4/transitions': () => ({ json: { transitions: Object.keys(jiraStatuses).map((name, index) => ({ id: String(20 + index), name: `Move to ${name}`, to: { name } })).filter(step => step.to.name !== jiraIssue.fields.status.name) } }),
  'POST /jira/rest/api/2/issue/OPS-4/transitions': (request, body) => { const name = Object.keys(jiraStatuses)[Number(JSON.parse(body).transition.id) - 20]; jiraLog.push(['transition', name]); jiraIssue.fields.status = { name, statusCategory: { key: jiraStatuses[name] } }; return { status: 204, text: '' }; },
  'GET /jira/rest/api/2/user/assignable/search': (request, body, url) => ({ json: url.searchParams.get('username') === 'Kim Example' ? [{ name: 'kim', displayName: 'Kim Example' }] : [] }),
  'PUT /jira/rest/api/2/issue/OPS-4/assignee': (request, body) => { const { name } = JSON.parse(body); jiraLog.push(['assignee', name]); jiraIssue.fields.assignee = name ? { displayName: 'Kim Example' } : null; return { status: 204, text: '' }; },
  // GitHub (Enterprise form), issues that may be changed, and a pull request with comments and a review.
  'GET /api/v3/user': () => ({ json: { login: 'robin' } }),
  'GET /api/v3/repos/acme/rocket/issues': () => ({ json: [githubIssue, { number: 8, title: 'Fix TASK-1 thrust', state: 'open', pull_request: { merged_at: null }, user: { login: 'sam' }, assignees: [], labels: [], created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-05T00:00:00Z', html_url: 'https://github.example.test/acme/rocket/pull/8' }] }),
  'GET /api/v3/repos/acme/rocket/issues/7': () => ({ json: githubIssue }),
  'PATCH /api/v3/repos/acme/rocket/issues/7': (request, body) => { const change = JSON.parse(body); if (change.state === 'closed' && request.headers.authorization !== 'Bearer ghp_madeup') return json(403, { message: 'Resource not accessible by personal access token' }); githubIssue = { ...githubIssue, ...change, ...(change.labels ? { labels: change.labels.map(name => ({ name })) } : {}), ...(change.assignees ? { assignees: change.assignees.map(login => ({ login })) } : {}) }; return { json: githubIssue }; },
  'GET /api/v3/repos/acme/rocket/issues/8/comments': () => ({ json: [{ id: 501, user: { login: 'kim' }, body: 'Looks good, one question about the nozzle.', created_at: '2026-12-04T10:00:00Z', html_url: 'https://github.example.test/acme/rocket/pull/8#issuecomment-501' }] }),
  'GET /api/v3/repos/acme/rocket/pulls/8/reviews': () => ({ json: [{ id: 601, user: { login: 'sam' }, state: 'APPROVED', body: '', submitted_at: '2026-12-05T09:00:00Z', html_url: 'https://github.example.test/acme/rocket/pull/8#pullrequestreview-601' }] }),
  // Asana.
  'GET /asana/users/me': request => request.headers.authorization === 'Bearer 2/madeup-asana' ? { json: { data: { name: 'Robin Example' } } } : json(401, { errors: [{ message: 'Not Authorized' }] }),
  'GET /asana/projects/900': () => ({ json: { data: { gid: '900', workspace: { gid: '1' }, name: 'Launch', notes: 'A made-up launch', permalink_url: 'https://app.asana.com/1/1/project/900', archived: false, current_status_update: { status_type: 'at_risk' }, owner: { name: 'Kim Example' }, modified_at: '2026-12-04T00:00:00Z' } } }),
  'GET /asana/projects/900/tasks': (request, body, url) => { if (url.searchParams.get('opt_fields').includes('html_notes') && asanaBusy-- > 0) return json(429, { errors: [{ message: 'Rate limited' }] }, { 'Retry-After': '1' }); return { json: url.searchParams.get('offset') ? { data: [asanaTasks[12]], next_page: null } : { data: [asanaTasks[11]], next_page: { offset: 'page-2' } } }; },
  'GET /asana/tasks/*': (request, body, url) => { const [, , , gid, more] = url.pathname.split('/'); if (more === 'subtasks') return { json: { data: [{ gid: '13', name: 'Draft the agenda', completed: true }] } }; if (more === 'stories') return { json: { data: gid === '11' ? [{ type: 'comment', text: 'Started on it', created_by: { name: 'Kim Example' }, created_at: '2026-12-02T08:00:00Z' }, { type: 'system', text: 'moved to Planning' }] : [] } }; return { json: { data: { ...asanaTasks[gid], workspace: { gid: '1' } } } }; },
  'POST /asana/tasks/11/addTag': (req, body) => { asanaTasks[11].tags.push({ gid: JSON.parse(body).data.tag, name: 'new' }); return json(200, { data: {} }); },
  'POST /asana/tasks/11/removeTag': (req, body) => { asanaTasks[11].tags = asanaTasks[11].tags.filter(tag => tag.gid !== JSON.parse(body).data.tag); return json(200, { data: {} }); },
  'PUT /asana/tasks/*': (request, body, url) => { const gid = url.pathname.split('/')[3], { data } = JSON.parse(body); if ('assignee' in data) asanaTasks[gid].assignee = data.assignee ? { name: data.assignee === '77' ? 'Sam Example' : data.assignee } : null; if ('completed' in data) asanaTasks[gid].completed = data.completed; if ('notes' in data) asanaTasks[gid].notes = data.notes; if ('name' in data) asanaTasks[gid].name = data.name; if ('due_on' in data) asanaTasks[gid].due_on = data.due_on; return { json: { data: asanaTasks[gid] } }; },
  'GET /asana/workspaces/1/typeahead': (request, body, url) => ({ json: { data: url.searchParams.get('query') === 'Sam Example' ? [{ gid: '77', name: 'Sam Example' }] : [] } }),
  // Trello: key and token only in the Authorization header.
  'GET /trello/members/me': request => /oauth_consumer_key="madeup-key", oauth_token="madeup-token"/.test(request.headers.authorization || '') ? { json: { fullName: 'Robin Example' } } : json(401, { message: 'invalid key' }),
  'GET /trello/cards/AbCdEf12': () => ({ json: { name: 'Order balloons', idShort: 4, shortUrl: 'https://trello.com/c/AbCdEf12', list: { name: 'Doing' }, board: { name: 'Party' }, members: [{ fullName: 'Kim Example' }], labels: [{ name: 'shop' }], due: '2026-12-30T12:00:00.000Z', dueComplete: false, dateLastActivity: '2026-12-05T00:00:00.000Z' } }),
  'GET /trello/boards/BoArD123': (request, body, url) => ({ json: url.searchParams.get('cards') === 'all' ? { id: 'b1', name: 'Party', url: 'https://trello.com/b/BoArD123/party', lists: [{ id: 'l1', name: 'To do' }, { id: 'l2', name: 'Doing' }], cards: [{ id: '5f0000000000000000000001', name: 'Order balloons', idList: 'l2', labels: [{ name: 'shop' }], due: '2026-12-30T12:00:00.000Z', attachments: [{ id: 'f1', name: 'party.txt', isUpload: true, url: 'https://trello.com/party.txt' }], idMembers: ['m1'], shortUrl: 'https://trello.com/c/AbCdEf12', desc: 'Red and **blue**' }], members: [{ id: 'm1', fullName: 'Kim Example' }], checklists: [{ idCard: '5f0000000000000000000001', name: 'Colours', checkItems: [{ name: 'Red', state: 'complete', pos: 1 }] }], actions: [{ type: 'commentCard', data: { card: { id: '5f0000000000000000000001' }, text: 'Helium too?' }, memberCreator: { fullName: 'Sam Example' }, date: '2026-12-04T00:00:00.000Z' }] } : { name: 'Party', url: 'https://trello.com/b/BoArD123/party', lists: [{}, {}], dateLastActivity: '2026-12-05T00:00:00.000Z' } }),
  'GET /trello/boards/BoArD123/lists': () => ({ json: [{ id: 'l1', name: 'To do' }, { id: 'l2', name: 'Doing' }] }),
  'GET /trello/boards/BoArD123/cards/all': () => ({ json: [{ id: '5f0000000000000000000001', name: 'Order balloons', idList: 'l2', shortLink: 'AbCdEf12', shortUrl: 'https://trello.com/c/AbCdEf12', labels: [{ name: 'shop' }], members: [{ fullName: 'Kim Example' }], due: '2026-12-30T12:00:00.000Z', dateLastActivity: '2026-12-05T00:00:00.000Z' }, { id: '5f0000000000000000000002', name: 'Old card', closed: true, idList: 'l1', shortLink: 'ZyXwVu98', shortUrl: 'https://trello.com/c/ZyXwVu98', labels: [], members: [] }] }),
  // Figma.
  'GET /figma/me': request => request.headers['x-figma-token'] === 'figd_madeup' ? { json: { handle: 'robin' } } : json(403, { status: 403, err: 'Invalid token' }),
  'GET /figma/files/AbCdEfGhIjKlMn/meta': () => ({ json: { file: { name: 'Made-up app', folder_name: 'Mobile', editorType: 'figma', last_touched_at: '2026-12-06T00:00:00Z', last_touched_by: { handle: 'kim' }, creator: { handle: 'robin' } } } }),
  'GET /figma/projects/42/files': () => ({ json: { name: 'Mobile', files: [{ key: 'AbCdEfGhIjKlMn', name: 'Made-up app', last_modified: '2026-12-06T00:00:00Z' }, { key: 'ZzYyXxWwVvUu11', name: 'Icons', last_modified: '2026-12-01T00:00:00Z' }] } }),
  // Zendesk, with cursor pages and a first answer that asks to wait.
  'GET /zd/api/v2/users/me.json': request => request.headers.authorization === `Basic ${Buffer.from('agent@example.org/token:zd-madeup').toString('base64')}` ? { json: { user: { id: 5, name: 'Agent Example' } } } : { json: { user: { id: null, name: 'Anonymous user' } } },
  'GET /zd/api/v2/tickets/31.json': () => ({ json: { ticket: { id: 31, subject: 'Printer on fire', status: 'pending', priority: 'urgent', type: 'incident', requester_id: 8, assignee_id: 5, updated_at: '2026-12-06T00:00:00Z' }, users: [{ id: 8, name: 'Customer Example' }, { id: 5, name: 'Agent Example' }] } }),
  'GET /zd/api/v2/tickets.json': (request, body, url) => { if (zendeskBusy-- > 0) return json(429, { error: 'TooManyRequests' }, { 'Retry-After': '30' }); return { json: url.searchParams.get('page[after]') ? { tickets: [{ id: 32, subject: 'Login loop', status: 'open', tags: ['web'], assignee_id: null, requester_id: 8, created_at: '2026-12-02T00:00:00Z', updated_at: '2026-12-03T00:00:00Z' }], meta: { has_more: false }, links: {} } : { tickets: [{ id: 31, subject: 'Printer on fire', status: 'pending', priority: 'urgent', type: 'incident', tags: ['hardware'], assignee_id: 5, requester_id: 8, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-06T00:00:00Z' }], meta: { has_more: true }, links: { next: `${web.url}/zd/api/v2/tickets.json?page[size]=100&page[after]=c1` } } }; },
  'GET /zd/api/v2/users/show_many.json': () => ({ json: { users: [{ id: 5, name: 'Agent Example' }, { id: 8, name: 'Customer Example' }] } }),
  // Salesforce: versions, a query in two pages, a record.
  'GET /sf/services/data/': () => ({ json: [{ version: '67.0' }, { version: '68.0' }] }),
  'GET /sf/services/oauth2/userinfo': request => request.headers.authorization === 'Bearer 00Dmadeup!token' ? { json: { name: 'Robin Example' } } : json(401, [{ errorCode: 'INVALID_SESSION_ID', message: 'Session expired or invalid' }]),
  'GET /sf/services/data/v68.0/query': () => ({ json: { done: false, totalSize: 2, records: [salesforceRecords[0]], nextRecordsUrl: '/services/data/v68.0/query/01gMADEUP-1' } }),
  'GET /sf/services/data/v68.0/query/01gMADEUP-1': () => ({ json: { done: true, totalSize: 2, records: [salesforceRecords[1]] } }),
  'GET /sf/services/data/v68.0/sobjects/Opportunity/006000000000001AAA': () => ({ json: { ...salesforceRecords[0], IsWon: false } }),
  // Dropbox and Box.
  'POST /dropbox/sharing/get_shared_link_metadata': (request, body) => ({ json: JSON.parse(body).url.includes('/scl/fi/') ? { '.tag': 'file', name: 'budget.xlsx', size: 24576, server_modified: '2026-12-05T00:00:00Z', link_permissions: { resolved_visibility: { '.tag': 'team_only' } } } : { '.tag': 'folder', name: 'Photos' } }),
  'POST /dropbox/users/get_current_account': (request, body) => body === 'null' ? { json: { name: { display_name: 'Robin Example' } } } : json(400, { error_summary: 'bad body' }),
  'GET /box/shared_items': request => request.headers.boxapi === 'shared_link=https://app.box.com/s/madeuplink' ? { json: { type: 'file', name: 'contract.pdf', size: 120000, owned_by: { name: 'Kim Example' }, modified_at: '2026-12-04T00:00:00Z', path_collection: { entries: [{ name: 'All Files' }, { name: 'Legal' }] } } } : json(404, { message: 'Not Found' }),
  'GET /box/users/me': () => ({ json: { name: 'Robin Example' } }),
  // Confluence Server form.
  'GET /cf/rest/api/user/current': () => ({ json: { type: 'known', displayName: 'Robin Example' } }),
  'GET /cf/rest/api/space/DOC': () => ({ json: { key: 'DOC', name: 'Made-up handbook' } }),
  'GET /cf/rest/api/content': (request, body, url) => ({ json: url.searchParams.get('start') !== '0' ? { results: [] } : { results: [{ id: '101', title: 'Handbook', body: { storage: { value: storage[101] } }, ancestors: [], version: { when: '2026-12-04T00:00:00.000Z' }, history: { createdDate: '2026-12-01T00:00:00.000Z' }, _links: { webui: '/display/DOC/Handbook' } }, { id: '102', title: 'Onboarding', body: { storage: { value: storage[102] } }, ancestors: [{ id: '101' }], version: {} }, { id: '103', title: 'Leaf', body: { storage: { value: storage[103] } }, ancestors: [{ id: '101' }, { id: '102' }], version: {} }], _links: {} } }),
  'GET /cf/rest/api/content/101': () => ({ json: { id: '101', title: 'Handbook', status: 'current', space: { name: 'Made-up handbook' }, version: { when: '2026-12-04T00:00:00.000Z', by: { displayName: 'Kim Example' } }, _links: { webui: '/display/DOC/Handbook' } } }),
  'GET /cf/rest/api/content/*': (request, body, url) => { const [, , , , , id, , what] = url.pathname.split('/'); if (what === 'comment') return { json: { results: id === '102' ? [{ body: { storage: { value: '<p>Add the VPN step.</p>' } }, history: { createdDate: '2026-12-03T00:00:00.000Z', createdBy: { displayName: 'Sam Example' } } }] : [] } }; if (what === 'attachment') return { json: { results: id === '101' ? [{ title: 'guide.pdf', _links: { download: '/download/extra' } }, { title: 'map.png', _links: { download: '/download/attachments/101/map.png' } }] : [] } }; return json(404, {}); },
  'GET /cf/download/attachments/101/map.png': () => ({ type: 'image/png', body: pixel }),
  // monday.com GraphQL, with one answer that asks to wait.
  'POST /monday': (request, body) => {
    const { query, variables } = JSON.parse(body); if (request.headers['api-version'] !== '2026-10') return json(400, { errors: [{ message: 'API-Version missing' }] });
    if (query.includes('me {')) return { json: { data: { me: { name: 'Robin Example' } } } };
    if (mondayBusy-- > 0) return { json: { errors: [{ message: 'Complexity budget exhausted', extensions: { code: 'COMPLEXITY_BUDGET_EXHAUSTED', retry_in_seconds: 1 } }] } };
    const value = (id, type, text, raw) => ({ id, type, text, value: raw === undefined ? null : JSON.stringify(raw) });
    const item = (id, name, group, status, date, people, done) => ({ id, name, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', group: { id: group }, column_values: [value('status', 'status', status, {}), value('date4', 'date', date, { date }), value('person', 'people', people, {}), value('check', 'checkbox', done ? 'v' : '', done ? { checked: true } : null), value('num', 'numbers', '5', '5'), value('link', 'link', 'Spec - https://example.org/spec', { url: 'https://example.org/spec', text: 'Spec' })], subitems: id === '1' ? [{ id: '1a', name: 'Pick colours', column_values: [value('s', 'status', 'Done')] }] : [], updates: id === '1' ? [{ assets: [{ id: '22', name: 'roadmap.txt', public_url: web.url + '/monday/file' }], text_body: 'Kicked off', creator: { name: 'Kim Example' }, created_at: '2026-12-02T09:00:00Z' }] : [] });
    if (query.includes('next_items_page')) return { json: { data: { next_items_page: { cursor: null, items: [item('2', 'Launch site', 'g2', 'Working on it', '2027-01-10', '', false)] } } } };
    return { json: { data: { boards: variables.ids[0] === '555' ? [{ id: '555', name: 'Made-up roadmap', description: 'Plans', url: 'https://acme.monday.com/boards/555', columns: [{ id: 'name', title: 'Name', type: 'name' }, { id: 'status', title: 'Status', type: 'status', settings_str: JSON.stringify({ labels: { 0: 'Working on it', 1: 'Done', 2: 'Stuck' } }) }, { id: 'date4', title: 'Date', type: 'date' }, { id: 'person', title: 'Owner', type: 'people' }, { id: 'check', title: 'Approved', type: 'checkbox' }, { id: 'num', title: 'Points', type: 'numbers' }, { id: 'link', title: 'Spec', type: 'link' }, { id: 'subitems', title: 'Subitems', type: 'subtasks' }], groups: [{ id: 'g1', title: 'This month' }, { id: 'g2', title: 'Next month' }], items_page: { cursor: 'c-1', items: [item('1', 'Design review', 'g1', 'Done', '2026-12-20', 'Kim Example, Sam Example', true)] } }] : [] } } };
  },
});

const endpoints = { granola: web.url + '/granola', clickup: web.url + '/clickup', asana: `${web.url}/asana`, trello: `${web.url}/trello`, figma: `${web.url}/figma`, dropbox: `${web.url}/dropbox`, box: `${web.url}/box`, monday: `${web.url}/monday` };
const context = { directory: root, getNotes: async () => notes, onNotesChanged: listener => listeners.push(listener), inbox: async value => { inbox.push(value); } };
const connect = createConnect(context, { vault, endpoints, interval: 0, pushDelay: 50 });
let wake; const importer = createImportHost({ ...context, native: async () => [], notify: (_, event) => { if (['done', 'failed', 'question', 'cancelled'].includes(event.job.status)) wake?.(event.job); } });
Object.defineProperty(context, 'host', { value: { ...connect, ...importer } });
const imported = async value => { const ended = new Promise(resolve => { wake = resolve; }); await importer.importService(value); let job = await ended; if (job.status === 'question') { const again = new Promise(resolve => { wake = resolve; }); await importer.importDecide({ job: job.id, mode: 'update' }); job = await again; } return job; };
const until = async (check, what) => { for (let turn = 0; turn < 100; turn++) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 50)); } assert.fail(`timed out: ${what}`); };
const rowsOf = async id => (await notes.call('databasePage', { id, limit: 1000 })).rows;
const propertyOf = async (id, name) => (await notes.call('databaseSource', { id })).properties.find(property => property.name === name).id;
const requests = () => web.seen.length;

test('nothing leaves before a key is entered; Zoom links are read from the address alone', async () => {
  const before = requests();
  for (const id of ['asana', 'jira', 'granola', 'clickup']) assert.equal((await connect.connectTest({ service: id })).ok, false);
  for (const url of ['https://app.asana.com/0/900/11', 'https://trello.com/c/AbCdEf12', 'https://www.figma.com/design/AbCdEfGhIjKlMn/App', 'https://www.dropbox.com/scl/fi/abc/budget.xlsx', 'https://app.box.com/s/madeuplink']) assert.equal(await connect.connectPreview({ url }), null, url);
  const meeting = await connect.connectPreview({ url: 'https://acme.zoom.us/j/12345678901?pwd=madeup' });
  assert.deepEqual([meeting.service, meeting.state, meeting.number, meeting.details], ['zoom', 'Meeting', '123 4567 8901', ['passcode in the link', 'acme']]);
  assert.equal((await connect.connectPreview({ url: 'https://zoom.us/rec/share/abc' })).state, 'Recording'); assert.equal((await connect.connectPreview({ url: 'https://zoom.us/my/robin.example' })).number, 'robin.example');
  assert.equal(await connect.connectPreview({ url: 'https://zoom.us/pricing' }), null);
  assert.equal(requests(), before, 'no request left this computer');
  const state = await connect.connectState(); for (const id of ['asana', 'trello', 'figma', 'zendesk', 'salesforce', 'dropbox', 'box', 'confluence', 'monday']) assert.equal(state.services[id].configured, false, id);
  await assert.rejects(importer.importService({ service: 'asana', source: { project: '900' } }), /Set up Asana/);
});

test('Asana: live task and project links, a project as a synced database', async () => {
  assert.equal((await connect.connectSave({ service: 'asana', values: { token: 'wrong' } })).test.ok, false);
  const saved = await connect.connectSave({ service: 'asana', values: { token: '2/madeup-asana' } }); assert.equal(saved.test.account, 'Robin Example');
  const task = await connect.connectPreview({ url: 'https://app.asana.com/1/1/project/900/task/12' }); assert.deepEqual([task.kind, task.state, task.tone, task.title], ['task', 'Completed', 'green', 'Book the venue']); assert.ok(task.details.includes('assigned to Kim Example'));
  assert.equal((await connect.connectPreview({ url: 'https://app.asana.com/0/900/11/f' })).state, 'Planning');
  const project = await connect.connectPreview({ url: 'https://app.asana.com/0/900/list' }); assert.deepEqual([project.kind, project.state, project.tone], ['project', 'At risk', 'orange']);
  asanaBusy = 0; const added = await connect.connectSyncAdd({ kind: 'asana', source: { project: 'https://app.asana.com/1/1/project/900/list' } }); assert.equal(added.rows, 2);
  const rows = await rowsOf(added.databaseId), section = await propertyOf(added.databaseId, 'Section'); assert.deepEqual(rows.map(row => row.values[section]).sort(), ['Done', 'Planning']);
  assert.ok(web.seen.filter(entry => entry.path.startsWith('/asana/')).every(entry => entry.headers.authorization === 'Bearer 2/madeup-asana' || entry.path === '/asana/users/me'));
});

test('two-way Jira: status by transition, name, assignee and due date go back; off at first; a conflict keeps Jira and says so', async () => {
  await connect.connectSave({ service: 'jira', values: { base: `${web.url}/jira`, token: 'jira-madeup' } });
  const added = await connect.connectSyncAdd({ kind: 'jira', source: { query: 'OPS' } }), id = added.databaseId;
  const [stateId, titleId, peopleId, dueId] = await Promise.all(['State', 'Name', 'Assignees', 'Due'].map(name => propertyOf(id, name)));
  let row = (await rowsOf(id))[0]; assert.equal(row.values[stateId], 'To Do');
  // Off at first: a change here stays here.
  let source = await notes.call('databaseSource', { id }); await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [stateId]: 'In Progress' } }] });
  await connect.connectSyncRun({ id: added.id }); assert.equal(jiraLog.length, 0); assert.equal((await rowsOf(id))[0].values[stateId], 'To Do', 'one way: Jira wins');
  // On for status, name, assignee and due: changes go back a moment later through the transitions.
  const on = await connect.connectSyncWriteBack({ id: added.id, fields: ['state', 'title', 'assignees', 'due'] }); assert.deepEqual(on.syncs.find(sync => sync.id === added.id).writeBack.fields, ['state', 'title', 'assignees', 'due']);
  source = await notes.call('databaseSource', { id }); row = (await rowsOf(id))[0];
  await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [stateId]: 'In Progress', [titleId]: 'Rotate all keys', [peopleId]: ['Kim Example'], [dueId]: { start: '2027-01-15', end: null } } }] });
  await until(() => jiraIssue.fields.status.name === 'In Progress' && jiraIssue.fields.assignee, 'the change reaches Jira');
  assert.equal(jiraIssue.fields.summary, 'Rotate all keys'); assert.equal(jiraIssue.fields.duedate, '2027-01-15'); assert.deepEqual(jiraLog.map(entry => entry[0]).sort(), ['assignee', 'edit', 'transition']);
  // A status Jira offers no step to: not sent, stays here, one notice.
  await until(async () => !(await connect.connectSyncPush({ id: added.id })).sent, 'settled');
  source = await notes.call('databaseSource', { id }); await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [stateId]: 'Blocked' } }] });
  let result = await connect.connectSyncPush({ id: added.id }); assert.equal(result.failed, 1); assert.match(inbox.at(-1).text, /Not sent to Jira: OPS-4\. Jira offers no step to “Blocked”/); assert.equal(inbox.at(-1).title, 'Jira sync');
  await connect.connectSyncPush({ id: added.id }); assert.equal(inbox.filter(entry => /Blocked/.test(entry.text)).length, 1, 'the same failure is told once');
  await connect.connectSyncRun({ id: added.id }); assert.equal((await rowsOf(id))[0].values[stateId], 'Blocked', 'a change that was not sent stays here');
  assert.match((await connect.connectState()).syncs.find(sync => sync.id === added.id).writeError, /Blocked/);
  // Changed in both places: Jira wins, the value from here becomes a comment on the row.
  source = await notes.call('databaseSource', { id }); await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [stateId]: 'In Progress' } }] }); await connect.connectSyncPush({ id: added.id });
  await connect.connectSyncRun({ id: added.id }); jiraIssue.fields.summary = 'Rotate keys (changed in Jira)';
  source = await notes.call('databaseSource', { id }); await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [titleId]: 'Rotate keys (changed here)' } }] });
  result = await connect.connectSyncPush({ id: added.id }); assert.equal(result.conflicts, 1);
  assert.equal((await rowsOf(id))[0].values[titleId], 'Rotate keys (changed in Jira)');
  const threads = (await notes.call('commentsList', { pageId: row.pageId || row.id })).threads; assert.match(threads.at(-1).comments[0].text, /Jira's value was kept\. Name: Jira has “Rotate keys \(changed in Jira\)”, here it was “Rotate keys \(changed here\)”/);
  assert.match(inbox.at(-1).text, /changed in Jira and here at the same time/);
  // Two-way text preserves the lines. A cleared field must stay empty after another pull and push.
  await connect.connectSyncWriteBack({ id: added.id, fields: ['description', 'priority', 'labels'] });
  const [description, priority, labels] = await Promise.all(['Description', 'Priority', 'Labels'].map(name => propertyOf(id, name)));
  source = await notes.call('databaseSource', { id });
  await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [description]: 'One\nTwo', [priority]: 'High', [labels]: ['launch', 'blue'] } }] });
  await connect.connectSyncPush({ id: added.id });
  assert.equal(jiraIssue.fields.description, 'One\nTwo'); assert.equal(jiraIssue.fields.priority.name, 'High');
  assert.deepEqual(jiraIssue.fields.labels, ['blue', 'launch']);
  jiraIssue.fields.description = null; jiraIssue.fields.labels = []; jiraIssue.fields.priority = null;
  await connect.connectSyncRun({ id: added.id });
  assert.equal((await connect.connectSyncPush({ id: added.id })).sent, 0);
  const updated = (await rowsOf(id))[0].values;
  assert.ok(!updated[description] && !updated[priority] && !updated[labels]?.length);
  // Off again.
  const off = await connect.connectSyncWriteBack({ id: added.id, fields: [] }); assert.equal(off.syncs.find(sync => sync.id === added.id).writeBack, undefined);
});

test('two-way GitHub and Asana; GitHub pull request activity as comments on the task it names', async () => {
  await connect.connectSave({ service: 'github', values: { token: 'ghp_readonly', base: web.url } });
  const github = await connect.connectSyncAdd({ kind: 'github', source: { repos: 'acme/rocket' } }); await connect.connectSyncWriteBack({ id: github.id, fields: ['state', 'title', 'assignees', 'due'] });
  assert.deepEqual((await connect.connectState()).syncs.find(sync => sync.id === github.id).writeBack.fields, ['state', 'title', 'assignees'], 'GitHub has no due date');
  const id = github.databaseId, [stateId, titleId, peopleId, keyId] = await Promise.all(['State', 'Name', 'Assignees', 'ID'].map(name => propertyOf(id, name)));
  let row = (await rowsOf(id)).find(entry => entry.values[keyId] === 'acme/rocket#7'), source = await notes.call('databaseSource', { id });
  await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [titleId]: 'Broken link on the home page', [peopleId]: ['kim'] } }] });
  await connect.connectSyncPush({ id: github.id }); assert.equal(githubIssue.title, 'Broken link on the home page'); assert.deepEqual(githubIssue.assignees, [{ login: 'kim' }]);
  source = await notes.call('databaseSource', { id }); await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [stateId]: 'Closed' } }] });
  const refused = await connect.connectSyncPush({ id: github.id }); assert.equal(refused.failed, 1); assert.match(inbox.at(-1).text, /Not sent to GitHub: acme\/rocket#7\. The key has no access/);
  await connect.connectSave({ service: 'github', values: { token: 'ghp_madeup' } }); assert.equal((await connect.connectSyncPush({ id: github.id })).sent, 1); assert.equal(githubIssue.state, 'closed');

  // Pull request #8 names TASK-1: its comments and review become comments on that task, once.
  const { id: tasks } = await notes.call('create', { kind: 'database', label: 'Tasks' }); source = await notes.call('databaseSource', { id: tasks });
  await notes.call('databasePatch', { id: tasks, revision: source.revision, properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'tid', name: 'ID', type: 'unique_id', prefix: 'TASK' }, { id: 'st', name: 'Status', type: 'status', options: [{ name: 'Not started', group: 'todo' }, { name: 'In review', group: 'in_progress' }] }] });
  const task = (await notes.call('databasePageAction', { id: tasks, action: 'add', label: 'Thrust', values: {} })).rowId;
  await connect.connectSyncRule({ id: github.id, rule: { databaseId: tasks, idProperty: 'tid', statusProperty: 'st', open: 'In review', activity: true } });
  const pageId = (await notes.call('databaseRow', { id: tasks, rowId: task })).rows[0].pageId || task, said = async () => (await notes.call('commentsList', { pageId })).threads.map(thread => thread.comments[0]);
  let comments = await said(); assert.equal(comments.length, 3, JSON.stringify(comments));
  assert.ok(comments.some(entry => entry.by === 'kim (GitHub)' && /one question about the nozzle/.test(entry.text))); assert.ok(comments.some(entry => entry.by === 'sam (GitHub)' && /approved/.test(entry.text))); assert.ok(comments.some(entry => entry.by === 'GitHub' && /acme\/rocket#8 is open/.test(entry.text)));
  await connect.connectSyncRun({ id: github.id }); comments = await said(); assert.equal(comments.length, 3, 'nothing twice');

  // Asana: done, assignee by name, due date.
  const asana = (await connect.connectState()).syncs.find(sync => sync.kind === 'asana'); await connect.connectSyncWriteBack({ id: asana.id, fields: ['state', 'assignees', 'due'] });
  const aid = asana.databaseId, [aState, aPeople, aDue, aKey] = await Promise.all(['State', 'Assignees', 'Due', 'ID'].map(name => propertyOf(aid, name)));
  row = (await rowsOf(aid)).find(entry => entry.values[aKey] === '11'); source = await notes.call('databaseSource', { id: aid });
  await notes.call('databasePatch', { id: aid, revision: source.revision, rows: [{ id: row.id, values: { [aState]: 'Completed', [aPeople]: ['Sam Example'], [aDue]: { start: '2027-02-01', end: null } } }] });
  await until(() => asanaTasks[11].completed && asanaTasks[11].assignee?.name === 'Sam Example' && asanaTasks[11].due_on === '2027-02-01', 'the change reaches Asana');
});

test('Trello, Figma, Zendesk, Salesforce, Dropbox, Box and Confluence: live links and synced databases', async () => {
  await connect.connectSave({ service: 'trello', values: { key: 'madeup-key', token: 'madeup-token' } });
  const card = await connect.connectPreview({ url: 'https://trello.com/c/AbCdEf12/4-order-balloons' }); assert.deepEqual([card.kind, card.state, card.number], ['card', 'Doing', '#4']);
  assert.ok(web.seen.filter(entry => entry.path.startsWith('/trello/')).every(entry => !/key=|token=/.test(entry.search)), 'key and token never in the address');
  const board = await connect.connectSyncAdd({ kind: 'trello', source: { board: 'https://trello.com/b/BoArD123/party' } }); assert.equal(board.rows, 2);
  await connect.connectSave({ service: 'figma', values: { token: 'figd_madeup' } });
  const file = await connect.connectPreview({ url: 'https://www.figma.com/design/AbCdEfGhIjKlMn/Made-up-app?node-id=1-2' }); assert.deepEqual([file.kind, file.state, file.title], ['file', 'Design', 'Made-up app']); assert.ok(file.details.includes('edited by kim'));
  assert.equal((await connect.connectSyncAdd({ kind: 'figma', source: { project: 'https://www.figma.com/files/1/project/42/Mobile' } })).rows, 2);
  const zd = await connect.connectSave({ service: 'zendesk', values: { subdomain: `${web.url}/zd`, email: 'agent@example.org', token: 'zd-madeup' } }); assert.equal(zd.test.account, 'Agent Example');
  const ticket = await connect.connectPreview({ url: `${web.url}/zd/agent/tickets/31` }); assert.deepEqual([ticket.state, ticket.tone, ticket.number, ticket.subtitle], ['Pending', 'blue', '#31', 'from Customer Example']);
  // The first answer asks to wait: nothing is added, the message says so.
  zendeskBusy = 1; await assert.rejects(connect.connectSyncAdd({ kind: 'zendesk', source: {} }), /wait/);
  const tickets = await connect.connectSyncAdd({ kind: 'zendesk', source: {} }); assert.equal(tickets.rows, 2, 'two cursor pages');
  const people = await propertyOf(tickets.databaseId, 'Assignees'); assert.deepEqual((await rowsOf(tickets.databaseId)).map(row => row.values[people]).flat().filter(Boolean), ['Agent Example']);
  assert.equal(services.zendesk.base({ subdomain: 'acme' }), 'https://acme.zendesk.com');
  const sf = await connect.connectSave({ service: 'salesforce', values: { base: `${web.url}/sf`, token: '00Dmadeup!token' } }); assert.equal(sf.test.detail, 'Signed in as Robin Example · API 68.0');
  const deals = await connect.connectSyncAdd({ kind: 'salesforce', source: { query: 'Opportunity' } }); assert.equal(deals.rows, 2);
  const dealProps = (await notes.call('databaseSource', { id: deals.databaseId })).properties; assert.deepEqual(['Amount', 'Close Date', 'Stage Name', 'Owner'].map(name => dealProps.find(property => property.name === name)?.type), ['number', 'date', 'select', 'text']);
  assert.match(decodeURIComponent(web.seen.find(entry => entry.path === '/sf/services/data/v68.0/query').search), /SELECT Id, Name, StageName, Amount, CloseDate/);
  const host = new URL(web.url).host, record = await connect.connectPreview({ url: `https://${host}/lightning/r/Opportunity/006000000000001AAA/view` }); assert.deepEqual([record.state, record.title], ['Prospecting', 'Made-up deal']);
  await assert.rejects(connect.connectSyncAdd({ kind: 'salesforce', source: { query: 'SELECT Id FROM Account; DELETE' } }), /Only SELECT|object/);
  await connect.connectSave({ service: 'dropbox', values: { token: 'sl.madeup' } }); assert.equal((await connect.connectTest({ service: 'dropbox' })).account, 'Robin Example');
  const sheet = await connect.connectPreview({ url: 'https://www.dropbox.com/scl/fi/abc123/budget.xlsx?rlkey=x&dl=0' }); assert.deepEqual([sheet.kind, sheet.title, sheet.details[0]], ['file', 'budget.xlsx', '24 KB']);
  await connect.connectSave({ service: 'box', values: { token: 'box-madeup' } });
  const contract = await connect.connectPreview({ url: 'https://app.box.com/s/madeuplink' }); assert.deepEqual([contract.title, contract.subtitle], ['contract.pdf', 'Legal']);
  await connect.connectSave({ service: 'confluence', values: { base: `${web.url}/cf`, token: 'cf-madeup' } });
  const page = await connect.connectPreview({ url: `${web.url}/cf/pages/viewpage.action?pageId=101` }); assert.deepEqual([page.kind, page.title, page.subtitle], ['page', 'Handbook', 'Made-up handbook']);
});

test('imports with the own key: Asana, Trello, Jira, monday.com into databases, Confluence into a page tree; again updates', async () => {
  assert.equal((await connect.connectSave({ service: 'monday', values: { token: 'monday-madeup' } })).test.account, 'Robin Example');
  jiraIssue.fields.attachment = [{ filename: 'ops.txt', content: web.url + '/jira/file' }, { filename: 'redirect.txt', content: web.url + '/jira/redirect' }, { filename: 'foreign.txt', content: 'https://foreign.invalid/no' }, { filename: 'huge.txt', size: 25_000_001, content: web.url + '/jira/huge' }];
  asanaBusy = 1; let job = await imported({ service: 'asana', source: { project: '900' } }); assert.equal(job.status, 'done', job.error);
  let tree = flatten((await notes.list()).items), database = tree.find(item => item.label === 'Launch' && item.kind === 'database'); assert.ok(database, 'the project is a database');
  let data = await notes.call('databaseSource', { id: database.id }); assert.deepEqual(data.properties.map(property => property.name).slice(0, 4), ['Name', 'Section', 'Completed', 'Assignee']); assert.ok(data.properties.some(property => property.name === 'Effort' && property.type === 'number'));
  let rows = await rowsOf(database.id), plan = rows.find(row => row.values.p0 === 'Write launch plan'); const planPage = await notes.read(plan.pageId);
  assert.match(planPage.html, /localflow-asset:.*Launch.pdf/); assert.doesNotMatch(planPage.html, /temporary/);
  const asset = await phone('notes.asset', { noteId: plan.pageId, url: planPage.html.match(/localflow-asset:[^"]+/)[0] }, {});
  assert.ok(asset.answer.ok, asset.answer.error); assert.equal(asset.attachment.toString(), 'Asana file');
  const venue = rows.find(row => row.values.p0 === 'Book the venue');
  assert.deepEqual(venue.values[data.dependencies.blockedBy], [plan.id]); assert.deepEqual(plan.values[data.dependencies.blocking], [venue.id]);
  assert.match(planPage.content, /Plan the \*\*launch\*\*/); assert.match(planPage.content, /Draft the agenda/); assert.equal((await notes.call('commentsList', { pageId: plan.pageId })).threads[0].comments[0].by, 'Kim Example');
  assert.ok(web.seen.filter(entry => entry.path === '/asana/projects/900/tasks').length >= 3, 'the import waited after “429” and asked again');
  job = await imported({ service: 'asana', source: { project: '900' } }); assert.equal(job.status, 'done'); assert.equal(flatten((await notes.list()).items).filter(item => item.label === 'Launch').length, 1, 'a second import updates the first');

  job = await imported({ service: 'trello', source: { board: 'https://trello.com/b/BoArD123/party' } }); assert.equal(job.status, 'done', job.error);
  tree = flatten((await notes.list()).items); database = tree.find(item => item.label === 'Party' && item.kind === 'database'); rows = await rowsOf(database.id); assert.equal(rows.length, 1);
  assert.match((await notes.read(rows[0].pageId)).html, /localflow-asset:.*party.txt/);
  assert.equal((await notes.call('commentsList', { pageId: rows[0].pageId })).threads[0].comments[0].text, 'Helium too?');

  job = await imported({ service: 'jira', source: { query: 'OPS' } }); assert.equal(job.status, 'done', job.error);
  database = flatten((await notes.list()).items).find(item => item.label === 'OPS issues'); data = await notes.call('databaseSource', { id: database.id });
  assert.deepEqual(data.properties.find(property => property.name === 'Status').options.map(option => option.group), ['in_progress']); assert.equal((await rowsOf(database.id))[0].values.p1, 'OPS-4');

  assert.match((await notes.read((await rowsOf(database.id))[0].pageId)).html, /localflow-asset:.*ops.txt/);
  assert.equal(job.report.assets, 1); assert.ok(job.report.lost.length >= 3); assert.ok(!web.seen.some(request => request.path === '/jira/huge'));
  job = await imported({ service: 'monday', source: { board: 'https://acme.monday.com/boards/555/views/1' } }); assert.equal(job.status, 'done', job.error);
  database = flatten((await notes.list()).items).find(item => item.label === 'Made-up roadmap'); data = await notes.call('databaseSource', { id: database.id }); rows = await rowsOf(database.id);
  const named = name => data.properties.find(property => property.name === name); assert.deepEqual(['Status', 'Date', 'Owner', 'Approved', 'Points', 'Spec', 'Group'].map(name => named(name).type), ['select', 'date', 'person', 'checkbox', 'number', 'url', 'select']);
  const review = rows.find(row => row.values.name === 'Design review'); assert.deepEqual([review.values[named('Status').id], review.values[named('Group').id], review.values[named('Points').id], review.values[named('Approved').id], review.values[named('Spec').id]], ['Done', 'This month', 5, true, 'https://example.org/spec']);
  assert.deepEqual(review.values[named('Owner').id].map(person => person.name), ['Kim Example', 'Sam Example']); assert.equal(rows.length, 2, 'both item pages');
  assert.match((await notes.read(review.pageId)).html, /localflow-asset:.*roadmap.txt/);
  assert.match((await notes.read(review.pageId)).content, /Pick colours/); assert.equal((await notes.call('commentsList', { pageId: review.pageId })).threads[0].comments[0].text, 'Kicked off');

  job = await imported({ service: 'confluence', source: { space: 'DOC' } }); assert.equal(job.status, 'done', job.error);
  tree = flatten((await notes.list()).items); const space = tree.find(item => item.label === 'Made-up handbook'); assert.ok(space);
  const handbook = space.children.find(item => item.label === 'Handbook'), onboarding = handbook.children.find(item => item.label === 'Onboarding'); assert.ok(onboarding.children.some(item => item.label === 'Leaf'), 'the page tree stays');
  const first = await notes.read(handbook.id); assert.match(first.html, /localflow-note:\/\//); assert.match(first.html, /localflow-asset:\/\//); assert.match(first.html, /guide.pdf/); assert.match(first.html, /<aside/); assert.match(first.content, /space\u00a0handbook/, "&nbsp; is read");
  const second = await notes.read(onboarding.id); assert.match(second.html, /taskList/); assert.match(second.content, /npm ci && npm test/); assert.equal((await notes.call('commentsList', { pageId: onboarding.id })).threads[0].comments[0].by, 'Sam Example');
  assert.match((await notes.read(onboarding.children[0].id)).content, /🙂/);
  assert.ok(!JSON.stringify(job).includes('cf-madeup'), 'the key is not in the job');
});

test('GitHub and Asana edits send descriptions and labels using each service’s API', async () => {
  for (const kind of ['github', 'asana']) {
    const sync = (await connect.connectState()).syncs.find(entry => entry.kind === kind);
    await connect.connectSyncWriteBack({ id: sync.id, fields: ['description', 'labels'] });
    const id = sync.databaseId, source = await notes.call('databaseSource', { id });
    const prop = name => source.properties.find(property => property.name === name).id;
    const row = (await rowsOf(id)).find(row => row.values[prop('ID')] === (kind === 'asana' ? '11' : 'acme/rocket#7'));
    await notes.call('databasePatch', { id, revision: source.revision, rows: [{ id: row.id, values: { [prop('Description')]: 'Check details', [prop('Labels')]: ['new'] } }] });
    const result = await connect.connectSyncPush({ id: sync.id }); assert.equal(result.failed, 0);
    const current = kind === 'asana' ? asanaTasks[11] : githubIssue;
    assert.equal(current.notes || current.body, 'Check details');
    assert.deepEqual((current.tags || current.labels).map(tag => tag.name), ['new']);
    await connect.connectSyncRun({ id: sync.id });
    assert.equal((await connect.connectSyncPush({ id: sync.id })).sent, 0);
  }
});

test('Atlassian Cloud request paths, document descriptions and downloads against loopback', async () => {
  const { readService } = await import('../host/notes/import/services.mjs');
  const settings = { base: web.url, email: 'robin@example.test', token: 'cloud-madeup' };
  const jiraCloud = services.jira.cloud, wikiCloud = services.confluence.cloud;
  try {
    services.jira.cloud = services.confluence.cloud = () => true;
    const source = { query: 'OPS' };
    const issue = await services.jira.create(settings, source, { title: 'Cloud', description: 'One\nTwo' });
    assert.equal(issue.key, 'OPS-30');
    const post = web.seen.at(-1);
    assert.equal(post.headers.authorization, 'Basic ' + Buffer.from('robin@example.test:cloud-madeup').toString('base64'));
    assert.equal(JSON.parse(post.body).fields.description.content[1].content[0].text, 'Two');
    assert.equal((await services.jira.issues(settings, source)).items[0].description, 'Hi');
    for (const [id, bytes] of [['jira', 'Cloud file'], ['confluence', 'Cloud handbook']]) {
      const bundle = await readService({ id, settings, source }, '0'.repeat(32));
      assert.equal(bundle.report.assets, 1, JSON.stringify(bundle.report.lost));
      assert.equal(bundle.extra[0][1].toString(), bytes);
      assert.match(bundle.items[0].children[0].html, /localflow-asset:/);
    }
  } finally { services.jira.cloud = jiraCloud; services.confluence.cloud = wikiCloud; }
});

test('ClickUp uses personal authorization and Granola imports notes and paged transcripts', async () => {
  const url = 'https://app.clickup.com/t/52/ABC-2';
  assert.equal(await connect.connectPreview({ url }), null);
  await connect.connectSave({ service: 'clickup', values: { token: 'madeup-click' } });
  const card = await connect.connectPreview({ url });
  assert.equal(card.title, 'Order cake'); assert.equal(card.state, 'Baking');
  assert.match((await connect.connectPreview({ url: 'https://app.clickup.com/t/missing' })).title, /private/);
  await connect.connectSave({ service: 'granola', values: { token: 'madeup-granola' } });
  const job = await imported({ service: 'granola', source: { query: '2026-10-10' } }); assert.equal(job.status, 'done', job.error);
  const meetings = flatten((await notes.list()).items).find(item => item.label === 'Granola meetings');
  assert.equal(meetings.children.length, 2);
  assert.match((await notes.read(meetings.children[0].id)).content, /Launch[\s\S]*Buy cake[\s\S]*Sounds good/);
  assert.match((await notes.read(meetings.children[1].id)).content, /First part[\s\S]*Last part/);
});

test('per-source opt-in, existing rows stay local, bind once and never repeat an uncertain create after restart', async () => {
  assert.throws(() => services.jira.destination({ query: 'status = Open' }), /project key/);
  assert.equal(services.jira.destination({ query: 'status = Open' }, 'OPS'), 'OPS');
  assert.equal(services.github.destination({ repos: 'acme/rocket, example/ideas' }, 'example/ideas'), 'example/ideas');
  assert.throws(() => services.github.destination({ repos: 'acme/rocket, example/ideas' }, 'invalid/repo'), /repository/);
  const cloud = services.jira.payload({ base: 'https://test.atlassian.net' }, { description: 'One\nTwo' });
  assert.deepEqual(cloud.description.content.map(p => p.content[0].text), ['One', 'Two']);
  for (const [kind, source, key] of [['jira', { query: 'OPS' }, 'OPS-8'], ['github', { repos: 'acme/rocket' }, 'acme/rocket#97'], ['asana', { project: '900' }, '55']]) {
    const sync = await connect.connectSyncAdd({ kind, source }), id = sync.databaseId;
    const add = async (label, values = {}) => (await notes.call('databasePageAction', { id, action: 'add', label, values })).rowId;
    const start = creations.length;
    await add('Old local row');
    await connect.connectSyncWriteBack({ id: sync.id, fields: ['title'] });
    await connect.connectSyncWriteBack({ id: sync.id, fields: ['title', 'description', 'priority', 'labels'], create: true });
    assert.equal(creations.length, start);
    const values = { [await propertyOf(id, 'Description')]: 'First line\nSecond line' };
    values[await propertyOf(id, 'Labels')] = ['new'];
    if (kind === 'jira') values[await propertyOf(id, 'Priority')] = 'High';
    const rowId = kind === 'jira' ? (await phone('database.addRow', { id, label: 'New row', values }, {})).answer.value.rows[0].id : await add('New row', values);
    await Promise.all([connect.connectSyncPush({ id: sync.id }), connect.connectSyncPush({ id: sync.id })]);
    assert.equal(creations.length, start + 1, kind);
    const payload = creations.at(-1);
    assert.equal(payload.description || payload.body || payload.notes, 'First line\nSecond line');
    if (kind === 'asana') assert.deepEqual(payload.tags, ['98']); else assert.deepEqual(payload.labels, ['new']);
    if (kind === 'jira') { assert.equal(payload.priority.name, 'High'); assert.equal(payload.project.key, 'OPS'); }
    const row = (await rowsOf(id)).find(row => row.id === rowId);
    assert.equal(row.values[await propertyOf(id, 'ID')], key);
    await connect.connectSyncRun({ id: sync.id });
    assert.ok((await rowsOf(id)).some(row => row.id === rowId), 'created row remains visible while the index catches up');
    if (kind === 'jira') {
      await add('Uncertain'); await connect.connectSyncPush({ id: sync.id });
      const restarted = createConnect({ directory: root, getNotes: async () => notes }, { vault, endpoints, interval: 0 });
      await restarted.connectSyncPush({ id: sync.id });
      assert.equal(creations.filter(item => item.summary === 'Uncertain').length, 1);
      assert.match(inbox.at(-1).text, /will not be retried/);
      await add('Rate limited'); await connect.connectSyncPush({ id: sync.id });
      const count = requests();
      await add('Still waiting'); await connect.connectSyncPush({ id: sync.id });
      await assert.rejects(connect.connectSyncRun({ id: sync.id }), /wait/);
      assert.equal(requests(), count, 'no read or write during Retry-After');
    }
  }
});

test('a URL property keeps its switch for live states; earlier databases open unchanged', async () => {
  const { id } = await notes.call('create', { kind: 'database', label: 'Links' }), source = await notes.call('databaseSource', { id });
  await notes.call('databasePatch', { id, revision: source.revision, properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'link', name: 'Link', type: 'url', liveState: false }, { id: 'other', name: 'Other', type: 'url' }] });
  const properties = (await notes.call('databaseSource', { id })).properties; assert.equal(properties.find(property => property.id === 'link').liveState, false); assert.equal('liveState' in properties.find(property => property.id === 'other'), false);
});

test('keys stay out of the notes, the state and the interface', async () => {
  const secrets = ['madeup-click', 'madeup-granola', '2/madeup-asana', 'madeup-token', 'figd_madeup', 'zd-madeup', '00Dmadeup!token', 'sl.madeup', 'box-madeup', 'cf-madeup', 'ghp_madeup', 'monday-madeup'];
  assert.ok(secrets.every(secret => vaultText.includes(secret)));
  const state = JSON.stringify(await connect.connectState()); for (const secret of secrets) assert.ok(!state.includes(secret), secret);
  const { readFileSync, readdirSync, statSync } = await import('node:fs'), files = []; const walk = folder => { for (const name of readdirSync(folder)) { const file = join(folder, name); statSync(file).isDirectory() ? walk(file) : files.push(file); } }; walk(root);
  for (const file of files) { const content = readFileSync(file).toString('latin1'); for (const secret of secrets) assert.ok(!content.includes(secret), `${secret} in ${file}`); }
});

let failed = 0;
for (const [name, run] of tests) { try { await run(); console.log(`ok - ${name}`); } catch (error) { failed++; console.error(`not ok - ${name}\n`, error); } }
await web.close(); await notes.close(); rmSync(root, { recursive: true, force: true });
if (failed) process.exit(1);
