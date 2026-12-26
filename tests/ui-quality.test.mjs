// Repairs found by using the pages and the workspace like someone who moves over from another notes app. Each check here
// failed before its repair. Needs a built interface (npm run build:release).   node tests/ui-quality.test.mjs [--windows]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openApp, removeFolder } from './ui-harness.mjs';

const platform = process.argv.includes('--windows') ? 'win' : 'mac', mod = platform === 'mac' ? 'Meta' : 'Control';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'localflow-quality-'));
const p = text => ({ type: 'paragraph', content: [{ type: 'text', text }] }), wait = (page, ms) => page.waitForTimeout(ms);
const start = async (options = {}) => { const app = await openApp({ profile, platform, ...options }); app.page.setDefaultTimeout(20000); /* the computer may be busy */ await app.section('notes'); await app.page.locator('.notesTreePane').waitFor(); await app.page.locator('.wsMain').waitFor(); await app.page.waitForTimeout(600); return app; };
const open = (page, id) => page.evaluate(id => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })), id);
const title = page => page.getByRole('textbox', { name: 'Note title' });
try {
  let app = await openApp({ profile, platform }), { page } = app; page.setDefaultTimeout(20000);
  // A page with a table but no plain text is not empty: it must not offer to become a database, which deletes the page.
  const table = await app.call('notes-create', { label: 'Only a table', content: '', document: { type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('cell')] }] }] }] } });
  // Asked for while Notes is still starting, the page opens once the start is done.
  await app.section('notes'); await open(page, table.id); await page.locator('.noteProse td').first().waitFor(); await wait(page, 300);
  assert.equal(await page.locator('.wsStarter').count(), 0, 'A page with blocks shows no database starter.');
  const empty = await app.call('notes-create', { label: 'Empty', content: '' }); await open(page, empty.id); await page.locator('.wsStarter').waitFor();

  // The slash menu does not stay where the text was before the window changed its size.
  await page.locator('.noteProse').click(); await page.keyboard.type('/'); await page.locator('.noteTriggerMenu').waitFor();
  await page.setViewportSize({ width: 900, height: 800 }); await page.locator('.noteTriggerMenu').waitFor({ state: 'detached' }); await page.keyboard.press(`${mod}+a`); await page.keyboard.press('Backspace');

  // A window that becomes narrow folds the sidebar away instead of laying it over the page; a click beside it closes it again.
  await page.setViewportSize({ width: 420, height: 800 }); await page.locator('#workspace-sidebar').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Show sidebar', exact: true }).first().click(); await page.locator('#workspace-sidebar').waitFor();
  await page.mouse.click(400, 500); await page.locator('#workspace-sidebar').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1280, height: 820 }); await page.locator('#workspace-sidebar').waitFor();
  // Windows draws its own title strip: the header buttons under it answer clicks, and the caption buttons cover nothing.
  if (platform === 'win') {
    await page.locator('.workspace').first().evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    const covered = await page.evaluate(() => [...document.querySelectorAll('.workspaceHeader button')].filter(button => { const box = button.getBoundingClientRect(); return box.width && document.elementFromPoint(box.x + box.width / 2, box.y + 6)?.closest('button') !== button; }).map(button => button.getAttribute('aria-label') || button.textContent));
    assert.deepEqual(covered, [], 'Header buttons under the title strip can be clicked.');
    await page.keyboard.press(`${mod}+\\`); await page.getByRole('button', { name: 'Show sidebar', exact: true }).click(); await page.locator('#workspace-sidebar').waitFor();
  }

  // A right-to-left title in the sidebar stays beside its icon.
  await app.call('notes-create', { label: 'עמוד בעברית', content: 'שלום' }); await page.reload(); await app.section('notes');
  const label = page.locator('.notesPageTreeRow span[dir=auto]', { hasText: 'עמוד בעברית' }); await label.waitFor();
  assert.equal(await label.evaluate(element => getComputedStyle(element).textAlign), 'left');
  // A Hebrew paragraph runs from the right edge of the page; Ask AI stays on one line in a narrow window.
  const mixed = await app.call('notes-create', { label: 'Mixed', content: '', document: { type: 'doc', content: [p('English line'), p('שלום עולם, זה טקסט')] } }); await open(page, mixed.id);
  const hebrew = page.locator('.noteProse p', { hasText: 'שלום' }); await hebrew.waitFor();
  const line = await hebrew.evaluate(element => { const range = document.createRange(); range.selectNodeContents(element); return [range.getBoundingClientRect().right, element.getBoundingClientRect().right, element.getBoundingClientRect().width]; });
  assert(line[1] - line[0] < 4 && line[2] > 300, `The Hebrew line ends at the right edge: ${line}`);
  await page.setViewportSize({ width: 420, height: 800 }); const ask = page.locator('.askToggle'); assert((await ask.boundingBox()).height < 34, 'Ask AI is one line.'); await page.setViewportSize({ width: 1280, height: 820 });

  // Killed in the middle of typing: what was typed is back after the restart, and saved.
  const note = await app.call('notes-create', { label: 'Typing', content: 'First line' }); await open(page, note.id); await title(page).waitFor();
  // The save never gets through, however long the closing takes: only the journal has the words.
  await page.evaluate(() => { const inner = window.__TAURI_INTERNALS__, real = inner.invoke; inner.invoke = (command, value, options) => value?.method === 'notes-save' ? new Promise(() => {}) : real(command, value, options); });
  await page.locator('.noteProse').getByText('First line').click(); await page.keyboard.press('End'); await page.keyboard.type(' typed just before the crash');
  for (let turn = 0; turn < 60 && !(fs.existsSync(path.join(profile, 'note-drafts', `${note.id}.json`)) && fs.readFileSync(path.join(profile, 'note-drafts', `${note.id}.json`), 'utf8').includes('before the crash')); turn++) await wait(page, 100);
  assert.doesNotMatch((await app.call('notes-read', note.id)).content, /before the crash/, 'The save has not happened.');
  await app.close(); // the window is gone without a chance to save, like a forced quit
  app = await start(); ({ page } = app);
  await open(page, note.id); await page.locator('.noteProse').getByText('typed just before the crash').waitFor();
  await page.getByRole('status').filter({ hasText: 'not saved before LocalFlow stopped' }).waitFor();
  await page.waitForFunction(async id => (await window.localflow.notesRead(id)).content.includes('before the crash'), note.id, { timeout: 5000 });
  for (let turn = 0; turn < 40 && fs.existsSync(path.join(profile, 'note-drafts', `${note.id}.json`)); turn++) await wait(page, 100);
  assert.equal(fs.existsSync(path.join(profile, 'note-drafts', `${note.id}.json`)), false, 'The saved draft is dropped.');
  // A later opening does not bring it back again.
  await page.getByRole('status').filter({ hasText: 'not saved before' }).waitFor({ state: 'detached', timeout: 12000 }); await open(page, empty.id); await open(page, note.id); await wait(page, 400); assert.equal(await page.getByRole('status').filter({ hasText: 'not saved before' }).count(), 0);

  const errors = app.errors.filter(text => !/meeting recorder state|Failed to load resource|ERR_/.test(text)); assert.deepEqual(errors, []);
  await app.close();
  console.log(`UI_QUALITY_OK (${platform}): starter, slash menu on resize, narrow sidebar, Windows title strip, right-to-left titles and paragraphs, typing kept after a kill`);
} finally { await removeFolder(profile); }
