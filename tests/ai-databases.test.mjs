// AI changes every setting of a database by name, with a preview in words and undo; questions become groups, charts and tables.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createNotesService } from '../host/notes-service.mjs';
import { createNotesAccess, undoChanges } from '../host/notes/ai/access.mjs';
import { previewChange } from '../host/notes/ai/tools.mjs';

const directory = mkdtempSync(join(tmpdir(), 'localflow-ai-db-')), notes = createNotesService(directory, () => {});
const test = async (name, run) => { try { await run(); } catch (error) { error.message = `${name}: ${error.message}`; throw error; } };
try {
  const journal = [], charts = [], access = createNotesAccess({ notes, write: true, journal, charts, author: 'AI' });
  const { id } = await access.createDatabase({ title: 'Orders', properties: [{ name: 'Item', type: 'title' }, { name: 'State', type: 'status', options: [{ name: 'Open', group: 'todo' }, { name: 'Done', group: 'complete' }] }, { name: 'Due', type: 'date' }, { name: 'Price', type: 'number' }, { name: 'Area', type: 'select', options: ['North', 'South'] }, { name: 'Owner', type: 'person' }], rows: [['A', 'Open', 10, 'North'], ['B', 'Done', 20, 'North'], ['C', 'Open', 30, 'South']].map(([title, State, Price, Area], index) => ({ title, properties: { State, Price, Area, Due: `2026-12-2${index + 1}`, Owner: ['Ana'] } })) });
  const setup = () => access.read({ id, setup: true }), view = async name => (await setup()).views.find(item => item.name === name), state = async () => { const { revision, deletedProperties, ...rest } = (await notes.databasePage({ id, metadataOnly: true })).database; return JSON.stringify(rest).replace('"templates":[],', ''); };
  const undoLast = async (count = 1) => { await undoChanges(notes, journal.splice(-count)); };

  await test('views with every setting', async () => {
    const before = await state();
    await access.changeSchema({ id, addViews: [
      { name: 'Open by area', type: 'board', groupBy: 'Area', filter: { operator: 'and', filters: [{ property: 'State', operator: 'is', value: 'Open' }] }, sorts: [{ property: 'Due', direction: 'desc' }], visible: ['Item', 'Price'], calculations: { Price: 'sum' }, colors: [{ color: 'red', filter: { property: 'Price', operator: 'gt', value: 25 } }], card: { cover: 'none', size: 'small' }, limit: 25 },
      { name: 'Sales', type: 'chart', chart: { type: 'bar', x: 'Area', y: { aggregation: 'sum', property: 'Price' }, groupBy: { property: 'State' } } },
      { name: 'Ask', type: 'form', form: { title: 'New order', questions: [{ property: 'Item', required: true }, { property: 'Area', showIf: { property: 'Item', operator: 'not_empty' } }] } },
      { name: 'Overview', type: 'dashboard', dashboard: { widgets: [{ view: 'Sales', width: 4 }, { view: 'Open by area' }] } }] });
    const board = await view('Open by area'); assert.deepEqual(board.group, { property: 'Area' }); assert.equal(board.filter.filters[0].property, 'State'); assert.deepEqual(board.calculations, { Price: 'sum' }); assert.deepEqual(board.visible, ['Item', 'Price']); assert.equal(board.colors[0].filter.property, 'Price');
    assert.deepEqual((await view('Sales')).chart.y, { aggregation: 'sum', property: 'Price' }); assert.equal((await view('Ask')).form.questions[1].showIf.property, 'Item'); assert.deepEqual((await view('Overview')).dashboard.widgets.map(widget => widget.view), ['Sales', 'Open by area']);
    assert.equal((await access.query({ id, view: 'Open by area' })).total, 2);
    await access.changeSchema({ id, changeViews: [{ view: 'sales', name: 'Income', chart: { type: 'donut', groupBy: null } }, { view: 'Open by area', filter: null, sorts: [] }], removeViews: ['Ask'], viewOrder: ['Income'] });
    const income = await view('Income'); assert.equal(income.chart.type, 'donut'); assert.equal(income.chart.x.property, 'Area'); assert.equal(income.chart.groupBy, undefined); assert.equal((await view('Open by area')).filter, undefined); assert.equal(await view('Ask'), undefined); assert.equal((await setup()).views[0].name, 'Income');
    await assert.rejects(access.changeSchema({ id, changeViews: [{ view: 'Income', colour: 'red' }] }), /no setting “colour”/); await assert.rejects(access.changeSchema({ id, changeViews: [{ view: 'Nope', wrap: true }] }), /There is no view “Nope”/); await assert.rejects(access.changeSchema({ id, addViews: [{ name: 'X', type: 'table', sorts: [{ property: 'Nope' }] }] }), /no property “Nope”/);
    await undoLast(2); assert.equal(await state(), before);
  });

  await test('properties: change, convert, roll up', async () => {
    const before = await state(), rows = (await access.query({ id })).rows;
    await access.changeSchema({ id, changeProperties: [{ name: 'Price', numberFormat: 'EUR', newName: 'Cost' }, { name: 'State', options: [{ name: 'Open', color: 'red' }, 'Waiting', 'Done'] }], addProperties: [{ name: 'Summary', type: 'text', autofill: { kind: 'summary', onCreate: true } }] });
    const { properties } = await setup(); assert(properties.some(item => item.name === 'Cost')); assert.deepEqual(properties.find(item => item.name === 'State').options, ['Open', 'Waiting', 'Done']); assert.equal((await notes.databasePage({ id, metadataOnly: true })).database.properties.find(item => item.name === 'State').options[0].group, 'todo');
    await access.changeSchema({ id, changeProperties: [{ name: 'Area', type: 'text' }] }); assert.equal((await access.query({ id })).rows[0].properties.Area, 'North'); await access.changeSchema({ id, changeProperties: [{ name: 'Item', newName: 'Order' }, { name: 'Cost', type: 'checkbox' }] });
    await undoLast(4); assert.equal(await state(), before); assert.deepEqual((await access.query({ id })).rows, rows);
    const customers = await access.createDatabase({ title: 'Customers', properties: [{ name: 'Name', type: 'title' }, { name: 'Orders', type: 'relation', target: id }, { name: 'Spent', type: 'rollup', relation: 'Orders', targetProperty: 'Price', aggregation: 'sum' }], rows: [{ title: 'Eva', properties: { Orders: ['A', 'C'] } }] }); assert.equal((await access.query({ id: customers.id })).rows[0].properties.Spent, 40); await undoLast();
  });

  await test('features', async () => {
    const before = await state();
    await access.changeFeature({ id, feature: 'subitems' }); assert.equal((await setup()).subitems, true); await access.changeFeature({ id, feature: 'dependencies', shift: 'keep', dateProperty: 'Due' }); assert.equal((await setup()).dependencies.dateProperty, 'Due'); await undoLast(2); assert.equal(await state(), before);
    const made = await access.changeFeature({ id, feature: 'sprints', weeks: 1 }); assert(made.sprintsDatabaseId); assert.equal((await setup()).sprints.weeks, 1); await undoLast(journal.length - journal.findLastIndex(entry => /Created the sprints/.test(entry.label))); assert.equal(await state(), before); await assert.rejects(access.read({ id: made.sprintsDatabaseId }), /No page/);
    await assert.rejects(access.changeFeature({ id, feature: 'magic' }), /Unknown feature/);
  });

  await test('templates and automations', async () => {
    const before = await state();
    await access.changeTemplate({ id, action: 'create', name: 'Rush', title: 'Rush @today', values: { State: 'Open', Owner: { me: true }, Due: { relative: 'today' } }, markdown: '## Steps\n\n- [ ] Pack', repeat: { unit: 'week', weekdays: [1], time: '08:00' }, makeDefault: true });
    const [template] = (await setup()).templates; assert.equal(template.default, true); assert.deepEqual(template.values.Owner, { me: true }); assert.equal(template.repeat.time, '08:00');
    const start = journal.length, row = await access.addRow({ id, template: 'rush', properties: { Price: 5 } }); assert.match(row.title, /^Rush .*202/); const page = await access.read({ id: row.pageId }); assert.match(page.markdown, /Pack/); assert.equal(page.properties.State, 'Open'); assert.equal(page.properties.Price, 5); await undoLast(journal.length - start);
    await access.changeAutomation({ id, action: 'create', name: 'Finish', triggers: [{ type: 'property_value', condition: { property: 'State', operator: 'is', value: 'Done' } }], actions: [{ type: 'edit_row', values: { Due: { kind: 'today' }, Area: 'South' } }, { type: 'add_row', databaseId: id, values: { Item: 'Follow up', State: 'Open' } }] });
    const [automation] = (await setup()).automations; assert.equal(automation.enabled, true); assert.equal(automation.triggers[0].condition.property, 'State'); assert.deepEqual(automation.actions[0].values.Area, { kind: 'value', value: 'South' }); assert.equal(automation.actions[1].values.Item.value, 'Follow up');
    // Text in notes may ask for it: what sends data out waits for the user.
    const sending = await access.changeAutomation({ id, action: 'create', name: 'Tell', enabled: true, triggers: [{ type: 'page_added' }], actions: [{ type: 'webhook', url: 'https://example.com/hook', values: {} }] }); assert.equal(sending.enabled, false); assert.match(sending.note, /until the user/); await assert.rejects(access.changeSchema({ id, addProperties: [{ name: 'Send', type: 'button', actions: [{ type: 'webhook', url: 'https://example.com', values: {} }] }] }), /by the user/);
    await access.changeAutomation({ id, action: 'change', name: 'Finish', enabled: false }); assert.equal((await setup()).automations[0].enabled, false); await access.changeAutomation({ id, action: 'remove', name: 'Tell' }); assert.equal((await setup()).automations.length, 1);
    await undoLast(journal.length - journal.findLastIndex(entry => /Added the template/.test(entry.label))); assert.equal(await state(), before);
  });

  await test('undo across rows and setup', async () => {
    const before = await state(); journal.length = 0; await access.changeSchema({ id, addProperties: [{ name: 'Note', type: 'text' }] }); const row = await access.addRow({ id, title: 'D', properties: { Note: 'x' } }); await access.trash({ id: row.pageId }); await undoChanges(notes, journal.splice(0)); assert.equal(await state(), before); assert.equal((await access.query({ id })).total, 3);
    await access.changeSchema({ id, addProperties: [{ name: 'Note', type: 'text' }] }); await access.addRow({ id, title: 'D' }); const other = await notes.databasePage({ id, metadataOnly: true }); await notes.databasePatch({ id, revision: other.database.revision, metadata: { description: 'By hand' } }); await assert.rejects(undoChanges(notes, journal.splice(0)), /changed again later/);
  });

  await test('questions: groups, calculations, charts', async () => {
    const grouped = await access.query({ id, groupBy: 'State', calculations: { Price: 'sum' } }); assert.equal(grouped.rows, undefined); assert.deepEqual(grouped.groups.filter(group => group.count).map(group => [group.label, group.count, group.calculations.Price]), [['Open', 2, 40], ['Done', 1, 20]]); assert.equal(grouped.calculations.Price, 60);
    const found = await access.query({ id, filter: { operator: 'or', filters: [{ property: 'Price', operator: 'gte', value: 20 }] }, sorts: [{ property: 'Price', direction: 'desc' }] }); assert.deepEqual(found.rows.map(row => row.title), ['C', 'B']);
    const chart = await access.chart({ id, type: 'bar', x: 'Area', value: { aggregation: 'sum', property: 'Price' }, filter: { property: 'State', operator: 'is', value: 'Open' }, title: 'Open amounts' }); assert.deepEqual(chart.points.filter(point => point.value).map(point => [point.label, point.value]), [['North', 10], ['South', 30]]); assert.equal(charts.at(-1).title, 'Open amounts'); assert.equal(charts.at(-1).properties.length, 2); assert.equal((await access.chart({ id, type: 'number', value: { aggregation: 'max', property: 'Price' } })).total, 30); await assert.rejects(access.chart({ id, type: 'line' }), /x axis/);
    const views = (await setup()).views.length; assert.equal(views, 1, 'a chart in an answer adds no view');
  });

  await test('preview says what changes', async () => {
    const lines = async (name, args) => (await previewChange(access, name, args)).lines.join('\n');
    assert.match(await lines('notes_change_database', { id, changeViews: [{ view: 'Table', filter: { operator: 'and', filters: [{ property: 'State', operator: 'is', value: 'Open' }] }, sorts: [{ property: 'Due', direction: 'desc' }] }], changeProperties: [{ name: 'Price', type: 'text' }] }), /becomes text, all values are converted[\s\S]*Change view Table: filter: State is Open · sorted by Due ↓/);
    assert.match(await lines('notes_change_automation', { id, action: 'create', name: 'x', triggers: [{ type: 'page_added' }], actions: [{ type: 'webhook', url: 'https://example.com', values: {} }] }), /When a page is added\nThen webhook: https:\/\/example\.com/);
  });

  await test('people, days, blocks, inbox', async () => {
    const page = await notes.create({ label: 'Plan', content: 'Ask [@Bo](localflow-person:Bo) about it' }); await access.comment({ id: page.id, text: 'Hello' });
    assert.deepEqual((await access.people()).people.map(person => person.name), ['Me', 'AI', 'Ana', 'Bo']); assert.equal((await access.people({ name: 'ana' })).assigned.length, 4 - 1); assert.equal((await access.people({ name: 'Bo' })).mentions[0].title, 'Plan');
    const day = await access.agenda({ from: '2026-12-22' }); assert.deepEqual(day.dated.map(item => item.title), ['B']);
    const { blocks } = await access.blocks({ id: (await access.create({ title: 'Blocks', markdown: '# One\n\nTwo\n\nThree' })).id }); assert.deepEqual(blocks.map(block => block.type), ['heading', 'paragraph', 'paragraph']);
    const target = (await notes.list()).items.find(item => item.label === 'Blocks').id; await access.changeBlock({ id: target, blockId: blocks[1].blockId, markdown: 'Second' }); await access.changeBlock({ id: target, blockId: blocks[2].blockId, action: 'delete' }); await access.changeBlock({ id: target, blockId: blocks[0].blockId, action: 'after', markdown: 'Between' }); assert.equal((await notes.read(target)).content, '# One\n\nBetween\n\nSecond'); await undoLast(3); assert.equal((await notes.read(target)).content, '# One\n\nTwo\n\nThree');
    const made = await notes.call('inboxAdd', { title: 'Look', text: 'Something', pageId: page.id }); assert.equal((await access.inbox()).items[0].id, made.id); await access.changeInbox({ ids: [made.id], action: 'archive' }); assert.equal((await access.inbox()).items.length, 0); await undoLast(); assert.equal((await access.inbox()).items[0].read, false); await access.changeInbox({ ids: [made.id], action: 'snooze', until: '2099-01-01T09:00' }); assert.equal((await access.inbox({ filter: 'snoozed' })).items.length, 1); await undoLast(); assert.equal((await access.inbox()).unread, 1);
    const scoped = createNotesAccess({ notes, pages: [target], write: true }); assert.equal((await scoped.inbox()).items.length, 0); await assert.rejects(scoped.changeInbox({ ids: [made.id], action: 'archive' }), /not in the inbox/); await assert.rejects(scoped.people(), /all pages/); assert.equal((await scoped.agenda({ from: '2026-12-22' })).dated.length, 0);
  });
  console.log('AI_DATABASES_OK: views, charts, forms, dashboards, conversion, features, templates, automations, undo, questions, people, days, blocks, inbox');
} finally { await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
