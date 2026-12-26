// Code tidying in more languages, own grammars, embeds of any page that allows frames, spelling corrections in the
// own menu and the place search, in the built interface with the real host and the content security policy of the shell.
//   node tests/ui-blocks-more.test.mjs [part …] [--windows] [--light | --theme=static-black | --theme=static-white]
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { openApp } from './ui-harness.mjs';
import { day, seed } from './ui-database-fixture.mjs';

const windows = process.argv.includes('--windows'), theme = process.argv.find(value => value.startsWith('--theme='))?.slice(8) || (process.argv.includes('--light') ? 'light' : 'dark'), chosen = process.argv.slice(2).filter(value => !value.startsWith('--'));
// Pages of this computer stand in for web sites: one that allows frames, one that forbids them, GitHub's gist API.
const lookups = [], site = http.createServer((request, response) => {
  if (request.url === '/deny') response.setHeader('X-Frame-Options', 'DENY');
  // Nominatim stand-in: the app names itself and sends nothing else about the user.
  if (request.url.startsWith('/nominatim/')) {
    lookups.push({ at: Date.now(), url: request.url, agent: request.headers['user-agent'], cookie: request.headers.cookie, referer: request.headers.referer });
    const answer = request.url.startsWith('/nominatim/search') ? [{ name: 'Kalemegdan', display_name: 'Kalemegdan, Belgrade, Serbia', lat: '44.8231', lon: '20.4507' }, { name: 'Kalemegdan Park', display_name: 'Kalemegdan Park, Stari Grad, Belgrade, Serbia', lat: '44.8225', lon: '20.4520' }] : { name: 'Knez Mihailova', display_name: 'Knez Mihailova 1, Belgrade, Serbia', lat: '44.8170', lon: '20.4570' };
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer));
  }
  if (request.url.startsWith('/gists/')) return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ description: 'Shared snippet', html_url: 'https://gist.github.com/ana/0123456789abcdef0123', files: { 'hello.py': { filename: 'hello.py', language: 'Python', content: 'print("hello")\n' } } }));
  response.writeHead(200, { 'Content-Type': 'text/html' }).end('<html><body style="background:#2a6;color:#fff;font:20px sans-serif">Framed page</body></html>');
});
await new Promise(resolve => site.listen(0, '127.0.0.1', resolve)); const base = `http://127.0.0.1:${site.address().port}`;
const app = await openApp({ platform: windows ? 'windows' : 'mac', theme, csp: true, frameHosts: [base], env: { LOCALFLOW_LINK_PREVIEW_TEST: '1', LOCALFLOW_GIST_API: base, LOCALFLOW_NOMINATIM: `${base}/nominatim` } }), { page } = app;
const mod = windows ? 'Control' : 'Meta', wait = ms => page.waitForTimeout(ms);
const shot = async name => { if (process.env.LOCALFLOW_SHOTS) await page.screenshot({ path: path.join(process.env.LOCALFLOW_SHOTS, `${theme}-${windows ? 'windows' : 'mac'}-${name}.png`) }); };
let count = 0;
const open = async content => {
  const label = `Page ${++count}`, note = await app.call('notes-create', { label, content: '', document: { type: 'doc', content } }); await page.locator('.notesPageTreeRow', { hasText: label }).first().click();
  await page.waitForFunction(id => document.querySelector(`.richNoteEditor[data-note-id="${id}"] .noteProse`)?.editor, note.id); await wait(150); return note;
};
const inEditor = (work, value) => page.evaluate(([source, value]) => { const editor = document.querySelector('.noteDocumentScroll .noteProse').editor; return (0, eval)(`(${source})`)(editor, value); }, [work.toString(), value]);
const code = (language, text) => ({ type: 'codeBlock', attrs: { language }, content: [{ type: 'text', text }] });

