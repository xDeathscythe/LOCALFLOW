import assert from 'node:assert/strict';
import './setup.mjs';

const { createFake } = await import('@/core/fake');
const { store, actions } = createFake();
await actions.start();
const tree = () => store.tree.get();
assert.ok(tree().byId.size >= 60, `${tree().byId.size} pages`);
assert.equal(store.link.get().phase, 'online');

const before = tree().byId.get('recepti-0002');
await actions.renameNode('trip-0001', 'Spring trip');
assert.equal(tree().byId.get('trip-0001').label, 'Spring trip');
assert.equal(tree().byId.get('recepti-0002'), before, 'untouched pages keep their identity');
assert.equal(tree().byId.get('home-0001').children[0].label, 'Spring trip');

const id = await actions.createPage({ label: 'New', parentId: 'home-0001', content: 'one' });
await actions.appendToPage(id, 'two');
assert.equal(store.page(id).get().page.content, 'one\n\ntwo');
await actions.moveNode(id, 'trip-0001');
await actions.moveNode('trip-0001', id);
assert.equal(tree().byId.get('trip-0001').parentId, 'home-0001', 'a page cannot move into itself');
await actions.removeNode('trip-0001');
assert.equal(tree().byId.has(id), false);
await actions.restoreNode('trip-0001');
assert.equal(tree().byId.get(id).parentId, 'trip-0001');

for (const [query, hit] of [['visnjama', 'recepti-0003'], ['kompj', undefined], ['моста', undefined], ['магла', 'dnevnik-0002'], ['石庭', 'japan-0002'], ['قهوة', 'arabic-0002']])
  assert.equal(store.search(query).get().hits[0]?.id, hit, query);

assert.ok(store.page('work-0008').get().page.conflict);
await actions.resolveConflict('work-0008', 'theirs');
assert.match(store.page('work-0008').get().page.content, /four weeks/);

const board = store.database('tasks-0001', { viewId: 'tasks-board' });
await actions.patchRow('tasks-0001', 'task-0001', { status: 'Done' });
assert.equal(board.get().rows.find(row => row.id === 'task-0001').values.status, 'Done');

const { gardens } = await actions.garden('list'), garden = await actions.garden('open', { id: gardens[0].id });
const { groupsOf } = await import('~/src/garden/geometry.mjs');
assert.deepEqual(groupsOf(garden.thoughts).map(ids => ids.length), [5, 5, 4]);

// Every hook in one React component.
const { createElement } = await import('react'), { renderToString } = await import('react-dom/server'), { createHooks } = await import('@/core/hooks');
const hooks = createHooks(store), Screen = () => {
  const values = [hooks.useLink().phase, hooks.useSync().phase, hooks.useSettings().theme, hooks.useTree().items.length, hooks.useNode('home-0001').label, hooks.usePage('recepti-0002').page.label, hooks.useRecent(3).length,
    hooks.useSearch('sarma').hits.length, hooks.useVoice().phase, hooks.useRecordings().length, hooks.useDatabase('tasks-0001').rows.length, hooks.useTrash().length];
  return createElement('p', null, values.join('|'));
};
assert.match(renderToString(createElement(Screen)), /online\|\w+\|night\|\d+\|Home\|Sarma\|3\|1\|idle\|5\|14\|1/);

let levels = 0; actions.onLevel(() => levels++);
await actions.startVoice();
for (let i = 0; i < 100 && !store.voice.get().text; i++) await new Promise(done => setTimeout(done, 100));
assert.ok(store.voice.get().text.length > 10 && levels > 5);
assert.equal((await actions.stopVoice()).state, 'done');
assert.equal(store.voice.get().phase, 'idle');
console.log(`sample data: ${tree().byId.size} pages`);
process.exit(0);
