// Several workspaces: own database each, one open, pages found again from everywhere, meetings, reminders, Trash.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesStore } from '../host/notes-store.mjs';
import { createNotesWorkspaces } from '../host/notes/workspaces.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-workspaces-')), events = [], labels = async notes => (await notes.list()).items.map(item => item.label), wait = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  // Notes written by an earlier version: one database, no list of workspaces.
  const old = createNotesStore(directory), first = old.create({ label: 'Old page', content: 'Kept' }); old.workspaceSave({ settings: { name: 'Home notes', user: { name: 'Mira Example' }, weekStart: 0 } }); old.close();
  let notes = createNotesWorkspaces(directory, change => events.push(change), { idle: 60 });
  assert.deepEqual(await labels(notes), ['Old page']); let list = await notes.workspaces.list({ sizes: true }); assert.equal(list.items.length, 1); assert.deepEqual({ ...list.items[0], bytes: 0 }, { id: 'main', name: 'Home notes', first: true, active: true, pages: 1, databases: 0, bytes: 0 });
  assert.equal(existsSync(join(directory, 'notes/workspaces.json')), false, 'Nothing is written before a second workspace exists.');

  const work = await notes.workspaces.create({ name: 'Work', iconText: '💼' }); assert.deepEqual(await labels(notes), ['Old page'], 'Creating does not switch by itself.'); await notes.workspaces.switchTo(work);
  assert.deepEqual(await labels(notes), []); assert.deepEqual(events.at(-1), { ids: [], tree: true, workspace: work }); const { settings } = await notes.call('workspaceRead', {}); assert.equal(settings.name, 'Work'); assert.equal(settings.iconText, '💼'); assert.equal(settings.user.name, 'Mira Example', 'Personal settings are taken along.'); assert.equal(settings.weekStart, 0);
  const page = await notes.create({ label: 'Plan', content: 'At work' }); assert.equal(readFileSync(join(directory, 'notes/workspaces.json'), 'utf8').includes(work), true);

  // The page of the other workspace is still read and saved where it lives; no change is announced here.
  await wait(30); const before = events.length, kept = await notes.read(first.id); assert.equal(kept.content, 'Kept'); await notes.save({ ...kept, content: 'Changed from the floating note' }); await wait(30); assert.equal(events.length, before); assert.deepEqual(await labels(notes), ['Plan']);
  assert.equal(notes.workspaces.elsewhere(first.id), 'main'); assert.equal(notes.workspaces.elsewhere(page.id), null); assert.equal(notes.workspaces.elsewhere('nowhere'), null); await assert.rejects(notes.read('nowhere'), /Note not found/);
  // Device sync stays with the first workspace.
  assert.deepEqual((await notes.main.syncSnapshot()).items.map(item => item.label), ['Old page']);

  // Meetings: one folder per workspace; a note goes where its folder is, also after a switch.
  const meet = notes.meetings, apply = (operationId, value) => meet.syncSnapshot().then(({ treeRevision }) => meet.syncApply({ deviceId: 'local-meetings', operationId, operation: 'create', value, treeRevision }));
  const folder = (await apply('meeting-folder-aaaa', { kind: 'folder', label: 'Meetings' })).value.id; await notes.workspaces.switchTo('main');
  const call = (await apply('meeting-note-bbbb', { parentId: folder, label: 'Stand-up', content: '' })).value; assert.equal(notes.workspaces.elsewhere(call.id), work); await meet.save({ ...await meet.read(call.id), content: 'Said things' }); assert.equal((await meet.read(call.id)).content, 'Said things');
  const home = (await apply('meeting-folder-cccc', { kind: 'folder', label: 'Meetings' })).value.id; assert.notEqual(home, folder); assert.equal((await apply('meeting-folder-dddd', { kind: 'folder', label: 'Meetings' })).value.id, home, 'The folder is used again.'); assert.deepEqual(await labels(notes), ['Old page', 'Meetings']);

  // A closed workspace is asked for once after it was left, then sleeps until its next reminder.
  assert.deepEqual(notes.workspaces.due().map(item => item.name), ['Work']); notes.workspaces.sleep(work, Date.now() + 50); assert.deepEqual(notes.workspaces.due(), []); await wait(60); assert.equal(notes.workspaces.due().length, 1); notes.workspaces.sleep(work, null);

  await notes.workspaces.rename(work, { name: 'Office' }); list = await notes.workspaces.list(); assert.deepEqual(list.items.map(item => [item.name, item.iconText]), [['Home notes', undefined], ['Office', undefined]]);
  await notes.workspaces.order([work, 'main']); assert.deepEqual((await notes.workspaces.list()).items.map(item => item.id), [work, 'main']);
  await assert.rejects(notes.workspaces.remove('main'), /first workspace/); await assert.rejects(notes.workspaces.destroy(work), /Trash first/); await assert.rejects(notes.workspaces.switchTo('ffffffffffffffff'), /no longer here/);
  await notes.workspaces.switchTo(work); await notes.close();

  // After a restart the last one opens; a lost list is found again from the folders.
  notes = createNotesWorkspaces(directory, undefined, { idle: 60 }); assert.deepEqual(await labels(notes), ['Plan', 'Meetings']); await notes.close(); writeFileSync(join(directory, 'notes/workspaces.json'), '{broken');
  notes = createNotesWorkspaces(directory, undefined, { idle: 60 }); assert.deepEqual(await labels(notes), ['Old page', 'Meetings']); assert.deepEqual((await notes.workspaces.list()).items.map(item => item.name), ['Home notes', 'Office']);
  await notes.workspaces.switchTo(work); await notes.workspaces.remove(work); assert.equal(notes.workspaces.active(), 'main'); list = await notes.workspaces.list(); assert.deepEqual([list.items.length, list.deleted.length], [1, 1]); assert.equal(notes.workspaces.elsewhere(page.id), null);
  notes.workspaces.restore(work); await notes.workspaces.switchTo(work); assert.deepEqual(await labels(notes), ['Plan', 'Meetings']); await notes.workspaces.remove(work); await notes.workspaces.destroy(work); assert.equal(existsSync(join(directory, 'notes/workspaces', work)), false); assert.deepEqual(await labels(notes), ['Old page', 'Meetings']); await notes.close();

  // A version without workspaces opens the first one unchanged.
  const again = createNotesStore(directory); assert.equal(again.read(first.id).content, 'Changed from the floating note'); again.close();
  console.log('NOTES_WORKSPACES_OK: own databases, switch, pages found again, sync, meetings, reminders, Trash, repair');
} finally { rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
