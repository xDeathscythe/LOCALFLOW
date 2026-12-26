// Windows draws its own window buttons over the page: every button in the top strip must still get its clicks.
import assert from 'node:assert/strict';
import { openApp } from './ui-harness.mjs';

const app = await openApp({ platform: 'win', theme: 'light', viewport: { width: 1100, height: 760 } }), { page } = app;
const blocked = () => page.evaluate(() => [...document.querySelectorAll('button, a[href], input')].flatMap(element => {
  const box = element.getBoundingClientRect(); if (!box.width || box.top > 44 || box.bottom < 0 || getComputedStyle(element).visibility === 'hidden' || element.closest('[hidden],[inert]')) return [];
  return [[box.left + box.width / 2, box.top + 3], [box.left + box.width / 2, box.top + box.height / 2], [box.left + 3, box.top + box.height / 2]].some(([x, y]) => { const hit = document.elementFromPoint(x, Math.max(1, y)); return !hit || !(element.contains(hit) || hit.contains(element) && hit.closest('button') === element); }) ? [element.getAttribute('aria-label') || element.textContent] : [];
}));
try {
  const parent = await app.call('notes-create', { kind: 'folder', label: 'Plans' }), child = await app.call('notes-create', { label: 'Garden', parentId: parent.id });
  await app.section('notes'); await page.evaluate(id => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })), child.id); await page.waitForFunction(() => document.querySelector('[aria-label="Note title"]')?.value === 'Garden');
  assert.deepEqual(await blocked(), [], 'with the sidebar');
  await page.keyboard.press('Control+\\'); await page.locator('.windowNavigation [aria-label="Show sidebar"]').waitFor(); await page.waitForTimeout(400) /* the page slides over */; assert.deepEqual(await blocked(), [], 'without the sidebar'); await page.locator('.windowNavigation [aria-label="Show sidebar"]').click(); await page.locator('.notesTreePane').waitFor();
  await page.locator('.askToggle').click(); await page.getByRole('complementary', { name: 'Ask AI' }).waitFor(); assert.deepEqual(await blocked(), [], 'with Ask AI');
  for (const section of ['settings', 'history', 'transcribe', 'niwa']) { await app.section(section); await page.waitForTimeout(200); assert.deepEqual(await blocked(), [], section); }
  await page.getByRole('button', { name: 'Minimize window' }).click(); assert(app.natives.some(([name]) => name === 'window-minimize'));
  if (process.argv[2]) { await app.section('notes'); await page.screenshot({ path: process.argv[2] }); }
  console.log('UI_WINDOW_BUTTONS_OK');
} finally { await app.close(); }
