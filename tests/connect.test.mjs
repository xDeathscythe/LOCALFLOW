// Connections with the user's own key, against local stand-in servers with made-up data: link previews, synced
// databases (GitHub, GitLab, Jira, Linear, CSV, JSON), pull requests that move tasks, Slack, mail over TLS,
// calendar subscriptions with repeating events and time zones, and where the keys are kept.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesStore } from '../host/notes-store.mjs';
import { makeCertificate, mailStandIn, webStandIn } from './connect-standins.mjs';

const require = createRequire(import.meta.url);
const { createConnect } = require('../host/notes/connect/connect-host.cjs');
const { icsEvents } = require('../host/notes/connect/ics.cjs');
const { createDatabaseHost } = require('../host/notes/database-host.cjs');
const { checkUrl } = require('../host/notes/connect/net.cjs');

const root = mkdtempSync(join(tmpdir(), 'localflow-connect-')), store = createNotesStore(root, () => {});
const notes = { call: async (method, value) => store[method](value) };
// A stand-in for the protected file: the test sees what would be written, the real one encrypts it (secure-store.mjs).
let vaultText = null; const vault = { read: async () => vaultText && JSON.parse(vaultText), write: async value => { vaultText = value ? JSON.stringify(value) : null; } };
const certificate = makeCertificate();
const tests = [];
const test = (name, run) => tests.push([name, run]);

