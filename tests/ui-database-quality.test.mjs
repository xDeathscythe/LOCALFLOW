// Real work in databases, done the way a person moving from another notes app does it: every check here was a defect once.
import assert from 'node:assert/strict';
import { openApp } from './ui-harness.mjs';
import { seed } from './ui-database-fixture.mjs';

const platform = process.argv.includes('--windows') ? 'windows' : 'mac', mod = platform === 'mac' ? 'Meta' : 'Control';
const app = await openApp({ platform, viewport: { width: 1280, height: 820 } }), { page } = app; page.setDefaultTimeout(8000);
const until = async (check, text) => { let last; for (let i = 0; i < 100; i++) { try { if (await check()) return; } catch (error) { last = error; } await page.waitForTimeout(60); } await page.screenshot({ path: process.env.SHOT || 'ui-database-quality-fail.png' }).catch(() => {}); assert.fail(`${text}${last ? `: ${last.message}` : ''}`); };
const tree = async () => { const result = await app.call('notes-list'); return Array.isArray(result) ? result : result.items; };
const rows = async id => (await app.call('notes-databasePage', { id, limit: 1000 })).rows, meta = async id => (await app.call('notes-databasePage', { id, metadataOnly: true })).database;
const newDatabase = async name => {
  await page.keyboard.press(`${mod}+k`); await page.getByRole('dialog').waitFor(); await page.keyboard.type('New database'); await page.keyboard.press('Enter');
  await until(async () => ['Untitled', 'New database'].includes(await page.getByLabel('Database title').inputValue()), 'a new database opens');
  await page.getByLabel('Database title').fill(name); await page.getByLabel('Database title').press('Enter');
  await until(async () => (await tree()).some(note => note.label === name), `${name} is named`); return (await tree()).find(note => note.label === name);
};
try {
  await app.section('notes'); await page.locator('.notesPageTreeRow').first().waitFor();
  const tasks = await newDatabase('Tasks'); await page.locator('.dbSetups button').filter({ hasText: 'Tasks' }).click(); await until(async () => (await meta(tasks.id)).properties.length > 3, 'the setup is used');
  // The icon of a database page stands where its title starts, as on every other page.
  const icon = await page.locator('.dbDesign .notePageIcon').boundingBox(), title = await page.getByLabel('Database title').boundingBox();
  assert(Math.abs(icon.x + 6 - title.x) < 4, `icon at ${icon.x}, title at ${title.x}`);
  // Typing straight after "New row" and after Enter loses no letter, however fast the next row comes.
  await page.locator('.dbTabs').getByRole('tab', { name: 'All', exact: true }).click(); const below = page.locator('.dbNewRow').getByRole('button', { name: 'New row' }); await below.waitFor();
  await below.click(); await page.keyboard.type('Write the brief'); await page.keyboard.press('Enter'); await page.keyboard.type('Call the printer'); await page.keyboard.press('Enter'); await page.keyboard.type('Book the van'); await page.keyboard.press('Tab');
  const names = async () => (await rows(tasks.id)).map(row => row.values.title).sort().join(' | ');
  await until(async () => await names() === 'Book the van | Call the printer | Write the brief', 'three rows with whole names are made').catch(async error => { console.log(await names()); throw error; });
  // The same with the New button above the table: the keys go into the new name, a space makes no further row.
  await page.locator('.databaseNewButton').click(); await page.keyboard.type('Order paper'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  await until(async () => await names() === 'Book the van | Call the printer | Order paper | Write the brief', 'the New button makes one row with the typed name').catch(async error => { console.log(await names()); throw error; });
  // A full garden plan with every layout.
  const db = await seed(app, { rows: 24 }), id = db.tasks.id, read = async row => (await app.call('notes-databaseRow', { id, rowId: db.ids[row] })).rows[0].values; await db.open();
  // A rollup that is not set up yet says what is missing, not something about an export.
  await db.patch(db.projects.id, { properties: [...(await meta(db.projects.id)).properties, { id: 'done', name: 'Done', type: 'rollup' }] });
  const check = await app.call('notes-call', 'formulaCheck', { id: db.projects.id, expression: 'prop("Done")', rowId: db.projectIds[0] });
  assert.match(check.error || '', /Choose a relation/); assert.doesNotMatch(check.error || '', /export/i);
  // Many views: the tab row fades where tabs are hidden instead of cutting a name in half.
  await until(async () => await page.locator('.dbTabs').getAttribute('data-more') === 'right', 'the tab row shows that more tabs follow');
  // The calendar opens with the week of today at the top, its day numbers in sight.
  await db.view('Calendar'); await until(() => page.evaluate(() => { const area = document.querySelector('.dbCalendarBody'), week = document.querySelector('.dbWeek:has([data-today])'); return Math.abs(week.getBoundingClientRect().top - area.getBoundingClientRect().top) < 3; }), 'the week of today is at the top');
  // A donut in a quarter-wide widget keeps its labels and its whole legend inside the widget.
  await db.view('Overview'); const widget = page.locator('.dbWidget').filter({ hasText: 'Shares' }); await widget.locator('.dbLegend').waitFor();
  const outside = await widget.evaluate(element => { const box = element.getBoundingClientRect(); return [...element.querySelectorAll('svg text, .dbLegend button')].filter(item => { const rect = item.getBoundingClientRect(); return rect.width && (rect.left < box.left - 1 || rect.right > box.right + 1 || rect.bottom > box.bottom + 1); }).map(item => item.textContent); });
  assert.deepEqual(outside, [], 'nothing of the donut is cut off'); assert.equal(await widget.locator('.dbLegend button').count(), 4);
  // Escape leaves the table, yet undo still works; arrows come back to the first cell.
  await db.view('All'); const cell = (row, property) => page.locator(`.dbGridRow[data-row="${db.ids[row]}"] [data-property="${property}"]`);
  await cell(0, 'cost').click(); await until(() => page.locator('.dbGridInput[data-typing]').count(), 'the number opens'); await page.keyboard.press('Escape'); await page.keyboard.type('99'); await page.keyboard.press('Enter'); await until(async () => (await read(0)).cost === 99, 'a number is written');
  await page.keyboard.press('Escape'); await page.keyboard.press(`${mod}+z`); await until(async () => (await read(0)).cost === 7.5, 'undo works after Escape');
  await page.keyboard.press('ArrowDown'); await until(() => page.locator('[role=gridcell][data-active]').count().then(count => count === 1), 'arrows select a cell again');
  // After a click on an empty spot of the page, undo still reaches the database.
  await cell(1, 'cost').click(); await until(() => page.locator('.dbGridInput[data-typing]').count(), 'the number opens'); await page.keyboard.press('Escape'); await page.keyboard.type('5'); await page.keyboard.press('Enter'); await until(async () => (await read(1)).cost === 5, 'a second number is written');
  await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press(`${mod}+z`); await until(async () => (await read(1)).cost === 15, 'undo works with nothing focused');
  // Rows ticked with their boxes go with Delete and come back with undo.
  const row = page.locator(`.dbGridRow[data-row="${db.ids[2]}"]`); await row.hover(); await row.getByRole('checkbox', { name: 'Select row' }).check(); await page.keyboard.press('Delete');
  await until(async () => !(await rows(id)).some(value => value.id === db.ids[2]), 'Delete removes ticked rows'); await page.keyboard.press(`${mod}+z`); await until(async () => (await rows(id)).some(value => value.id === db.ids[2]), 'and undo brings them back');
  assert.deepEqual(app.errors, []);
  console.log(`Database quality checks passed (${platform}).`);
} finally { await app.close(); }
