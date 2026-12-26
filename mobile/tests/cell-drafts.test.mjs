// A phone restart, a delayed acknowledgement, and edits made on the computer.
import assert from 'node:assert/strict';
import './setup.mjs';
const { createCellDrafts, matchesCell } = await import('../src/database/drafts.ts');
const { createDatabases } = await import('../src/core/database.ts');

const files = new Map();
const storage = { setItem: (key, value) => files.set(key, value), getItem: key => files.get(key) };
const entry = { databaseId: 'garden', rowId: 'one', propertyId: 'cost', type: 'number', name: 'Cost', before: 5, text: '42' };
const first = createCellDrafts(storage);
first.keep(entry);
first.keep({ ...entry, text: '42.5' });
first.drop(entry);
const second = createCellDrafts(storage);
const [restored] = second.read();
assert.equal(restored.text, '42.5');
assert.ok(matchesCell(restored, 'number', 5));
assert.ok(!matchesCell(restored, 'number', 6));
assert.ok(!matchesCell(restored, 'text', 5));

let type = 'number', cost = 6, revision = '1', writes = 0, race = false;
const link = {
  state: { get: () => ({ phase: 'online' }) },
  async call(method, input) {
    assert.equal(input.id, 'garden');
    if (method === 'database.row') {
      const value = { database: { revision, properties: [{ id: 'cost', type }] }, rows: [{ id: 'one', values: { cost } }] };
      if (race) { cost = 8; revision = '2'; }
      return { value };
    }
    assert.equal(method, 'database.patch');
    writes++;
    if (input.revision !== revision) throw Error('Revision changed');
    cost = input.rows[0].values.cost;
  },
};
const values = { get: (key, fallback) => files.get(key) ?? fallback, set: (key, value) => files.set(key, value) };
const db = createDatabases({ link, resolve: key => key, values, tree: { get: () => ({ byId: new Map() }) } });
const save = () => db.patchRow('garden', 'one', { cost: Number(restored.text) }, { cost: restored.before }, restored).then(() => second.drop(restored));
await assert.rejects(save, /row changed/);
type = 'text';
await assert.rejects(save, /property changed/);
type = 'number';
assert.equal(writes, 0);
cost = 5; race = true;
await assert.rejects(save, /Revision changed/);
assert.equal(cost, 8);
assert.equal(writes, 1);
assert.equal(second.read().length, 1);
cost = 5; race = false;
await save();
assert.equal(cost, 42.5);
assert.equal(createCellDrafts(storage).read().length, 0);
console.log('Mobile cell drafts survived restart and respected newer values.');