const issue = (number, title, extra = {}) => ({ number, title, state: 'open', user: { login: 'robin' }, assignees: [{ login: 'kim' }], labels: [{ name: 'bug' }], created_at: '2026-11-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', html_url: `https://github.example.test/acme/rocket/issues/${number}`, ...extra });
let githubIssues = [issue(1, 'Engine stalls'), issue(2, 'Fix TASK-1 thrust', { pull_request: { merged_at: null }, html_url: 'https://github.example.test/acme/rocket/pull/2' }), issue(3, 'Docs')];
const web = await webStandIn({
  'GET /api/v3/user': request => request.headers.authorization === 'Bearer ghp_madeup' ? { json: { login: 'robin' } } : { status: 401, json: { message: 'Bad credentials' } },
  'GET /api/v3/repos/acme/rocket': () => ({ json: { full_name: 'acme/rocket', description: 'A made-up rocket', private: false, stargazers_count: 7, open_issues_count: 2, language: 'Rust', html_url: 'x', pushed_at: '2026-12-02T00:00:00Z' } }),
  'GET /api/v3/repos/acme/rocket/issues/1': () => ({ json: issue(1, 'Engine stalls') }),
  'GET /api/v3/repos/acme/rocket/pulls/2': () => ({ json: { ...issue(2, 'Fix TASK-1 thrust'), merged_at: '2026-12-03T00:00:00Z', state: 'closed', changed_files: 3 } }),
  'GET /api/v3/repos/acme/rocket/issues': () => ({ json: githubIssues }),
  'GET /gitlab/api/v4/projects/team%2Fapp/issues': request => request.headers['private-token'] === 'glpat-madeup' ? { json: [{ iid: 5, title: 'Login broken', state: 'opened', assignees: [{ username: 'sam' }], labels: ['p1'], due_date: '2026-12-31', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', web_url: 'https://gitlab.example.test/team/app/-/issues/5' }] } : { status: 401, json: { message: '401 Unauthorized' } },
  'GET /gitlab/api/v4/projects/team%2Fapp/merge_requests/9': () => ({ json: { iid: 9, title: 'Speed up', state: 'merged', author: { username: 'sam' }, assignees: [], labels: [], updated_at: '2026-12-02T00:00:00Z', web_url: 'u' } }),
  'GET /jira/rest/api/2/myself': request => request.headers.authorization === `Basic ${Buffer.from('robin@example.org:jira-madeup').toString('base64')}` ? { json: { displayName: 'Robin Example' } } : { status: 401, json: {} },
  'GET /jira/rest/api/2/issue/OPS-4': () => ({ json: { key: 'OPS-4', fields: { summary: 'Rotate keys', status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } }, assignee: { displayName: 'Kim' }, priority: { name: 'High' }, project: { name: 'Operations' }, issuetype: { name: 'Task' }, updated: '2026-12-04T00:00:00.000+0000' } } }),
  'GET /jira/rest/api/2/search': (request, body, url) => ({ json: { total: 2, startAt: Number(url.searchParams.get('startAt')), issues: Number(url.searchParams.get('startAt')) ? [] : [{ key: 'OPS-4', fields: { summary: 'Rotate keys', status: { name: 'In Progress' }, issuetype: { name: 'Task' }, labels: ['security'], created: '2026-12-01T00:00:00.000+0000', updated: '2026-12-04T00:00:00.000+0000' } }, { key: 'OPS-5', fields: { summary: 'Renew certificate', status: { name: 'To Do' }, issuetype: { name: 'Task' }, labels: [] } }] } }),
  'POST /linear': (request, body) => { const { query, variables } = JSON.parse(body); if (request.headers.authorization !== 'lin_api_madeup') return { json: { errors: [{ message: 'Authentication required' }] } }; if (query.includes('viewer')) return { json: { data: { viewer: { name: 'Robin' } } } }; const node = { identifier: 'ENG-7', title: 'Faster sync', url: 'https://linear.app/acme/issue/ENG-7/faster-sync', priorityLabel: 'Urgent', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z', state: { name: 'In Progress', type: 'started' }, assignee: { name: 'Kim' }, team: { key: 'ENG', name: 'Engineering' }, labels: { nodes: [{ name: 'perf' }] } }; if (query.includes('issue(id')) return { json: { data: { issue: variables.id === 'ENG-7' ? node : null } } }; return { json: { data: { issues: { nodes: [node], pageInfo: { hasNextPage: false } } } } }; },
  'POST /slack/chat.postMessage': (request, body) => ({ json: request.headers.authorization === 'Bearer xoxb-madeup' ? (JSON.parse(body).channel === 'C123' ? { ok: true } : { ok: false, error: 'channel_not_found' }) : { ok: false, error: 'invalid_auth' } }),
  'GET /slack/auth.test': () => ({ json: { ok: true, team: 'Acme', user: 'localflow' } }),
  'GET /slack/conversations.history': () => ({ json: { ok: true, messages: [{ ts: '1767000000.123456', user: 'U1', text: 'Ship it <https://example.test|today>' }] } }),
  'GET /slack/users.info': () => ({ json: { ok: true, user: { real_name: 'Kim Example' } } }),
  'GET /slack/conversations.info': () => ({ json: { ok: true, channel: { name: 'launch' } } }),
  'POST /hook': (request, body) => { webhookMessages.push(JSON.parse(body).text); return { text: 'ok' }; },
  'GET /table.csv': () => ({ type: 'text/csv', text: tableCsv }),
  'GET /table.json': () => ({ json: { items: [{ id: 'a1', name: 'Alpha', size: 3, owner: { name: 'Kim' } }, { id: 'b2', name: 'Beta', size: 5, owner: { name: 'Sam' } }] } }),
  'GET /calendar.ics': () => ({ type: 'text/calendar', text: calendarText }),
  'GET /redirect': () => ({ status: 302, headers: { location: 'http://10.1.2.3/secret' } }),
});
const webhookMessages = [];
let tableCsv = 'id,Name,Amount\n1,Apples,3\n2,Pears,4\n';
const calendarText = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Made-up team', 'BEGIN:VEVENT', 'UID:standup', 'DTSTART;TZID=Europe/Berlin:20261207T090000', 'DTEND;TZID=Europe/Berlin:20261207T091500', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR', 'EXDATE;TZID=Europe/Berlin:20261209T090000', 'SUMMARY:Stand-up', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:standup', 'RECURRENCE-ID;TZID=Europe/Berlin:20261211T090000', 'DTSTART;TZID=Europe/Berlin:20261211T100000', 'DTEND;TZID=Europe/Berlin:20261211T101500', 'SUMMARY:Stand-up (moved)', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:trip', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261227', 'SUMMARY:Trip', 'LOCATION:Made-up town', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');

const connect = createConnect({ directory: root, getNotes: async () => notes }, { vault, endpoints: { slack: `${web.url}/slack`, linear: `${web.url}/linear` }, ca: certificate.cert, interval: 0 });

test('everything is off until a key is entered', async () => {
  const state = await connect.connectState();
  for (const id of ['github', 'gitlab', 'jira', 'linear', 'slack', 'mail']) assert.equal(state.services[id].configured, false, id);
  assert.equal(await connect.connectPreview({ url: 'https://github.com/acme/rocket/pull/2' }), null, 'no request before GitHub is set up');
  assert.match(state.services.github.help, /Personal access tokens/); assert.ok(state.services.mail.help.includes('app password'));
  assert.equal(await connect.connectPreview({ url: 'https://gitlab.com/team/app/-/issues/1' }), null);
  await assert.rejects(connect.connectSlackSend({ text: 'hi' }), /not set up/);
  await assert.rejects(connect.connectMailSend({ to: 'a@example.org' }), /not set up/);
});

test('GitHub: test, live previews of issues, pull requests and repositories', async () => {
  const saved = await connect.connectSave({ service: 'github', values: { token: 'ghp_wrong', base: web.url } });
  assert.equal(saved.test.ok, false); assert.match(saved.test.error, /not accepted/);
  const again = await connect.connectSave({ service: 'github', values: { token: 'ghp_madeup' } });
  assert.equal(again.test.ok, true); assert.equal(again.state.services.github.account, 'robin');
  assert.equal(again.state.services.github.fields.find(field => field.key === 'token').set, true);
  assert.ok(!JSON.stringify(again.state).includes('ghp_madeup'), 'the key never goes to the interface');
  const host = new URL(web.url).host;
  const pull = await connect.connectPreview({ url: `http://${host}/acme/rocket/pull/2` });
  assert.equal(pull.state, 'Merged'); assert.equal(pull.tone, 'purple'); assert.equal(pull.number, '#2'); assert.ok(pull.details.includes('3 files changed'));
  const one = await connect.connectPreview({ url: `http://${host}/acme/rocket/issues/1` }); assert.equal(one.title, 'Engine stalls'); assert.equal(one.state, 'Open');
  const repo = await connect.connectPreview({ url: `http://${host}/acme/rocket` }); assert.equal(repo.kind, 'repository'); assert.ok(repo.details.includes('7 stars'));
  assert.equal(await connect.connectPreview({ url: 'https://example.org/acme/rocket/pull/2' }), null);
  assert.ok(web.seen.filter(entry => entry.path.startsWith('/api/v3/repos')).every(entry => entry.headers.authorization === 'Bearer ghp_madeup'));
});

test('GitHub synced database: own properties stay, removed issues are archived, pull requests move tasks by ID', async () => {
  const { id: tasks } = store.create({ kind: 'database', label: 'Tasks' }); let database = store.databaseSource({ id: tasks });
  store.databasePatch({ id: tasks, revision: database.revision, properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'tid', name: 'ID', type: 'unique_id', prefix: 'TASK' }, { id: 'st', name: 'Status', type: 'status', options: [{ name: 'Not started', color: 'gray', group: 'todo' }, { name: 'In review', color: 'blue', group: 'progress' }, { name: 'Done', color: 'green', group: 'complete' }] }, { id: 'pr', name: 'Pull request', type: 'url' }] });
  const task = store.databasePageAction({ id: tasks, action: 'add', label: 'Thrust', values: {} }).rowId;
  const added = await connect.connectSyncAdd({ kind: 'github', source: { repos: 'acme/rocket' }, label: 'Rocket issues' });
  assert.equal(added.rows, 3); const synced = added.databaseId;
  database = store.databaseSource({ id: synced }); assert.deepEqual(database.properties.map(property => property.name).slice(0, 4), ['Name', 'ID', 'State', 'Type']);
  let page = store.databasePage({ id: synced }); assert.equal(page.rows.length, 3);
  const keyId = database.properties.find(property => property.name === 'ID').id, stateId = database.properties.find(property => property.name === 'State').id;
  const docs = page.rows.find(row => row.values[keyId] === 'acme/rocket#3');
  // An own property beside the synced ones.
  store.databasePatch({ id: synced, revision: database.revision, properties: [...database.properties, { id: 'mine', name: 'My notes', type: 'text' }] });
  store.databasePatch({ id: synced, revision: store.databaseSource({ id: synced }).revision, rows: [{ id: docs.id, values: { mine: 'keep me' } }] });
  // Pull request rule: open → In review, merged → Done.
  await connect.connectSyncRule({ id: added.id, rule: { databaseId: tasks, idProperty: 'tid', statusProperty: 'st', linkProperty: 'pr', open: 'In review', merged: 'Done' } });
  let row = store.databaseRow({ id: tasks, rowId: task }).rows[0]; assert.equal(row.values.st, 'In review'); assert.match(row.values.pr, /pull\/2/);
  githubIssues = [issue(1, 'Engine stalls', { state: 'closed' }), issue(2, 'Fix TASK-1 thrust', { pull_request: { merged_at: '2026-12-03T00:00:00Z' }, state: 'closed', html_url: 'https://github.example.test/acme/rocket/pull/2' }), { ...issue(3, 'Docs (renamed)') }].filter(item => item.number !== 1);
  const second = await connect.connectSyncRun({ id: added.id });
  assert.equal(second.archived, 1); page = store.databasePage({ id: synced }); assert.equal(page.rows.length, 2);
  const kept = page.rows.find(row => row.id === docs.id); assert.equal(kept.values.mine, 'keep me'); assert.equal(kept.values.title, 'Docs (renamed)');
  assert.equal(page.rows.find(row => row.values[keyId] === 'acme/rocket#2').values[stateId], 'Merged');
  row = store.databaseRow({ id: tasks, rowId: task }).rows[0]; assert.equal(row.values.st, 'Done');
  // Back at the source: back in the views.
  githubIssues = [issue(1, 'Engine stalls'), ...githubIssues]; const third = await connect.connectSyncRun({ id: added.id }); assert.equal(third.archived, 0); assert.equal(store.databasePage({ id: synced }).rows.length, 3);
  // A task set by hand is not moved back while the pull request stays as it was.
  store.databasePatch({ id: tasks, revision: store.databaseSource({ id: tasks }).revision, rows: [{ id: task, values: { st: 'Not started' } }] });
  await connect.connectSyncRun({ id: added.id }); assert.equal(store.databaseRow({ id: tasks, rowId: task }).rows[0].values.st, 'Not started');
  const state = await connect.connectState(); assert.equal(state.syncs[0].counts.rows, 3); assert.ok(Date.parse(state.syncs[0].nextAt) || state.syncs[0].nextAt > Date.now() + 14 * 60_000);
});

test('GitLab, Jira and Linear through the shared adapter', async () => {
  const lab = await connect.connectSave({ service: 'gitlab', values: { token: 'glpat-madeup', base: `${web.url}/gitlab` } }); assert.equal(lab.test.ok, false); // no /user route: the test says so
  const fromLab = await connect.connectSyncAdd({ kind: 'gitlab', source: { projects: 'team/app' } }); assert.equal(fromLab.rows, 1);
  const labRows = store.databasePage({ id: fromLab.databaseId }).rows; assert.equal(labRows[0].values.title, 'Login broken');
  const merge = await connect.connectPreview({ url: `${web.url}/team/app/-/merge_requests/9` }); assert.deepEqual([merge.state, merge.number, merge.kind], ['Merged', '!9', 'pull']);
  const { services } = require('../host/notes/connect/services.cjs');
  assert.deepEqual(services.gitlab.match(new URL('https://gitlab.com/group/sub/app/-/merge_requests/9'), {}), { project: 'group/sub/app', type: 'merge', number: 9 });
  const jira = await connect.connectSave({ service: 'jira', values: { base: `${web.url}/jira`, email: 'robin@example.org', token: 'jira-madeup' } }); assert.equal(jira.test.ok, true); assert.equal(jira.test.account, 'Robin Example');
  const card = await connect.connectPreview({ url: `${web.url}/jira/browse/OPS-4` }); assert.equal(card.state, 'In Progress'); assert.equal(card.tone, 'blue'); assert.equal(card.number, 'OPS-4');
  const fromJira = await connect.connectSyncAdd({ kind: 'jira', source: { query: 'OPS' } }); assert.equal(fromJira.rows, 2);
  assert.match(web.seen.find(entry => entry.path === '/jira/rest/api/2/search').search, /project%20%3D%20OPS/);
  const linear = await connect.connectSave({ service: 'linear', values: { token: 'lin_api_madeup' } }); assert.equal(linear.test.account, 'Robin');
  const linearCard = await connect.connectPreview({ url: 'https://linear.app/acme/issue/ENG-7/faster-sync' }); assert.equal(linearCard.number, 'ENG-7'); assert.equal(linearCard.state, 'In Progress');
  const fromLinear = await connect.connectSyncAdd({ kind: 'linear', source: { team: 'eng' } }); assert.equal(fromLinear.rows, 1);
  await assert.rejects(connect.connectSyncAdd({ kind: 'linear', source: { team: 'not a team!' } }), /key of a team/);
});

test('Slack: webhook, bot token, message previews; automations and buttons send through the host', async () => {
  await connect.connectSave({ service: 'slack', values: { webhook: `${web.url}/hook` } }); assert.deepEqual(webhookMessages, ['LocalFlow is connected. This is a test message.']);
  await connect.connectSlackSend({ text: 'Launch at noon' }); assert.equal(webhookMessages.at(-1), 'Launch at noon');
  const bot = await connect.connectSave({ service: 'slack', values: { token: 'xoxb-madeup', channel: '#C123' } }); assert.equal(bot.test.detail, 'Connected to Acme as localflow');
  assert.deepEqual(await connect.connectSlackSend({ text: 'Via bot' }), { sent: true, via: 'bot' });
  await assert.rejects(connect.connectSlackSend({ text: 'x', channel: 'nowhere' }), /does not know this channel/);
  const card = await connect.connectPreview({ url: 'https://acme.slack.com/archives/C123/p1767000000123456' }); assert.equal(card.title, 'Ship it today'); assert.equal(card.subtitle, '#launch'); assert.ok(card.details.includes('by Kim Example'));
  // A database button with a Slack action: queued by the store, sent by the host.
  const { id } = store.create({ kind: 'database', label: 'Launches' }); const revision = store.databaseSource({ id }).revision;
  store.databasePatch({ id, revision, properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'go', name: 'Announce', type: 'button', actions: [{ type: 'slack', message: 'Starting {{Name}}', values: {} }, { type: 'mail', to: 'team@example.org', subject: 'Started', message: 'Started {{Name}}', send: true, senderName: 'Launch bot', replyTo: 'ops@example.org', values: {} }] }] });
  const rowId = store.databasePageAction({ id, action: 'add', label: 'Apollo', values: {} }).rowId;
  store.databasePageAction({ id, revision: store.databaseSource({ id }).revision, action: 'run', rowId, propertyId: 'go' });
  const shown = [], delivered = [];
  const host = createDatabaseHost({ getNotes: async () => notes, notify: (event, value) => shown.push(value), report: error => { throw error; } }, { interval: 0, deliver: async effect => { delivered.push(effect); if (effect.type === 'mail-send') throw new Error('Mail is not set up in Settings → Connections.'); return connect.connectDeliver(effect); } });
  await host.tick(); await new Promise(resolve => setTimeout(resolve, 300)); host.close();
  assert.equal(delivered[0].text, 'Starting Apollo'); assert.equal(delivered[1].mail.message, 'Started Apollo'); assert.equal(delivered[1].mail.senderName, 'Launch bot');
  const fallback = shown.flatMap(value => value.effects); assert.ok(fallback.some(effect => effect.type === 'mail' && effect.url.startsWith('mailto:team@example.org')), 'without a mail server the draft opens');
});

