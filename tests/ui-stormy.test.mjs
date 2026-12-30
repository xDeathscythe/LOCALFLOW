// One profile for the page and chat tabs. No model, credentials or microphone required.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openApp } from './ui-harness.mjs';

const app = await openApp(), { page } = app;
const active = page.locator('.workspaceHeader .notePageTab[data-active=true]');
async function checkFrame() {
  const [tab, pane, sidebar] = await Promise.all([active, page.locator('.workspace > :is(.niwaPage,.noteWorkspace):visible'), page.locator('.sidebar')].map(el => el.boundingBox()));
  assert.equal(tab.x, sidebar.x + sidebar.width);
  assert.equal(tab.y + tab.height, pane.y);
  assert.equal(tab.y, page.viewportSize().height - pane.y - pane.height);
}
try {
  const input = page.getByRole('textbox', { name: 'New thought' });
  await input.fill('Map the reading room');
  assert.equal(await input.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  assert.equal(await input.evaluate(el => getComputedStyle(el.parentElement).outlineStyle), 'none');
  await app.section('niwa');
  await active.waitFor();
  await checkFrame();
  const project = join(app.profile, 'Studio');
  mkdirSync(project);
  app.answers['open-dialog'].push([project]);
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await page.locator('.workspaceHeader .notePageTab').nth(1).waitFor();
  await page.getByRole('tab', { name: 'Stormy', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.workspaceHeader [aria-selected=true]')?.title === 'Stormy');
  await page.locator('.workspaceHeader .closePageTab').click();
  assert.equal(await page.locator('.projectChat').count(), 1);
  await app.section('notes');
  await page.locator('.notePageTabBar').waitFor();
  const switcher = page.locator('.wsSwitcher');
  await switcher.click();
  await page.getByRole('menu', { name: 'Workspaces' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.workspaceChoices').waitFor({ state: 'hidden' });
  assert.equal(await switcher.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  await checkFrame();
  assert.deepEqual(await page.locator('.navList .navItem').allTextContents(), ['Brainstorm space', 'Notes', 'Stormy', 'Meetings']);
  assert.deepEqual(app.errors, []);
  console.log('STORMY_TABS_OK');
} finally { await app.close(); }
