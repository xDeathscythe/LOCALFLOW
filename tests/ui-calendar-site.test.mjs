// Calendar (days view, second time zone, colors, free times), library tabs, inbox replies, notice kinds and the website
// options of the export dialog, in a hidden browser with the real host. Needs a built interface (npm run build:release).
// --light uses the light theme, --windows the Windows form. LOCALFLOW_SHOTS=<folder> keeps screenshots at 1280 and 420 px.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openApp } from './ui-harness.mjs';
import { notionExport, writeNotionZip } from './fixtures/notion-export.mjs';

const platform = process.argv.includes('--windows') ? 'win' : 'mac', theme = process.argv.includes('--light') ? 'light' : 'dark', shots = process.env.LOCALFLOW_SHOTS;
const app = await openApp({ platform, theme }), { page } = app, sample = notionExport('html'), id = sample.ids, zip = join(app.profile, 'Export.zip');
const notes = (method, value) => app.call('notes-call', method, value), button = (name, scope = page) => scope.getByRole('button', { name, exact: true }), dialog = () => page.getByRole('dialog').last(), pane = () => page.locator('.notesTreePane');
const open = (target, detail = {}) => page.evaluate(detail => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail })), { id: target, ...detail });
let width = 1280; const shot = async name => { if (shots) await page.screenshot({ path: join(shots, `${platform}-${theme}-${width}-${name}.png`) }); };
const nav = async name => { if (!(await pane().isVisible())) await page.keyboard.press(`${platform === 'mac' ? 'Meta' : 'Control'}+\\`); await button(name, pane()).click(); if (width < 700 && await pane().isVisible()) await page.keyboard.press(`${platform === 'mac' ? 'Meta' : 'Control'}+\\`); };
try {
  await app.section('notes'); await pane().waitFor();
  await writeNotionZip(zip, sample.files); app.answers['open-dialog'].push([zip]); const [file] = await notes('importPick', {}); await notes('importStart', { paths: [file.path] }); while ((await notes('importState', {})).status !== 'done') await new Promise(resolve => setTimeout(resolve, 60)); await page.waitForTimeout(300); if (await dialog().count()) await button('Close dialog', dialog()).click();
  const sources = await notes('calendarSources'), projects = sources.find(source => source.id === id('projects')), due = projects.properties.find(property => property.name === 'Due');
  const today = new Date(), at = (days, hour) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, hour).getTime();
  await notes('reminderSave', { pageId: id('home'), at: at(1, 10), text: 'Call the printer' }); await notes('reminderSave', { pageId: id('home'), at: at(2, 14), text: 'Order seeds' });
  await notes('workspaceSave', { calendar: { sources: [{ id: projects.id, property: due.id, color: 'green' }], reminders: true, google: false, view: 'days', days: 4, zone2: 'Asia/Tokyo', colors: { reminders: 'purple' } } });
  await notes('commentsSave', { pageId: id('home'), thread: { id: 'ui-thread', kind: 'page', resolved: false, comments: [{ id: 'ui-c1', text: 'Can we move the fair to May?', by: 'Mira Sample' }] } });

  const screens = async () => {
    // Calendar: 4 days, second zone, colors, free times.
    await nav('Calendar'); await page.locator('.wsCalendar').waitFor(); await button('4 days', page.locator('.wsSegments')).waitFor(); assert.equal(await page.locator('.wsWeekHead > button').count(), 4); assert(await page.locator('.wsWeek[data-zones="2"] .wsHours em').count() > 20, 'second hour column');
    const reminder = page.locator('.wsEvent').filter({ hasText: 'Call the printer' });
    await reminder.waitFor(); assert.equal(await reminder.getAttribute('data-color'), 'purple', 'reminders take their color'); await shot('calendar-days');
    await page.locator('.wsCalendar').focus(); await page.keyboard.press('2'); await button('2 days', page.locator('.wsSegments')).waitFor(); assert.equal(await page.locator('.wsWeekHead > button').count(), 2); await page.keyboard.press('4'); await button('4 days', page.locator('.wsSegments')).waitFor();
    await button('Free times').click(); const free = page.getByRole('textbox', { name: 'Free times text' }); await free.waitFor(); assert.match(await free.inputValue(), /\d/); await shot('calendar-free'); await page.keyboard.press('Escape');
    await button('Calendars').click(); await button('Color of Projects').click(); await page.getByRole('menuitemradio', { name: 'orange' }).click(); await page.waitForTimeout(250); assert.equal((await notes('workspaceRead')).calendar.sources[0].color, 'orange'); await shot('calendar-panel'); await page.keyboard.press('Escape');
    // Library tabs.
    await nav('All pages'); await page.getByRole('tab', { name: 'Meetings' }).click(); await page.getByText('No meeting notes yet').waitFor(); await page.getByRole('tab', { name: 'Agents' }).click(); await page.locator('.wsLibrary h2, .wsLibrary h1').filter({ hasText: 'Agents' }).first().waitFor(); await shot('library-agents');
    await page.getByRole('tab', { name: 'Skills' }).click(); await page.getByText(/No saved skills yet|Skill/).first().waitFor(); await page.getByRole('tab', { name: 'Archived', exact: true }).click(); await page.getByRole('tab', { name: 'All', exact: true }).click(); await page.locator('.wsTable tbody tr').first().waitFor(); await shot('library-all');
    // Inbox: answer a comment there.
    await nav('Inbox'); await page.getByRole('tab', { name: 'Comments', exact: true }).click(); const reply = page.getByRole('textbox', { name: 'Reply to Mira Sample' }); await reply.waitFor(); await shot('inbox-comments');
    if (width === 1280) { await reply.fill('Yes, May works.'); await reply.press('Enter'); await page.locator('.wsThreadComment').filter({ hasText: 'Yes, May works.' }).waitFor(); const thread = (await notes('commentsList', { pageId: id('home') })).threads.find(item => item.id === 'ui-thread'); assert.deepEqual(thread.comments.map(comment => comment.text), ['Can we move the fair to May?', 'Yes, May works.']); }
    // Notice kinds in Settings.
    await open('view:settings'); const kind = page.getByRole('checkbox', { name: 'Backups' }); await kind.scrollIntoViewIfNeeded(); if (width === 1280) { await kind.uncheck(); await page.waitForTimeout(250); assert.deepEqual((await notes('workspaceRead')).settings.quietKinds, ['backup']); } await page.locator('.wsNoticeKinds').scrollIntoViewIfNeeded(); await shot('settings-notices');
    // Website options in the export dialog.
    await open(id('home')); await button('Page actions').click(); await page.getByRole('menuitem', { name: 'Export…' }).click(); await page.getByRole('radio', { name: /Website/ }).click(); await button('Add a link', dialog()).click(); await page.getByRole('textbox', { name: 'Name of link 1' }).fill('Contact'); await page.getByRole('textbox', { name: 'Address of link 1' }).fill('mailto:club@example.com');
    await page.getByText('Own addresses for pages').click(); await shot('export-site');
    if (width === 1280) {
      await page.getByRole('textbox', { name: 'Address of the website' }).fill('https://example.com/garden/'); const folder = join(app.profile, 'site'); app.answers['open-dialog'].push([folder]); await button('Export', dialog()).click(); await dialog().getByText('Finished.').waitFor({ timeout: 20000 });
      for (const name of ['index.html', '404.html', 'sitemap.xml']) assert(existsSync(join(folder, name)), name); const index = readFileSync(join(folder, 'index.html'), 'utf8'); assert(index.includes('href="mailto:club@example.com"') && index.includes('og:url'));
      await button('Done', dialog()).click();
    } else await button('Cancel', dialog()).click();
  };
  await screens();
  width = 420; await page.setViewportSize({ width: 420, height: 820 }); await page.waitForTimeout(300); await screens();
  assert.deepEqual(app.errors.filter(error => !/favicon|ResizeObserver/.test(error)), []);
  console.log(`UI_CALENDAR_SITE_OK (${platform}, ${theme}): days view, second zone, colors, free times, library tabs, inbox reply, notice kinds, website options, 1280 and 420 px`);
} catch (error) { await page.screenshot({ path: join(shots || app.profile, `failed-${platform}-${theme}-${width}.png`) }).catch(() => {}); throw error; } finally { await app.close(); }