test('mail: TLS on 465 and STARTTLS, sign-in, sender name, reply-to, bcc not in the headers', async () => {
  for (const starttls of [false, true]) {
    const server = await mailStandIn({ certificate, starttls });
    const saved = await connect.connectSave({ service: 'mail', values: { host: '127.0.0.1', port: String(server.port), security: starttls ? 'starttls' : 'tls', user: 'robin@example.org', password: 'app-password-123', senderName: 'Robin Example' } });
    assert.equal(saved.test.ok, true, saved.test.error);
    await connect.connectMailSend({ to: 'kim@example.org', cc: 'sam@example.org', bcc: 'hidden@example.org', replyTo: 'ops@example.org', subject: 'Größe ok?', message: 'Line one\n.dot line' });
    const [mail] = server.mails; assert.equal(mail.from, 'robin@example.org'); assert.deepEqual(mail.to, ['kim@example.org', 'sam@example.org', 'hidden@example.org']);
    assert.match(mail.data, /From: "Robin Example" <robin@example.org>/); assert.match(mail.data, /Reply-To: ops@example.org/); assert.match(mail.data, /Subject: =\?UTF-8\?B\?/); assert.doesNotMatch(mail.data, /hidden@/);
    const body = Buffer.from(mail.data.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8'); assert.equal(body, 'Line one\r\n.dot line');
    const wrong = await connect.connectSave({ service: 'mail', values: { password: 'wrong' } }); assert.match(wrong.test.error, /did not accept the sign-in/);
    await server.close();
  }
  // Without the stand-in certificate the server is not trusted.
  const server = await mailStandIn({ certificate });
  const strict = createConnect({ directory: mkdtempSync(join(tmpdir(), 'localflow-connect-strict-')), getNotes: async () => notes }, { vault: { read: async () => ({ services: { mail: { host: '127.0.0.1', port: String(server.port), security: 'tls', user: 'robin@example.org', password: 'app-password-123' } } }), write: async () => {} }, interval: 0 });
  assert.match((await strict.connectTest({ service: 'mail' })).error, /cannot be trusted/); await server.close();
});

test('synced tables from CSV and JSON addresses', async () => {
  const csv = await connect.connectSyncAdd({ kind: 'table', source: { url: `${web.url}/table.csv?token=madeup-table-token`, key: 'id' }, label: 'Fruit' }); assert.equal(csv.rows, 2);
  let rows = store.databasePage({ id: csv.databaseId }).rows, props = store.databaseSource({ id: csv.databaseId }).properties; assert.equal(props.find(property => property.name === 'Amount').type, 'number');
  tableCsv = 'id,Name,Amount,Origin\n2,Pears,6,Made-up farm\n3,Plums,1,\n'; const again = await connect.connectSyncRun({ id: csv.id }); assert.deepEqual([again.added, again.updated, again.archived], [1, 1, 1]);
  rows = store.databasePage({ id: csv.databaseId }).rows; props = store.databaseSource({ id: csv.databaseId }).properties; assert.equal(rows.length, 2); assert.ok(props.some(property => property.name === 'Origin'));
  const json = await connect.connectSyncAdd({ kind: 'table', source: { url: `${web.url}/table.json` } }); const jsonProps = store.databaseSource({ id: json.databaseId }).properties;
  assert.ok(jsonProps.some(property => property.name === 'owner.name')); assert.equal(store.databasePage({ id: json.databaseId }).rows.length, 2);
  const state = await connect.connectState(); assert.ok(!JSON.stringify(state).includes('madeup-table-token'), 'table addresses are shown without their query');
});

test('calendar subscriptions: repeating events, time zones, exceptions, all-day events', async () => {
  const added = await connect.connectCalendarAdd({ url: `${web.url}/calendar.ics` }); assert.equal(added.name, 'Made-up team');
  const { entries, calendars } = await connect.connectCalendar({ from: '2026-12-07', to: '2026-12-13' });
  assert.equal(calendars[0].label, 'Made-up team');
  const titles = entries.map(entry => `${entry.title}@${entry.start}`);
  assert.ok(titles.includes('Stand-up@2026-12-07T08:00:00.000Z')); assert.ok(!titles.some(title => title.includes('2026-12-09')), 'EXDATE removes Wednesday');
  assert.ok(titles.includes('Stand-up (moved)@2026-12-11T09:00:00.000Z'));
  const trip = (await connect.connectCalendar({ from: '2026-12-20', to: '2026-12-31' })).entries.find(entry => entry.title === 'Trip'); assert.deepEqual([trip.start, trip.end, trip.allDay, trip.location], ['2026-12-24', '2026-12-26', true, 'Made-up town']);
  // Summer time: 9:00 in Berlin is 07:00 UTC in July.
  const summer = icsEvents(calendarText, { from: Date.UTC(2027, 6, 1), to: Date.UTC(2027, 6, 7) }).events.find(event => event.title === 'Stand-up'); assert.match(summer.start, /T07:00:00/);
  const windows = icsEvents('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:w\r\nDTSTART;TZID=Pacific Standard Time:20261201T100000\r\nDURATION:PT1H\r\nRRULE:FREQ=MONTHLY;BYDAY=1TU;COUNT=3\r\nSUMMARY:Review\r\nEND:VEVENT\r\nEND:VCALENDAR', { from: Date.UTC(2026, 11, 1), to: Date.UTC(2027, 5, 1) }).events;
  assert.deepEqual(windows.map(event => event.start), ['2026-12-01T18:00:00.000Z', '2027-01-05T18:00:00.000Z', '2027-02-02T18:00:00.000Z']);
  await assert.rejects(connect.connectCalendarAdd({ url: 'ftp://example.org/x.ics' }), /https/);
});

test('addresses: private ones only when typed, no key across hosts, https on the internet', async () => {
  assert.throws(() => checkUrl('http://example.org/x'), /https/); assert.throws(() => checkUrl('http://10.0.0.5/x'), /own network/); assert.ok(checkUrl('http://10.0.0.5/x', { privateOk: true }));
  await assert.rejects(connect.connectSyncAdd({ kind: 'table', source: { url: `${web.url}/redirect` } }), /own network|cannot be reached/);
});

test('keys stay out of the notes, the state file and the interface', async () => {
  const secrets = ['ghp_madeup', 'glpat-madeup', 'jira-madeup', 'lin_api_madeup', 'xoxb-madeup', 'madeup-table-token'];
  assert.ok(secrets.every(secret => vaultText.includes(secret)), 'they are in the protected file');
  const files = []; const walk = folder => { for (const name of readdirSync(folder)) { const file = join(folder, name); statSync(file).isDirectory() ? walk(file) : files.push(file); } }; walk(root);
  for (const file of files) { const content = readFileSync(file).toString('latin1'); for (const secret of [...secrets, 'app-password-123']) assert.ok(!content.includes(secret), `${secret} in ${file}`); }
  const state = JSON.stringify(await connect.connectState()); for (const secret of secrets) assert.ok(!state.includes(secret));
  const removed = await connect.connectRemove({ service: 'slack' }); assert.equal(removed.services.slack.configured, false); assert.ok(!vaultText.includes('xoxb-madeup'));
});

test('the keys file is protected like the account credentials (secure-store.mjs)', async () => {
  const { createAccountVault } = await import('../host/account/secure-store.mjs'), folder = mkdtempSync(join(tmpdir(), 'localflow-connect-vault-')), file = join(folder, 'connections', 'keys.json');
  const sealed = createAccountVault(folder, { encode: async value => Buffer.from(value).toString('base64').split('').reverse().join(''), decode: async value => Buffer.from(value.split('').reverse().join(''), 'base64').toString() }, file);
  await sealed.write({ services: { github: { token: 'ghp_sealed' } } }); assert.ok(!readFileSync(file, 'utf8').includes('ghp_sealed')); assert.equal((await sealed.read()).services.github.token, 'ghp_sealed');
  rmSync(folder, { recursive: true, force: true });
});

let failed = 0;
for (const [name, run] of tests) { try { await run(); console.log(`ok - ${name}`); } catch (error) { failed++; console.error(`not ok - ${name}\n`, error); } }
await web.close(); store.close(); rmSync(root, { recursive: true, force: true });
if (failed) process.exit(1);
