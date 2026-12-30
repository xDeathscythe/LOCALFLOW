// Windows draws its own window buttons over the page: every button in the top strip must still get its clicks.
import assert from 'node:assert/strict';
import { openApp } from './ui-harness.mjs';

const app = await openApp({ platform: 'win', theme: 'light', viewport: { width: 1100, height: 760 } }), { page } = app;
const blocked = async () => {
  await page.locator('.workspace').first().evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
  return page.evaluate(() => [...document.querySelectorAll('button, a[href], input')].flatMap(element => {
  const box = element.getBoundingClientRect(); if (!box.width || box.top > 44 || box.bottom < 0 || getComputedStyle(element).visibility === 'hidden' || element.closest('[hidden],[inert]')) return [];
  return [[box.left + box.width / 2, box.top + 3], [box.left + box.width / 2, box.top + box.height / 2], [box.left + 3, box.top + box.height / 2]].some(([x, y]) => { const hit = document.elementFromPoint(x, Math.max(1, y)); return !hit || !(element.contains(hit) || hit.contains(element) && hit.closest('button') === element); }) ? [element.getAttribute('aria-label') || element.textContent] : [];
}));
};
try {
  const parent = await app.call('notes-create', { kind: 'folder', label: 'Plans' }), child = await app.call('notes-create', { label: 'Garden', parentId: parent.id });
  await app.section('notes'); await page.evaluate(id => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })), child.id); await page.waitForFunction(() => document.querySelector('[aria-label="Note title"]')?.value === 'Garden');
  const header = await page.locator('.workspaceHeader').boundingBox();
  assert.equal(header.height, 32);
  for (const selector of ['.windowNavigation', '.nativeWindowButtons', '.notePageTabs']) {
    const box = await page.locator(selector).boundingBox();
    assert(Math.abs(box.y + box.height / 2 - header.y - header.height / 2) <= 1, selector);
  }
  assert.equal(await page.locator('.notePageTabs').evaluate(el => el.scrollHeight - el.clientHeight), 0);
  assert.deepEqual(await blocked(), [], 'with the sidebar');
  await page.keyboard.press('Control+\\'); await page.getByRole('button', { name: 'Show sidebar', exact: true }).waitFor(); assert.deepEqual(await blocked(), [], 'without the sidebar'); await page.getByRole('button', { name: 'Show sidebar', exact: true }).click(); await page.locator('.notesTreePane').waitFor();
  await page.locator('.askToggle').click(); await page.getByRole('complementary', { name: 'Ask AI' }).waitFor(); assert.deepEqual(await blocked(), [], 'with Ask AI');
  for (const section of ['settings', 'history', 'transcribe', 'niwa']) { await app.section(section); await page.waitForTimeout(200); assert.deepEqual(await blocked(), [], section); }
  await page.getByRole('button', { name: 'Minimize window' }).click(); assert(app.natives.some(([name]) => name === 'window-minimize'));
  if (process.argv[2] && !process.argv[2].startsWith('--')) { await app.section('notes'); await page.screenshot({ path: process.argv[2] }); }
  console.log('UI_WINDOW_BUTTONS_OK');
} finally { await app.close(); }
