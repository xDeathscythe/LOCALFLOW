import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesStore } from '../electron/notes-store.mjs';
import { createNotesSync } from '../electron/sync/notes-sync.mjs';
import { createNoteEntities, orderSiblings } from '../electron/sync/notes-entities.mjs';
import { seal } from '../electron/sync/protocol.mjs';
import { stable } from '../electron/sync/sync-log.mjs';

const dir = mkdtempSync(join(tmpdir(), 'localflow-notes-sync-'));
const device = id => {
  const store = createNotesStore(join(dir, id));
  return { id, store, sync: createNotesSync(store, { file: join(dir, id, 'sync.sqlite'), deviceId: id }) };
};
const key = Buffer.alloc(32, 7);
// One subscription round as it travels on the wire: batches from `from` until done, sealed like a frame.
const pull = (to, from, scope = 'all') => {
  const cursors = to.sync.cursors({ completeOnly: scope === 'all' });
  let afterPos = 0, wire = 0, frames = 0;
  for (;;) {
    const batch = from.sync.read({ afterPos, cursors, scope, subscriber: to.id });
    if (batch.events.length) { wire += JSON.stringify(seal(key, { jsonrpc: '2.0', method: 'sync.batch', params: batch })).length; frames++; }
    let result = to.sync.receive({ ...batch, complete: scope === 'all', from: cursors });
    if (result.missing.length) {
      for (const hash of result.missing) to.sync.storeBlob(hash, from.sync.bytes(hash));
      result = to.sync.materialize();
    }
    assert.deepEqual(result.missing, []);
    afterPos = batch.lastPos;
    if (batch.done) return { wire, frames };
  }
};
const tree = target => stable(JSON.parse(JSON.stringify(target.store.list().items, (key, value) => key === 'updatedAt' ? undefined : value)));

try {
  // Sibling order must not depend on random note IDs: try both ID orders.
  const copyId = `c-${'e'.repeat(32)}`, entities = createNoteEntities(join(dir, 'unit'));
  for (const [first, next] of [['a1', 'z9'], ['z9', 'a1']]) {
    const after = { [first]: null, [next]: first, [copyId]: first };
    assert.deepEqual(orderSiblings([{ id: next }, { id: copyId }, { id: first }], item => after[item.id]).map(item => item.id), [first, copyId, next]);
    // A resolved `after: null` means "first", not "unknown"; reading it as unknown made a cycle.
    const items = [{ id: first, kind: 'note', label: 'R', children: [] }, { id: next, kind: 'note', label: 'T', children: [] }];
    entities.apply(items, [], [
      { entity: `note:${first}`, state: { kind: 'note', label: 'R', parent: null, after: null } },
      { entity: `note:${copyId}`, state: { kind: 'note', label: 'R (conflict copy)', parent: null, after: first } },
    ], { blob: () => null, known: entity => (entity === `note:${next}` ? { kind: 'note', label: 'T', parent: null, after: first } : null) });
    assert.deepEqual(items.map(item => item.id), [first, copyId, next]);
  }

  const a = device('a'), b = device('b');
  const folder = a.store.create({ kind: 'folder', label: 'Projects' });
  const note = a.store.create({ label: 'Roadmap', parentId: folder.id, content: '# Roadmap\n\nShip sync.' });
  const database = a.store.create({ kind: 'database', label: 'Tasks', parentId: folder.id });
  a.store.databaseAddRow({ id: database.id, label: 'Write tests' });
  mkdirSync(join(dir, 'a', 'notes', 'imports', 'a'.repeat(32)), { recursive: true });
  writeFileSync(join(dir, 'a', 'notes', 'imports', 'a'.repeat(32), 'photo.png'), Buffer.from([137, 80, 78, 71, 1, 2, 3]));
  pull(b, a);
  assert.equal(tree(b), tree(a), 'tree, labels and order match');
  assert.equal(b.store.read(note.id).content, '# Roadmap\n\nShip sync.');
  assert.equal(b.store.databaseRead(database.id).rows.length, 1);
  assert.deepEqual(readFileSync(join(dir, 'b', 'notes', 'imports', 'a'.repeat(32), 'photo.png')), Buffer.from([137, 80, 78, 71, 1, 2, 3]));
  assert.equal(pull(b, a).frames, 0, 'resume from cursors sends no frame when nothing changed');

  // A one-word edit of a 100 KB page travels as a small delta.
  const long = `${'Lorem ipsum dolor sit amet. '.repeat(3700)}\nEnd.`;
  a.store.save({ ...a.store.read(note.id), content: long });
  pull(b, a);
  a.store.save({ ...a.store.read(note.id), content: long.replace('End.', 'Done.') });
  const small = pull(b, a);
  assert.equal(b.store.read(note.id).content, long.replace('End.', 'Done.'));
  assert(small.wire < 2_500, `small edit wire bytes ${small.wire}`);

  // Concurrent edits keep both versions as copies; both devices end with the same tree.
  a.store.save({ ...a.store.read(note.id), content: 'Version from A' });
  b.store.save({ ...b.store.read(note.id), content: 'Version from B' });
  pull(a, b); pull(b, a);
  assert.equal(tree(a), tree(b));
  const siblings = a.store.list().items.find(item => item.id === folder.id).children;
  const copy = siblings[siblings.findIndex(item => item.id === note.id) + 1];
  assert.match(copy.label, /^Roadmap \(conflict copy\)$/);
  assert.deepEqual([a.store.read(note.id).content, a.store.read(copy.id).content].sort(), ['Version from A', 'Version from B']);

  // Moves keep a deterministic order and deletes land in the receiver's trash.
  a.store.move({ id: database.id, parentId: folder.id, beforeId: note.id });
  pull(b, a);
  assert.equal(tree(a), tree(b));
  a.store.remove(copy.id);
  pull(b, a);
  assert.equal(tree(a), tree(b));
  assert(b.store.trash().some(entry => entry.id === copy.id));

  // A device without "Sync notes here" keeps only its own notes, and replicas receive them.
  const laptop = device('laptop');
  const own = laptop.store.create({ label: 'Laptop idea', content: 'From the laptop' });
  pull(laptop, a, 'owned');
  assert(!laptop.store.list().items.some(item => item.id === folder.id), 'others’ notes stay off a partial device');
  pull(a, laptop, 'own');
  assert.equal(a.store.read(own.id).content, 'From the laptop');
  assert(existsSync(join(dir, 'a', 'notes', 'pages', `${own.id}.md`)));
  for (const target of [a, b, laptop]) target.sync.close();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('NOTES_SYNC_TREE_PAGES_DATABASES_UPLOADS_CONFLICTS_OK');