const parts = {
  async code() {
    const cases = [
      ['sql', 'select a,b from t where a=1', 'SELECT\n  a,\n  b\nFROM\n  t\nWHERE\n  a = 1'],
      ['xml', '<a><b x="1">t</b><c/></a>', '<a>\n  <b x="1">t</b>\n  <c/>\n</a>'],
      ['php', '<?php function f($a){return $a+1;}', '<?php function f($a)\n{\n    return $a + 1;\n}'],
      ['python', 'def f( a,b ):\n  return a+b', 'def f(a, b):\n    return a + b'],
      ['rust', 'fn main(){let x=1;println!("{}",x);}', 'fn main() {\n    let x = 1;\n    println!("{}", x);\n}'],
      ['go', 'package main\nfunc main(){x:=1\n_=x}', 'package main\n\nfunc main() {\n\tx := 1\n\t_ = x\n}'],
      ['toml', 'a=1\n[b]\nc=[1,2]', 'a = 1\n\n[b]\nc = [1, 2]'],
      ['bash', 'if [ -f a ];then\necho hi;fi', 'if [ -f a ]; then\n  echo hi\nfi'],
      ['zig', 'const x=1;pub fn main() void{_=x;}', 'const x = 1;\npub fn main() void {\n    _ = x;\n}'],
      ['c', 'int main(){int x=1;return x;}', 'int main() {\n  int x = 1;\n  return x;\n}'],
      ['java', 'class A{void f(){int x=1;}}', 'class A {\n    void f() {\n        int x = 1;\n    }\n}'],
      ['c#', 'class A{void F(){var x=1;}}', 'class A\n{\n    void F()\n    {\n        var x = 1;\n    }\n}'],
    ];
    await open(cases.map(([language, text]) => code(language, text)));
    for (const [index, [language, , expected]] of cases.entries()) {
      const block = page.locator('.noteCode').nth(index); await block.scrollIntoViewIfNeeded(); await block.hover(); await block.locator('[aria-label="Code options"]').click(); await page.click('[role=menuitem] >> text=Tidy code');
      await page.waitForFunction(([index, expected]) => document.querySelectorAll('.noteCode pre')[index].textContent === expected, [index, expected], { timeout: 15000 }).catch(async () => { throw new Error(`${language}: ${JSON.stringify(await block.locator('pre').textContent())} ${await block.locator('[role=alert]').textContent().catch(() => '')} ${app.errors.join('\n')}`); });
    }
    // A mistake is named, the code stays.
    await open([code('python', 'def (:')]); await page.hover('.noteCode'); await page.click('[aria-label="Code options"]'); await page.click('[role=menuitem] >> text=Tidy code'); await page.waitForSelector('.noteCode [role=alert]:has-text("Python could not be tidied")'); assert.equal(await page.locator('.noteCode pre').textContent(), 'def (:');
    // Own grammars colour the languages highlight.js does not have.
    await open([code('solidity', 'contract Token { function transfer(address to) public {} }'), code('zig', 'const std = @import("std");'), code('hcl', 'resource "x" "y" {\n  count = 2 # two\n}'), code('racket', '#lang racket\n(define x #t)'), code('abap', 'DATA x TYPE i. " note')]);
    await page.waitForSelector('.noteCode >> nth=0 >> .hljs-keyword:text("contract")'); await page.waitForSelector('.noteCode >> nth=1 >> .hljs-built_in:text("@import")'); await page.waitForSelector('.noteCode >> nth=2 >> .hljs-comment'); await page.waitForSelector('.noteCode >> nth=3 >> .hljs-meta'); await page.waitForSelector('.noteCode >> nth=4 >> .hljs-comment');
    await shot('code-grammars');
  },
  async embed() {
    await open([{ type: 'embed', attrs: { url: base + '/open' } }, { type: 'embed', attrs: { url: base + '/deny' } }, { type: 'embed', attrs: { url: 'https://gist.github.com/ana/0123456789abcdef0123' } }, { type: 'embed', attrs: { url: 'https://projects.invisionapp.com/share/ABC' } }]);
    // A page that allows frames is shown; its content loads under the policy of the shell.
    await page.waitForSelector(`.noteEmbed iframe[src="${base}/open"]`); assert.equal(await page.frameLocator('.noteEmbed iframe').first().locator('body').textContent(), 'Framed page');
    await page.waitForSelector('.noteFileCard:has-text("This site cannot be shown inside a page.") .noteEmbedReason:text("The site forbids showing its pages inside other apps.")');
    await page.locator('.noteEmbed').nth(3).scrollIntoViewIfNeeded(); await page.waitForSelector('.noteEmbedCode figcaption:has-text("hello.py")'); assert.equal(await page.locator('.noteEmbedCode pre').textContent(), 'print("hello")\n');
    await page.waitForSelector('.noteEmbedReason:text("InVision closed its service at the end of 2024; its links no longer open.")');
    await wait(300); await shot('embeds');
    // The refused page becomes a bookmark with one click.
    await page.click('.noteFileCard:has-text("127.0.0.1") >> text=Use a bookmark'); await page.waitForFunction(() => document.querySelector('.noteDocumentScroll .noteProse').editor.getJSON().content.some(node => node.type === 'bookmark'));
    // Any https link that is pasted can be embedded.
    await open([{ type: 'paragraph' }]); await page.click('.noteProse');
    await inEditor(editor => { const transfer = new DataTransfer(); transfer.setData('text/plain', 'https://pages.example.org/report'); editor.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })); });
    await page.waitForSelector('[role=menu][aria-label="Pasted link"] >> text=Embed page'); await page.keyboard.press('Escape');
  },
  async spelling() {
    await open([{ type: 'paragraph', content: [{ type: 'text', text: 'I wrote teh word and a wrd here' }] }]);
    const box = word => page.evaluate(word => { const walker = document.createTreeWalker(document.querySelector('.noteDocumentScroll .noteProse'), NodeFilter.SHOW_TEXT); for (let node; (node = walker.nextNode());) { const at = node.data.indexOf(word); if (at >= 0) { const range = document.createRange(); range.setStart(node, at + 1); range.setEnd(node, at + 2); const rect = range.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; } } return null; }, word);
    const rightClick = async word => { const at = await box(word); await page.mouse.click(at.x, at.y, { button: 'right' }); };
    // The system's suggestions for a misspelled word replace it with one click.
    app.answers['spell-check'] = [{ misspelled: true, suggestions: ['the', 'tea', 'ten'] }];
    await rightClick('teh'); await page.waitForSelector('[role=menu][aria-label="Spelling of teh"] >> text=tea'); await shot('spelling');
    const asked = app.natives.filter(call => call[0] === 'spell-check').at(-1); assert.equal(asked[1].word, 'teh'); assert(asked[1].language, 'The language of the page goes along.');
    await page.click('.noteSpellChoice >> text=the'); await page.waitForFunction(() => document.querySelector('.noteDocumentScroll .noteProse').textContent === 'I wrote the word and a wrd here');
    // A correct word opens the block menu as before.
    app.answers['spell-check'] = [{ misspelled: false, suggestions: [] }];
    await rightClick('word'); await page.waitForSelector('[aria-label="Block actions menu"]'); await page.keyboard.press('Escape'); await page.locator('[aria-label="Block actions menu"]').waitFor({ state: 'detached' });
    // "Add to dictionary" hands the word to the system.
    app.answers['spell-check'] = [{ misspelled: true, suggestions: [] }];
    await rightClick('wrd'); await page.waitForSelector('.noteSpellNone:text("No suggestions")'); await page.click('text=Add “wrd” to dictionary'); await wait(100);
    assert.equal(app.natives.filter(call => call[0] === 'spell-learn').at(-1)[1].word, 'wrd');
    // Without the shell's spell checker (no answer) the block menu opens.
    app.answers['spell-check'] = [null]; await rightClick('here'); await page.waitForSelector('[aria-label="Block actions menu"]'); await page.keyboard.press('Escape');
  },
  async place() {
    const db = await seed(app, { rows: 2 }); await db.open(); await db.view('All');
    const cell = page.locator(`.dbGridRow[data-row="${db.ids[0]}"] [data-property="place"]`), read = async () => (await app.call('notes-databaseRow', { id: db.tasks.id, rowId: db.ids[0] })).rows[0].values.place;
    const editor = page.locator('.dbPlaceEditor');
    // Off at first: nothing leaves the computer, the editor says where to allow it.
    await cell.scrollIntoViewIfNeeded(); await cell.click(); await page.getByLabel('Address', { exact: true }).fill('Kalemegdan'); await page.getByLabel('Look up the address').click();
    await editor.locator('[role=alert]:has-text("Look up addresses")').waitFor(); assert.equal(lookups.length, 0, 'No request while the setting is off.');
    await editor.getByRole('button', { name: 'Open settings' }).click(); const toggle = page.getByRole('switch', { name: 'Look up addresses' }); await toggle.scrollIntoViewIfNeeded(); await toggle.click();
    await page.waitForFunction(async () => (await window.localflow.notesCall('workspaceRead')).settings.placeSearch === true); await shot('place-setting');
    await db.open(); await db.view('All'); await cell.scrollIntoViewIfNeeded(); await cell.click();
    // A search only when asked: Enter in the address field.
    await page.getByLabel('Place name').fill(''); await page.getByLabel('Address', { exact: true }).fill('Kalemegdan'); await page.waitForTimeout(400); assert.equal(lookups.length, 0, 'Typing alone sends nothing.');
    await page.getByLabel('Address', { exact: true }).press('Enter'); await editor.getByRole('option').first().waitFor(); await editor.locator('.dbPlaceCredit:has-text("OpenStreetMap")').waitFor(); await shot('place-results');
    await editor.getByRole('option', { name: /Kalemegdan Park/ }).click(); assert.equal(await page.getByLabel('Latitude').inputValue(), '44.8225'); assert.equal(await page.getByLabel('Place name').inputValue(), 'Kalemegdan Park');
    await page.getByLabel('Address', { exact: true }).fill('Knez Mihailova'); await page.getByLabel('Look up the address').click(); await editor.getByRole('option').first().waitFor();
    assert(lookups.every(entry => entry.agent === 'LocalFlow' && !entry.cookie && !entry.referer), `Only "LocalFlow" names the app: ${JSON.stringify(lookups)}`);
    assert(lookups.at(-1).at - lookups.at(-2).at >= 1000, 'At most one request a second.');
    await editor.getByRole('button', { name: 'Done' }).click();
    // Current location: the shell answers on macOS; the address comes from the same opt-in service.
    await cell.click(); app.answers['location-current'] = [{ lat: 44.817, lon: 20.457 }]; await editor.getByRole('button', { name: 'Current location' }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Address"]').value === 'Knez Mihailova 1, Belgrade, Serbia'); assert.equal(await page.getByLabel('Longitude').inputValue(), '20.457');
    await editor.getByRole('button', { name: 'Done' }).click(); await page.waitForFunction(() => !document.querySelector('.dbPlaceEditor'));
    let saved; for (let i = 0; i < 50 && !(saved = await read())?.lat; i++) await wait(60); assert.deepEqual(saved, { name: 'Kalemegdan Park', address: 'Knez Mihailova 1, Belgrade, Serbia', lat: 44.817, lon: 20.457 });
    // Without the shell's answer the web view asks: allowed, then refused with a clear message.
    await page.context().grantPermissions(['geolocation']); await page.context().setGeolocation({ latitude: 45.25, longitude: 19.85 });
    await cell.click(); await editor.getByRole('button', { name: 'Current location' }).click(); await page.waitForFunction(() => document.querySelector('[aria-label="Latitude"]').value === '45.25');
    await editor.getByRole('button', { name: 'Done' }).click(); await page.context().clearPermissions();
    // The answer of a system that refuses (the browser of the tests cannot be made to refuse by itself).
    await page.evaluate(() => { navigator.geolocation.getCurrentPosition = (_ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: 'User denied Geolocation' }); });
    await cell.click(); await editor.getByRole('button', { name: 'Current location' }).click(); await editor.locator('[role=alert]:has-text("may not use your location")').waitFor(); await shot('place-refused');
    await page.keyboard.press('Escape');
  },
  async calendar() {
    // Made-up events in the month of today: two single ones and one that will repeat.
    const events = await app.call('notes-create', { kind: 'database', label: 'Events' }), revision = async () => (await app.call('notes-databasePage', { id: events.id, metadataOnly: true })).database.revision;
    await app.call('notes-databasePatch', { id: events.id, revision: await revision(), properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'when', name: 'When', type: 'date' }] });
    const first = day(0).slice(0, 8) + '10', second = day(0).slice(0, 8) + '12', third = day(0).slice(0, 8) + '05';
    const add = async (label, start) => (await app.call('notes-databasePageAction', { id: events.id, action: 'add', templateId: 'none', label, values: { when: { start } } })).rowId;
    const lunch = await add('Team lunch', `${third}T12:00`), review = await add('Review', first), plan = await add('Plan', second);
    const row = async id => (await app.call('notes-databaseRow', { id: events.id, rowId: id })).rows[0], meta = async () => (await app.call('notes-databasePage', { id: events.id, metadataOnly: true })).database;
    const until = async (check, text) => { for (let i = 0; i < 100; i++) { if (await check().catch(() => false)) return; await wait(60); } assert.fail(text); };
    await app.call('notes-call', 'workspaceSave', { calendar: { sources: [{ id: events.id, property: 'when', color: 'blue' }], reminders: false, google: false, view: 'month' } });
    await page.locator('.notesTreePane').getByRole('button', { name: 'Calendar', exact: true }).click(); const chip = name => page.locator('.wsEvent').filter({ hasText: name });
    await chip('Team lunch').first().waitFor();
    // The popover of a database entry: details are written into properties with the usual names.
    await chip('Team lunch').first().click(); const popover = page.locator('.wsEventEdit');
    await popover.getByLabel('Location').fill('Corner cafe'); await popover.getByLabel('Guests').fill('Ana, Ben'); await popover.getByLabel('Description').fill('Bring the plan'); await popover.getByLabel('Location').focus();
    await until(async () => { const database = await meta(), value = name => (async () => { const property = database.properties.find(item => item.name === name); return property && (await row(lunch)).values[property.id]; })(); return await value('Location') === 'Corner cafe' && await value('Guests') === 'Ana, Ben' && await value('Description') === 'Bring the plan'; }, 'Location, guests and description are stored as text properties.');
    await popover.getByLabel('Reminder').selectOption({ label: '10 minutes before' }); await until(async () => (await row(lunch)).values.when.reminder?.minutesBefore === 10, 'The reminder is stored in the date.');
    await popover.getByRole('radio', { name: 'red' }).click(); await until(async () => (await chip('Team lunch').first().getAttribute('data-color')) === 'red', 'The colour of the entry changes.');
    await popover.getByLabel('Repeat').selectOption({ label: 'Every week' }); await until(async () => (await row(lunch)).values.when.repeat?.unit === 'week', 'The repeat is stored in the date.');
    await until(async () => await chip('Team lunch').count() >= 3, 'A weekly entry shows on every week.'); await shot('calendar-popover');
    await page.keyboard.press('Escape');
    // Several at once: Shift-click chooses, the bar moves them a day and deletes them, each with undo.
    await chip('Review').click({ modifiers: ['Shift'] }); await chip('Plan').click({ modifiers: ['Shift'] }); await page.getByRole('toolbar', { name: 'Chosen entries' }).getByText('2 chosen').waitFor(); await shot('calendar-chosen');
    await page.getByRole('button', { name: 'A day later' }).click(); await until(async () => (await row(review)).values.when.start === day(0).slice(0, 8) + '11' && (await row(plan)).values.when.start === day(0).slice(0, 8) + '13', 'Both move a day.');
    await page.getByRole('status').filter({ hasText: '2 entries moved' }).getByRole('button', { name: 'Undo' }).click(); await until(async () => (await row(review)).values.when.start === first && (await row(plan)).values.when.start === second, 'Undo puts both back.');
    // The two stay chosen after the undo; Delete removes them.
    await page.getByRole('toolbar', { name: 'Chosen entries' }).getByText('2 chosen').waitFor(); await page.locator('.wsCalendar').focus(); await page.keyboard.press('Delete');
    await until(async () => !(await row(review).catch(() => null)) || (await app.call('notes-call', 'databaseArchived', { id: events.id })).length === 2, 'Delete removes both rows.'); await until(async () => await chip('Review').count() === 0, 'They leave the calendar.');
    await page.getByRole('status').filter({ hasText: '2 entries deleted' }).getByRole('button', { name: 'Undo' }).click(); await chip('Review').waitFor(); await chip('Plan').waitFor();
    // One day of a repeating entry is left out; the series stays.
    const repeats = await chip('Team lunch').count(); await chip('Team lunch').nth(1).click(); await page.locator('.wsEventEdit').getByRole('button', { name: 'Delete this day' }).click();
    await until(async () => (await row(lunch)).values.when.repeat?.skip?.length === 1, 'The day is skipped.'); await until(async () => await chip('Team lunch').count() === repeats - 1, 'One entry less.');
  },
};

try {
  await app.section('notes'); await page.waitForSelector('.notesPageTree'); await wait(200);
  for (const [name, run] of Object.entries(parts)) if (!chosen.length || chosen.includes(name)) { await run(); console.log(`ok ${name}`); }
  assert.deepEqual(app.errors.filter(error => !/Failed to load resource|net::ERR/.test(error)), [], 'No errors in the page.');
  console.log(`UI_BLOCKS_MORE_OK ${windows ? 'windows' : 'mac'} ${theme}`);
} finally { await app.close(); site.close(); }
