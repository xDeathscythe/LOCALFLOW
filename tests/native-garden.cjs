const assert = require('node:assert/strict');
const path = require('node:path');
// The profile has no model connection: planting, arranging and undoing must work without one.
module.exports = async (page, directory) => {
  const gardens = () => page.evaluate(async () => (await window.localflow.gardenCall('list')).gardens);
  const open = async () => page.evaluate(async () => { const [first] = (await window.localflow.gardenCall('list')).gardens; return window.localflow.gardenCall('open', { id: first.id }); });
  const until = async (check, message) => { for (let i = 0; i < 60; i++) { if (await check()) return; await page.waitForTimeout(100); } assert.fail(message); };
  const plant = async text => { const input = page.getByRole('textbox', { name: 'New thought' }); await input.fill(text); await input.press('Enter'); await page.locator('.stone', { hasText: text }).waitFor(); };
  const middle = async locator => { const box = await locator.boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };

  await page.locator('[data-section="brainstorm"]').click();
  await page.locator('.gardenWelcome').waitFor();
  assert.equal((await gardens()).length, 0, 'An empty garden is not saved');
  await page.waitForTimeout(1200); await page.screenshot({ path: path.join(directory, 'garden-empty.png') });

  for (const text of ['Лампа у излогу', '日本語の庭', 'فكرة عن الحديقة', 'A thought with quite a few more words, so that it takes several lines']) await plant(text);
  await until(async () => (await open()).thoughts.length === 4, 'Every thought is saved');
  assert.equal((await gardens())[0].title, 'Лампа у излогу', 'A garden takes the name of its first thought');
  await page.waitForTimeout(900);

  const stone = page.locator('.stone', { hasText: '日本語の庭' }), from = await middle(stone), before = (await open()).thoughts.find(thought => thought.text === '日本語の庭');
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 60, from.y + 90, { steps: 6 }); await page.mouse.move(from.x + 210, from.y + 190, { steps: 8 }); await page.mouse.up();
  await until(async () => { const now = (await open()).thoughts.find(thought => thought.id === before.id); return Math.abs(now.x - before.x) > 100 && Math.abs(now.y - before.y) > 100; }, 'A dragged thought stays where it was put');
  await page.locator('.garden').focus(); await page.keyboard.press('Control+KeyZ');
  await until(async () => { const now = (await open()).thoughts.find(thought => thought.id === before.id); return now.x === before.x && now.y === before.y; }, 'Undo takes the move back');

  await stone.click(); assert.equal(await stone.getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Delete'); await until(async () => (await open()).thoughts.length === 3, 'Delete removes the picked thought');
  await page.keyboard.press('Control+KeyZ'); await until(async () => (await open()).thoughts.length === 4, 'Undo brings it back');
  await page.waitForTimeout(700); await stone.click(); await page.getByRole('button', { name: 'Go further' }).click();
  await page.locator('.gardenNotice[role="alert"]').waitFor({ timeout: 60000 });
  assert.equal((await open()).thoughts.length, 4, 'A failed request leaves the garden as it was');
  await page.getByRole('button', { name: 'Dismiss' }).click();

  const sidebar = page.locator('#workspace-sidebar');
  await page.keyboard.press('Control+Backslash'); await page.waitForTimeout(500);
  assert.equal(await sidebar.isVisible(), false, 'The sidebar hides');
  await page.screenshot({ path: path.join(directory, 'garden-wide.png') });
  await page.reload(); await page.waitForSelector('.windowNavigation');
  assert.equal(await sidebar.isVisible(), false, 'A hidden sidebar stays hidden after a restart');
  await page.locator('.stone').first().waitFor(); assert.equal(await page.locator('.stone').count(), 4, 'The last garden opens again');
  await page.mouse.move(3, 400); await page.waitForTimeout(700); assert.equal(await sidebar.isVisible(), true, 'The left edge lends the sidebar');
  await page.locator('[data-section="notes"]').click(); await page.mouse.move(800, 400); await page.waitForTimeout(1200);
  assert.equal(await sidebar.isVisible(), false, 'It leaves again with the pointer');
  await page.getByRole('button', { name: 'Back', exact: true }).click(); await page.locator('.garden').waitFor();
  await page.getByRole('button', { name: 'Show sidebar' }).click(); await page.waitForTimeout(500); assert.equal(await sidebar.isVisible(), true);

  for (const theme of ['light', 'static-black', 'static-white', 'dark']) {
    await page.evaluate(async theme => { document.documentElement.dataset.theme = await window.localflow.setAppearance(theme); }, theme);
    await page.waitForTimeout(500); await page.screenshot({ path: path.join(directory, `garden-${theme}.png`) });
  }
  console.log('NATIVE_GARDEN_OK', directory);
};
