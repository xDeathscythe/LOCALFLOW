// The activity log, copy names, sidebar tabs, a page sent to another workspace, storage use and deleting all notes.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNotesWorkspaces } from '../host/notes/workspaces.mjs';
const require = createRequire(import.meta.url), { createExportHost } = require('../host/notes/export/export-host.cjs'), { createWorkspaceHost } = require('../host/notes/workspace/workspace-host.cjs'), { createWorkspacesHost } = require('../host/notes/workspace/workspaces-host.cjs');

const directory = mkdtempSync(join(tmpdir(), 'localflow-activity-')), notes = createNotesWorkspaces(directory, undefined, { idle: 50 }); let wake;
const context = { directory, native: async () => null, notify: (_, event) => { if (event.job.status !== 'running') wake?.(event.job); }, getNotes: async () => notes, runtime: { resourcesRoot: () => fileURLToPath(new URL('..', import.meta.url)) } };
const files = createExportHost(context), spaces = createWorkspacesHost(context), kinds = async (id, more = {}) => (await notes.call('pageUpdates', { id, ...more })).items.map(item => item.kind);
const asset = name => { const id = name.repeat(32).slice(0, 32); mkdirSync(join(directory, 'notes/imports', id), { recursive: true }); writeFileSync(join(directory, 'notes/imports', id, 'a.png'), 'x'.repeat(1000)); return [`localflow-asset://${id}/a.png`, join(directory, 'notes/imports', id)]; };
try {
  await notes.importLegacy([]); await notes.call('workspaceSave', { settings: { user: { name: 'Mira Example' } } });
  const plan = await notes.create({ label: 'Plan', content: 'One' }), folder = await notes.create({ kind: 'folder', label: 'Garden' });
  let page = await notes.save({ ...plan, content: 'Two' }); page = await notes.save({ ...page, content: 'Three' }); page = await notes.save({ ...page, label: 'Plan B' }); await notes.move({ id: plan.id, parentId: folder.id });
  await notes.call('commentsSave', { pageId: plan.id, thread: { id: 'th1', kind: 'page', comments: [{ id: 'c1', text: 'Is this right?' }] } }); await notes.call('commentsSave', { pageId: plan.id, thread: { id: 'th1', kind: 'page', resolved: true, comments: [{ id: 'c1', text: 'Is this right?' }] } });
  assert.deepEqual(await kinds(plan.id), ['resolved', 'commented', 'moved', 'renamed', 'edited', 'created']); const { items } = await notes.call('pageUpdates', { id: plan.id });
  assert.deepEqual([items[4].count, items[4].by, items[3].from, items[3].to, items[2].from, items[2].to, items[1].text], [2, 'Mira Example', 'Plan', 'Plan B', null, 'Garden', 'Is this right?'], 'Writing for a while is one line.');
  await notes.remove(plan.id); await notes.restore(plan.id); assert.deepEqual((await kinds(plan.id)).slice(0, 2), ['returned', 'trashed']); assert((await kinds(folder.id, { subpages: true })).includes('renamed')); assert.deepEqual(await kinds(folder.id), ['created']);
  const [version] = (await notes.call('versionList', { id: plan.id })).filter(item => item.preview === 'One'); await notes.call('versionRestore', { id: plan.id, revision: version.revision }); assert.equal((await notes.read(plan.id)).content, 'One'); assert.equal((await kinds(plan.id))[0], 'restored');
  const table = await notes.create({ kind: 'database', label: 'Table' }), row = await notes.create({ label: 'Row', parentId: table.id }), { database } = await notes.databasePage({ id: table.id, metadataOnly: true }), made = await notes.databasePatch({ id: table.id, revision: database.revision, properties: [...database.properties, { id: 'size', name: 'Size', type: 'number' }] });
  await notes.databasePatch({ id: table.id, revision: made.revision, rows: [{ id: row.id, values: { size: 4 } }] }); const [values] = (await notes.call('pageUpdates', { id: row.id })).items; assert.deepEqual([values.kind, values.names], ['values', ['Size']]);
  await notes.call('pageVisit', { id: plan.id }); await notes.call('pageVisit', { id: plan.id }); const info = await notes.call('pageInfo', { id: plan.id }); assert.deepEqual([info.views, info.days.length, info.days[0].count], [2, 1, 2]);

  // Copies are numbered, also a copy of a copy.
  assert.deepEqual([(await notes.duplicate({ id: plan.id })).label, (await notes.duplicate({ id: plan.id })).label], ['Plan (1)', 'Plan (2)']); const second = (await notes.list()).items.find(item => item.id === folder.id).children.at(-1); assert.equal((await notes.duplicate({ id: second.id })).label, 'Plan (3)');

  // Sidebar tabs: own entries and sections; the first tab keeps the sections of before.
  const state = await notes.call('workspaceSave', { tabs: [{ id: 'main', nav: ['view:home', plan.id, `${table.id}?view=${database.views[0].id}`] }, { id: 't1', name: 'Garden', iconText: '🌱', nav: ['view:search'], sections: [{ id: 'a', kind: 'links', name: 'Beds', ids: [plan.id] }] }] }); assert.equal(state.tabs[1].sections[0].ids[0], plan.id); assert.equal(state.sections.length, 3);
  await assert.rejects(notes.call('workspaceSave', { tabs: [{ id: 'x' }] }), /one to six/); await assert.rejects(notes.call('workspaceSave', { tabs: [{ id: 'main', nav: ['a?view=1', 'a?view=2', 'a?view=3', 'a?view=4'] }] }), /three database views/);

  // A page with a database, a file and a comment goes to another workspace.
  const [picture, pictureFile] = asset('a'), [other, otherFile] = asset('b'); page = await notes.read(plan.id); await notes.save({ ...page, content: `One ![](${picture}) [Garden](localflow-note://${folder.id})` }); await notes.create({ label: 'Below', parentId: plan.id }); await notes.move({ id: table.id, parentId: plan.id });
  const { active: home } = await spaces.workspacesList(), work = (await spaces.workspaceCreate({ name: 'Work' })).active; await spaces.workspaceSwitch({ id: home });
  const sent = await spaces.workspaceSend({ id: plan.id, workspace: work }); assert.equal(sent.name, 'Work'); await spaces.workspaceSwitch({ id: work }); const [copy] = (await notes.list()).items; assert.equal(copy.id, sent.id); assert.notEqual(copy.id, plan.id); assert.deepEqual(copy.children.map(item => [item.kind, item.label]), [['note', 'Below'], ['database', 'Table']]);
  assert.equal((await notes.databaseRead(copy.children[1].id)).rows[0].values.size, 4); assert.equal((await notes.call('commentsList', { pageId: copy.id })).threads.length, 1); assert.equal((await spaces.workspaceOf({ page: plan.id })).id, home); const own = await notes.create({ label: 'Only here', content: `![](${other})` });

  // Storage counts the files of this workspace; the common picture counts for both.
  assert.deepEqual((({ files, fileBytes }) => ({ files, fileBytes }))(await files.storageUse()), { files: 2, fileBytes: 2000 }); await spaces.workspaceSwitch({ id: home }); assert.equal((await files.storageUse()).files, 1);
  // Deleting everything: asked twice, saved before, files of other workspaces stay.
  await spaces.workspaceSwitch({ id: work }); await assert.rejects(files.notesClear({ confirm: 'yes' }), /delete all notes/); const ended = new Promise(resolve => { wake = resolve; }); await files.notesClear({ confirm: 'Delete all notes' }); const job = await ended; assert.equal(job.status, 'done', job.error); assert(existsSync(job.result.path)); assert.equal(job.result.files, 2);
  assert.deepEqual((await notes.list()).items, []); assert.equal((await notes.call('workspaceRead', {})).settings.name, 'Work'); assert.equal((await notes.call('workspaceStats', {})).pages, 0); assert.equal(existsSync(pictureFile), true); assert.equal(existsSync(otherFile), false); assert.equal((await notes.call('search', { query: 'only' })).results.length, 0);
  const again = new Promise(resolve => { wake = resolve; }); await files.backupApply({ path: job.result.path }); const back = await again; assert.equal(back.status, 'done', back.error); assert.equal((await notes.read(own.id)).label, 'Only here'); assert.equal(existsSync(otherFile), true, 'The backup brings the file back.');
  await spaces.workspaceRemove({ id: work }); await assert.rejects(spaces.workspaceDelete({ id: work, name: 'work' }), /does not match/); await spaces.workspaceDelete({ id: work, name: 'Work' }); assert.equal(existsSync(otherFile), false); assert.equal(existsSync(pictureFile), true); assert.equal((await notes.read(plan.id)).label, 'Plan');
  // A closed workspace rings: the notice carries its name and lands in its own inbox.
  const notices = [], clockDirectory = mkdtempSync(join(tmpdir(), 'localflow-clock-')), clock = createNotesWorkspaces(clockDirectory, undefined, { idle: 50 }); process.env.LOCALFLOW_TEST_NOTES_CLOCK = '1'; const host = createWorkspaceHost({ ...context, directory: clockDirectory, notify: () => {}, report: error => { throw error; }, getNotes: async () => clock, native: async (method, value) => { if (method === 'notes-notify') notices.push(value); return null; } });
  const club = await clock.workspaces.create({ name: 'Club' }); await clock.workspaces.switchTo(club); const call = await clock.create({ label: 'Call Ada' }); await clock.call('reminderSave', { pageId: call.id, at: Date.now() + 400, text: 'Now' }); await clock.workspaces.switchTo('main'); const poke = await clock.create({ label: 'x' });
  for (let turn = 0; turn < 100 && !notices.length; turn++) { await new Promise(resolve => setTimeout(resolve, 100)); if (turn > 5) clock.workspaces.sleep(club, 1); if (turn % 5 === 4) await host.reminderSave({ pageId: poke.id, at: Date.now() + 86_400_000 }); }
  assert.deepEqual(notices, [{ title: 'Call Ada · Club', body: 'Now', pageId: 'view:inbox' }]); await clock.workspaces.switchTo(club); assert.equal((await clock.call('inboxList', {})).items[0].text, 'Now'); await clock.close(); rmSync(clockDirectory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  console.log('NOTES_ACTIVITY_OK: updates, copy names, sidebar tabs, send to a workspace, storage, delete all with backup, closed workspaces ring');
} finally { await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
