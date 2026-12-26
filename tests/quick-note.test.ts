import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore The host store is plain JavaScript.
import { createNotesStore } from '../host/notes-store.mjs';
import { noteLabel, QuickNoteDraft } from '../src/lib/quick-note.ts';

const paragraph = (text: string) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });
const body = (...lines: string[]) => ({ content: lines.join('\n\n'), document: { type: 'doc', content: lines.map(paragraph) } });
assert.equal(noteLabel(body('', '  Buy  milk ', 'and bread')), 'Buy milk');
assert.equal(noteLabel({ content: '![shot](localflow-asset://1/a.png)', document: { type: 'doc', content: [{ type: 'image', attrs: { src: 'localflow-asset://1/a.png' } }] } }), 'Quick note');
assert.equal(noteLabel({ content: '- 日本語 العربية', document: { type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('日本語 العربية')] }] }] } }), '日本語 العربية');
assert.equal([...noteLabel(body('😀'.repeat(200)))].length, 80);

const directory = mkdtempSync(join(tmpdir(), 'localflow-quick-note-'));
const store = createNotesStore(directory);
let fail = '';
const api = {
  read: async (id: string) => store.read(id),
  create: async (value: object) => { if (fail) throw new Error(fail); return store.create(value); },
  save: async (value: object) => { if (fail) throw new Error(fail); return store.save(value); },
};
const labels = () => store.list().items.map((item: { label: string }) => item.label);
try {
  const draft = new QuickNoteDraft(api);
  draft.change(() => body('')); await draft.flush();
  assert.deepEqual(labels(), [], 'An empty note is not stored.');
  draft.change(() => body('First line')); await draft.flush();
  draft.change(() => body('First line, longer', 'second')); await draft.flush();
  assert.deepEqual(labels(), ['First line, longer'], 'One page in the normal store; its first line is the title.');
  const id = draft.note!.id;
  assert.match(store.read(id).content, /second/);

  // Text typed while an earlier version is being saved is saved too.
  let release = () => {}; const save = api.save;
  api.save = async value => { await new Promise<void>(resolve => { release = resolve; }); return save(value); };
  draft.change(() => body('First line, longer', 'third')); const flushing = draft.flush();
  await new Promise(resolve => setTimeout(resolve, 5)); draft.change(() => body('First line, longer', 'third', 'fourth')); api.save = save; release(); await flushing;
  assert.match(store.read(id).content, /fourth/); assert(!draft.dirty);

  // A failed save keeps the text for the next try.
  fail = 'disk full'; draft.change(() => body('Kept')); await assert.rejects(draft.flush(), /disk full/); assert(draft.dirty);
  await assert.rejects(draft.startNew(), /disk full/); assert.equal(draft.note!.id, id, 'A new note never drops unsaved text.');
  fail = ''; await draft.flush(); assert.match(store.read(id).content, /Kept/);

  // Changes made in Notes show up; a renamed page keeps its name.
  assert.equal(await draft.refresh([id]), null, 'Own saves do not reload the editor.');
  store.rename({ id, label: 'My name' });
  draft.change(() => body('Kept', 'more')); await draft.flush();
  assert.deepEqual(labels(), ['My name']);
  store.save({ ...store.read(id), ...body('Edited in Notes') });
  assert.equal(await draft.refresh(['other']), null);
  assert.equal((await draft.refresh([id]))!.content, 'Edited in Notes');

  // Conflicting edits keep both versions.
  store.save({ ...store.read(id), ...body('Theirs') });
  draft.change(() => body('Mine')); await draft.flush();
  assert.deepEqual(labels(), ['My name', 'Mine']); assert.equal(store.read(id).content, 'Theirs');
  // A page that was deleted meanwhile does not take new text with it.
  store.remove(draft.note!.id); draft.change(() => body('Mine again')); await draft.flush();
  assert.deepEqual(labels(), ['My name', 'Mine again']);
  store.remove(draft.note!.id); assert.equal((await draft.refresh())!.content, ''); assert.equal(draft.note, null);

  await draft.startNew(); draft.change(() => body('Next')); await draft.flush();
  assert.deepEqual(labels(), ['My name', 'Next']);
  console.log('QUICK_NOTE_OK normal store, titles, late text, failed save, refresh, rename, conflict and deletion');
} finally { store.close(); rmSync(directory, { recursive: true }); }
