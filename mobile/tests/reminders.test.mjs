import assert from 'node:assert/strict';
import './setup.mjs';
const { plan, reconcile, later, answerAlarm } = await import('@/activity/schedule');
const now = Date.now(), host = 'studio', page = { pageId: 'one', id: 1, at: now + 5000, title: 'Postcards', text: 'Send' };
const row = { pageId: 'row', property: 'Due', at: now + 1000, title: 'Tickets', text: 'Book' };
const input = { host, reminders: [page, row, { ...page, pageId: 'gone' }, { ...page, at: now - 5000 }], items: [] };
const known = id => id !== 'gone';
const alarms = plan(input, known, now);
assert.deepEqual(alarms.map(item => item.pageId), ['row', 'one']);
const pending = new Map(), unrelated = { identifier: 'different-feature' };
pending.set(unrelated.identifier, unrelated);
let asked = 0, scheduled = 0, granted = false;
const scheduler = {
  async pending() { return [...pending.values()]; },
  async allow() { asked++; return granted; },
  async schedule(value) { scheduled++; pending.set(value.identifier, value); },
  async cancel(id) { pending.delete(id); },
};
await reconcile(host, [], scheduler); assert.equal(asked, 0);
await reconcile(host, alarms, scheduler); assert.equal(asked, 1); assert.equal(scheduled, 0);
granted = true;
await reconcile(host, alarms, scheduler);
await reconcile(host, alarms, scheduler);
assert.equal(scheduled, 2); assert.equal(asked, 2);
const delayed = later(alarms[0], now);
assert.equal(delayed.at, now + 3600000);
await scheduler.schedule(delayed);
await reconcile(host, [alarms[1]], scheduler);
assert(!pending.has(alarms[0].identifier)); assert(pending.has(delayed.identifier));
await reconcile('', [], scheduler); assert.deepEqual([...pending.values()], [unrelated]);
const opened = [], dismissed = [];
const device = { ...scheduler, open: id => opened.push(id), dismiss: async id => dismissed.push(id) };
for (const action of ['Done', 'Open', 'Later']) await answerAlarm(alarms[0], action, now, device);
assert.deepEqual(opened, ['row']); assert.equal(dismissed.length, 3);
assert.deepEqual(pending.get(delayed.identifier), delayed);
console.log('Page and row alarms, first permission, denial, cancellation, Later and unpair.');
