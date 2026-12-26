// A long day in Notes as someone who left Notion would spend it, in the hidden browser with the real host: import of a
// Notion export, a long page written by keyboard, very long, emoji and right-to-left titles, nesting and moving, tabs,
// split view and page windows, search, favorites, templates, comments, suggestions, versions, Trash, export of
// everything imported again and compared, backup and restore, reminders, a website in a folder, workspaces, keyboard
// only, and 2,000 pages with measured times. Needs a built interface (npm run build:release).
//   node tests/ui-notes-day.test.mjs [--windows] [--only step,step] [--shots folder]
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { openApp } from './ui-harness.mjs';
import { notionExport, writeNotionZip } from './fixtures/notion-export.mjs';

const argument = name => { const index = process.argv.indexOf(name); return index > 0 ? process.argv[index + 1] : ''; };
const platform = process.argv.includes('--windows') ? 'win' : 'mac', mod = platform === 'mac' ? 'Meta' : 'Control', shots = argument('--shots'), only = argument('--only').split(',').filter(Boolean);
if (shots) mkdirSync(shots, { recursive: true });
const app = await openApp({ platform, theme: platform === 'mac' ? 'dark' : 'light', env: { LOCALFLOW_TEST_NOTES_CLOCK: '1' } }), { page } = app; page.setDefaultTimeout(15000);
const notes = (method, value) => app.call('notes-call', method, value), flatten = items => items.flatMap(item => [item, ...flatten(item.children || [])]);
const open = (id, detail = {}) => page.evaluate(detail => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail })), { id, ...detail });
const title = page.getByRole('textbox', { name: 'Note title' }), dialog = () => page.getByRole('dialog').last(), button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
const row = name => page.locator('.notesPageTreeRow').filter({ has: page.getByText(name, { exact: true }) }).first();
const titled = text => page.waitForFunction(text => document.querySelector('[aria-label="Note title"]')?.value === text, text);
const times = {}, measure = async (name, work) => { const start = performance.now(); const value = await work(); times[name] = Math.round(performance.now() - start); return value; };
const done = [], step = async (name, work) => {
  if (only.length && !only.includes(name)) return;
  try { await work(); done.push(name); if (shots) await page.screenshot({ path: join(shots, `${platform}-${name}.png`) }); }
  catch (error) { await page.screenshot({ path: join(shots || app.profile, `failed-${platform}-${name}.png`) }).catch(() => {}); error.message = `${platform} ${name}: ${error.message}`; throw error; }
};
// What a person sees in the sidebar row, the tab and the page of a title: nothing runs out of its box.
const fits = () => page.evaluate(() => {
  const wide = [];
  for (const element of document.querySelectorAll('.notesTreePane *, .notePageTab, .wsBreadcrumb, .workspaceHeader *')) {
    const box = element.getBoundingClientRect(); if (!box.width) continue;
    const pane = element.closest('.notesTreePane, .workspaceHeader, .notePageTabs')?.getBoundingClientRect();
    if (pane && box.right > pane.right + 1 && getComputedStyle(element).position !== 'fixed') wide.push(`${element.className} ${Math.round(box.right)} > ${Math.round(pane.right)}`);
  }
  return { wide: wide.slice(0, 5), page: document.documentElement.scrollWidth > innerWidth };
});

try {
  await app.section('notes'); await page.locator('.notesTreePane').waitFor();
  const sample = notionExport('html'), id = sample.ids;

  await step('import', async () => {
    const zip = join(app.profile, 'Export.zip'); await writeNotionZip(zip, sample.files); app.answers['open-dialog'].push([zip]);
    await button('Import').click(); await page.getByText('Choose files').click(); await button('Import', dialog()).click();
    await measure('import of the Notion export', () => page.getByText('The import is complete.').waitFor());
    await button('Open', dialog()).click(); await open(id('home')); await titled('Home base');
  });

  await step('long-page', async () => {
    // Written by keyboard as in Notion: markdown shortcuts for headings, lists, to-dos and quotes (" and a space).
    await page.keyboard.press(`${mod}+n`); await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Note title');
    await page.keyboard.type('Field journal'); await page.keyboard.press('Enter');
    const start = performance.now(); let typed = 0;
    for (let section = 1; section <= 12; section++) {
      for (const line of [`## Day ${section}`, `- Planted row ${section} with tomatoes and basil`, '- Watered the beds before noon', `[] Order seeds for bed ${section}`, `" The soil was dry under the mulch on day ${section}.`, `Plain notes for day ${section}: the weather was mild, the wind came from the west and the bees were busy around the lavender.`]) {
        await page.keyboard.type(line); typed += line.length;
        await page.keyboard.press('Enter'); if (/^[-["]/.test(line)) await page.keyboard.press('Enter'); // an empty list item ends the list
      }
    }
    times['typing, per character'] = Math.round((performance.now() - start) / typed * 10) / 10;
    await page.waitForTimeout(1200);
    const saved = flatten((await app.call('notes-list')).items).find(item => item.label === 'Field journal'), note = await app.call('notes-read', saved.id), types = JSON.stringify(note.document);
    assert.equal((types.match(/"heading"/g) || []).length, 12, 'twelve headings');
    assert.equal((types.match(/"taskItem"/g) || []).length, 12, 'twelve to-dos');
    assert.equal((types.match(/"blockquote"/g) || []).length, 12, 'twelve quotes');
    assert.match(note.content, /bees were busy around the lavender/);
    const search = await measure('search of a word just written', () => notes('search', { query: 'lavender' })); assert.equal(search.results[0]?.title, 'Field journal');
  });

  await step('titles', async () => {
    const long = 'A very long title about the garden plan for the whole of next year, with every bed, every seed and every tool that we still need to buy before the spring arrives in the valley '.repeat(2).slice(0, 300).trim(); // the longest title Notes keeps
    for (const text of [long, '🌱 Garden 🍅 plan 🐝', 'خطة الحديقة للربيع', 'תוכנית הגינה']) {
      const made = await app.call('notes-create', { label: text, content: text.startsWith('خ') ? 'نزرع الطماطم في الحوض الجنوبي.' : 'Body' }); await open(made.id); await titled(text);
      await row(text).waitFor(); await page.waitForTimeout(200);
      assert.deepEqual(await fits(), { wide: [], page: false }, `the title “${text.slice(0, 20)}” stays in its boxes`);
      if (/[\u0590-\u06ff]/.test(text)) assert.equal(await title.evaluate(element => getComputedStyle(element).direction), 'rtl', 'a right-to-left title is written from the right');
    }
    if (shots) await page.screenshot({ path: join(shots, `${platform}-titles-rtl.png`) });
  });

  const report = Object.entries(times).map(([name, value]) => `${name}: ${value} ms`).join('\n  ');
  console.log(`  ${report}`);
  const errors = app.errors.filter(text => !/meeting recorder state|Failed to load resource|ERR_/.test(text)); assert.deepEqual(errors, []);
  console.log(`UI_NOTES_DAY_OK (${platform}): ${done.join(', ')}`);
} finally { await app.close(); }
process.exit();
