import assert from 'node:assert/strict';
import { formatDate, parseDateWords, reminderAt } from '../src/lib/dates.ts';
const now = new Date(2026, 11, 25, 10, 30); // Friday
const start = (text: string) => parseDateWords(text, now)?.start ?? null;
for (const [text, expected] of Object.entries({
  today: '2026-12-25', tomorrow: '2026-12-26', yesterday: '2026-12-24', 'tomorrow 5pm': '2026-12-26T17:00', 'tomorrow at 9': '2026-12-26T09:00', '5pm tomorrow': '2026-12-26T17:00',
  friday: '2027-01-01', 'next wednesday': '2026-12-30', 'next monday': '2026-12-28', 'last monday': '2026-12-21', 'in 3 days': '2026-12-28', '2 weeks ago': '2026-12-11', 'in 1 month': '2027-01-25', 'next week': '2027-01-01',
  '12 mar 2027': '2027-03-12', 'March 3rd, 2027': '2027-03-03', '2027-02-28 14:15': '2027-02-28T14:15', '24.12.2026': '2026-12-24', 'in 2 hours': '2026-12-25T12:30', '9am': '2026-12-26T09:00', noon: '2026-12-25T12:00', 'at 11:15': '2026-12-25T11:15',
})) assert.equal(start(text), expected, text);
for (const text of ['', 'hello', '31 feb 2027', '25:99', 'the 5', '12', 'may be', 'sat down']) assert.equal(start(text), null, `“${text}” is no date.`);
assert.deepEqual(parseDateWords('dec 27 to dec 30', now), { start: '2026-12-27', end: '2026-12-30' });
assert.deepEqual(parseDateWords('tomorrow 9am - 11am', now), { start: '2026-12-26T09:00', end: '2026-12-26T11:00' });
assert.equal(parseDateWords('dec 30 to dec 27 2026', now), null);
assert.equal(formatDate({ start: '2026-12-26' }, { format: 'relative' }, now), 'Tomorrow');
assert.equal(formatDate({ start: '2026-12-25T09:00', end: '2026-12-25T10:15' }, { format: 'ymd', time: '24' }, now), '2026-12-25 09:00 → 10:15');
assert.equal(formatDate({ start: '2027-03-05' }, { format: 'full' }, now), 'March 5, 2027');
assert.equal(reminderAt({ start: '2026-12-26', reminder: { minutesBefore: 1440, at: '09:00' } }), new Date(2026, 11, 25, 9).toISOString());
console.log('DATES_OK: words, ranges, formats and reminders');
