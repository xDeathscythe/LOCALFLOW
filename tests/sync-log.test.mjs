import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSyncLog, conflictCopyId, stable } from '../electron/sync/sync-log.mjs';

const dir = mkdtempSync(join(tmpdir(), 'localflow-sync-log-'));
const device = id => ({ id, log: createSyncLog(join(dir, `${id}.sqlite`), id), store: new Map() });
const edit = (target, entity, patch) => {
  if (patch === null) target.store.delete(entity);
  else target.store.set(entity, { ...(target.store.get(entity) || {}), ...patch });
  return target.log.record(target.store, 'note:');
};
// One T3-style pull: the subscriber sends its cursors and applies what it is missing.
const pull = (to, from, scope = 'all') => {
  const cursors = to.log.cursors();
  const { events } = from.log.readSince({ cursors, subscriber: to.id, scope, limit: 100_000 });
  const { entities } = to.log.receive(events, { complete: scope === 'all', from: cursors });
  const plan = to.log.plan(entities);
  for (const change of plan) change.state.deleted ? to.store.delete(change.entity) : to.store.set(change.entity, change.state);
  to.log.materialized(plan);
  assert.deepEqual(to.log.record(to.store, 'note:'), [], 'applying a peer change must not echo back as a local edit');
  return events.length;
};
const snapshot = target => stable([...target.store.entries()].sort(([a], [b]) => a.localeCompare(b)));

try {
  const a = device('a'), b = device('b'), c = device('c');
  edit(a, 'note:n1', { kind: 'note', label: 'Plan', parent: null, after: null, content: 'h1' });
  assert.equal(pull(b, a), 1);
  assert.equal(pull(b, a), 0, 'cursor resume sends nothing twice');
  assert.equal(snapshot(a), snapshot(b));

  // Concurrent content edits keep both versions: the later one stays, the other becomes a conflict copy.
  edit(a, 'note:n1', { content: 'h2' });
  edit(b, 'note:n1', { content: 'h3' });
  pull(c, b); pull(c, a);
  pull(a, b); pull(b, a);
  assert.equal(snapshot(a), snapshot(b));
  assert.equal(snapshot(a), snapshot(c), 'a replica receiving in another order converges');
  const copies = [...a.store.keys()].filter(key => key !== 'note:n1');
  assert.equal(copies.length, 1);
  assert.match(copies[0], /^note:c-[0-9a-f]{32}$/);
  const contents = [a.store.get('note:n1').content, a.store.get(copies[0]).content].sort();
  assert.deepEqual(contents, ['h2', 'h3']);
  assert.match(a.store.get(copies[0]).label, /\(conflict copy\)$/);
  assert.equal(a.store.get(copies[0]).after, 'n1');

  // Closing the fork gives the copy its own history, so it survives on every device.
  edit(a, 'note:n1', { label: 'Plan v2' });
  pull(b, a); pull(c, a);
  assert.equal(snapshot(a), snapshot(b));
  assert.equal(snapshot(a), snapshot(c));
  assert(b.store.has(copies[0]));
  assert.equal(b.log.resolve('note:n1').heads.length, 1);

  // Different fields merge without a copy.
  edit(a, 'note:n1', { label: 'Renamed on A' });
  edit(b, 'note:n1', { content: 'h4' });
  pull(a, b); pull(b, a); pull(c, a);
  assert.equal(snapshot(a), snapshot(b));
  assert.equal(snapshot(a), snapshot(c));
  assert.equal(a.store.get('note:n1').label, 'Renamed on A');
  assert.equal(a.store.get('note:n1').content, 'h4');
  assert.equal(a.store.size, 2);

  // An edit wins over a concurrent delete, so no work is lost.
  edit(a, 'note:n1', null);
  edit(b, 'note:n1', { content: 'h5' });
  pull(a, b); pull(b, a);
  assert.equal(snapshot(a), snapshot(b));
  assert.equal(a.store.get('note:n1').content, 'h5');
  edit(a, 'note:n1', null);
  pull(b, a);
  assert(!b.store.has('note:n1'), 'an uncontested delete propagates');

  // A device without "Sync notes here" serves only its own stream; partial subscribers get only what they created.
  const laptop = device('laptop');
  edit(laptop, 'note:l1', { kind: 'note', label: 'Laptop note', parent: null, after: null, content: 'l1' });
  pull(laptop, a, 'owned');
  assert.deepEqual([...laptop.store.keys()], ['note:l1'], 'others’ notes are not stored on a partial device');
  pull(a, laptop, 'own');
  assert.equal(a.store.get('note:l1').content, 'l1');
  edit(a, 'note:l1', { content: 'l2' });
  pull(laptop, a, 'owned');
  assert.equal(laptop.store.get('note:l1').content, 'l2', 'edits to its own notes come back');
  assert.equal(laptop.log.cursors({ completeOnly: true }).a, undefined, 'partial streams never mark an origin complete');
  assert.equal(c.log.cursors({ completeOnly: true }).a > 0, true);

  // Copy IDs are stable across devices and valid note file names.
  assert.equal(conflictCopyId('note:x', 'a:1'), conflictCopyId('note:x', 'a:1'));
  for (const target of [a, b, c, laptop]) target.log.close();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('SYNC_LOG_CONVERGES_WITH_CONFLICT_COPIES_OK');
