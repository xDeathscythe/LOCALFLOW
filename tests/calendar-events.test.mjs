// Calendar events of database rows: repeating dates (days, weeks, months, years, until a day, skipped days), details from
// the properties Location, Description, Guests and Color, and reminders, read through the real notes service.
//   node tests/calendar-events.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotesService } from '../host/notes-service.mjs';
import { eventProperties, occurrences, repeatOf, shiftDays } from '../host/notes/workspace/calendar-events.mjs';

const days = list => list.map(entry => entry.occurrence);
assert.deepEqual(days(occurrences({ start: '2027-01-04', repeat: { every: 1, unit: 'week' } }, '2027-01-01', '2027-01-31')), ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
assert.deepEqual(days(occurrences({ start: '2027-01-04T09:30', end: '2027-01-04T10:00', repeat: { every: 2, unit: 'day', until: '2027-01-10', skip: ['2027-01-08'] } }, '2027-01-01', '2027-01-31')), ['2027-01-04', '2027-01-06', '2027-01-10']);
assert.deepEqual(occurrences({ start: '2027-01-04T09:30', end: '2027-01-04T10:00', repeat: { every: 1, unit: 'day' } }, '2027-01-05', '2027-01-05')[0], { occurrence: '2027-01-05', start: '2027-01-05T09:30', end: '2027-01-05T10:00' }, 'Local times keep their hour.');
assert.deepEqual(days(occurrences({ start: '2027-01-31', repeat: { every: 1, unit: 'month' } }, '2027-01-01', '2027-06-30')), ['2027-01-31', '2027-03-31', '2027-05-31'], 'Months without the day are skipped.');
assert.deepEqual(days(occurrences({ start: '2024-02-29', repeat: { every: 1, unit: 'year' } }, '2024-01-01', '2032-12-31')), ['2024-02-29', '2028-02-29', '2032-02-29']);
assert.deepEqual(days(occurrences({ start: '2027-01-30', end: '2027-02-02', repeat: { every: 1, unit: 'week' } }, '2027-02-01', '2027-02-07')), ['2027-01-30', '2027-02-06'], 'A stay that began before the range still shows.');
assert.equal(occurrences({ start: '2027-01-01', repeat: { every: 1, unit: 'day' } }, '2027-01-01', '2030-12-31').length, 500, 'At most 500 per row.');
assert.equal(repeatOf({ repeat: { every: 0, unit: 'week' } }), null); assert.equal(repeatOf({ repeat: { every: 1, unit: 'hour' } }), null);
assert.equal(shiftDays('2027-03-27T10:00', 2), '2027-03-29T10:00'); assert.equal(shiftDays('2027-12-31', 1), '2028-01-01');
assert.deepEqual(eventProperties([{ id: 'a', name: 'Location', type: 'text' }, { id: 'b', name: 'Description', type: 'text' }, { id: 'c', name: 'Guests', type: 'person' }, { id: 'd', name: 'Color', type: 'select' }, { id: 'e', name: 'Notes', type: 'number' }]), { location: 'a', description: 'b', guests: 'c', color: 'd' });

const directory = mkdtempSync(join(tmpdir(), 'localflow-calendar-events-')), profile = join(directory, 'profile'); mkdirSync(profile); const notes = createNotesService(profile, () => {});
try {
  const database = await notes.create({ kind: 'database', label: 'Team events' }), page = async () => (await notes.databasePage({ id: database.id, metadataOnly: true })).database;
  await notes.databasePatch({ id: database.id, revision: (await page()).revision, properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'when', name: 'When', type: 'date' }, { id: 'where', name: 'Location', type: 'place' }, { id: 'about', name: 'Description', type: 'text' }, { id: 'guests', name: 'Guests', type: 'text' }, { id: 'tint', name: 'Color', type: 'select', options: [{ name: 'Urgent', color: 'red' }, { name: 'green', color: 'gray' }] }] });
  const add = async (label, values) => (await notes.databasePageAction({ id: database.id, action: 'add', templateId: 'none', label, values })).rowId;
  await add('Standup', { when: { start: '2027-01-04T09:30', end: '2027-01-04T09:45', reminder: { minutesBefore: 10 }, repeat: { every: 1, unit: 'week', skip: ['2027-01-11'] } }, where: { name: 'Room 4', address: 'Main Street 1' }, about: { rich: [{ text: 'Plans for the week' }] }, guests: 'Ana, Ben', tint: 'Urgent' });
  await add('Review', { when: { start: '2027-01-14' }, tint: 'green' });
  await add('Older repeat', { when: { start: '2026-11-02', repeat: { every: 4, unit: 'week', until: '2027-01-31' } } });
  await notes.call('workspaceSave', { calendar: { sources: [{ id: database.id, property: 'when', color: 'blue' }], reminders: false, google: false } });
  const entries = await notes.call('calendarRead', { from: '2027-01-01', to: '2027-01-31' }), titled = name => entries.filter(entry => entry.title === name && entry.start.slice(0, 10) <= '2027-01-31'); // the store adds a day on both sides
  assert.deepEqual(titled('Standup').map(entry => entry.start), ['2027-01-04T09:30', '2027-01-18T09:30', '2027-01-25T09:30'], 'Weekly, without the skipped day.');
  const standup = titled('Standup')[1];
  assert.deepEqual([standup.occurrence, standup.end, standup.location, standup.description, standup.guests, standup.color, standup.reminder, standup.repeat, standup.seriesStart], ['2027-01-18', '2027-01-18T09:45', 'Room 4, Main Street 1', 'Plans for the week', 'Ana, Ben', 'red', 10, { every: 1, unit: 'week', until: undefined }, '2027-01-04T09:30']);
  assert.equal(titled('Review')[0].color, 'green', 'An option named like a calendar colour gives that colour.');
  assert.deepEqual(titled('Older repeat').map(entry => entry.start), ['2027-01-25'], 'A series that began months earlier shows in later months.');
  // A repeating date with a reminder rings before each repeat (here: the coming weeks from today).
  const soon = new Date(Date.now() + 2 * 86_400_000), key = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
  await add('Weekly call', { when: { start: `${key}T15:00`, reminder: { minutesBefore: 30 }, repeat: { every: 1, unit: 'week' } } });
  const rings = (await notes.call('reminderList', { from: Date.now(), to: Date.now() + 30 * 86_400_000 })).filter(item => item.title === 'Weekly call');
  assert(rings.length >= 4, `A reminder before every repeat: ${JSON.stringify(rings)}`); assert(rings.every(item => item.property === 'when'), 'The property is named without the day.');
  assert.equal(new Date(rings[1].at).getTime() - new Date(rings[0].at).getTime(), 7 * 86_400_000, 'One week apart.');
  console.log('CALENDAR_EVENTS_OK: repeats, skipped days, details, colours and reminders of database events');
} finally { notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
