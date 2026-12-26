// Exercise the exported Expo web application with its sample core. No server or microphone.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(process.argv[2] || 'mobile/web-build');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
page.setDefaultTimeout(12000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.route('**/*', route => {
  const url = new URL(route.request().url());
  if (url.host !== 'phone.test') return route.abort();
  const path = resolve(root, '.' + decodeURIComponent(url.pathname));
  return route.fulfill({ path: path !== root && existsSync(path) ? path : resolve(root, 'index.html') });
});
const text = value => page.getByText(value, { exact: true }).last();
const tap = value => text(value).click();
try {
  await page.goto('https://phone.test/recordings');
  await tap('Record a meeting');
  await text(/Tell everyone before/).waitFor();
  await text(/other side of a phone call/).waitFor();
  await tap('Cancel');
  await page.goto('https://phone.test/');
  await tap('Settings');
  await tap('Theme');
  await tap('Light');
  await page.keyboard.press('Escape');
  await page.getByLabel('Back', { exact: true }).last().click();
  await tap('Spring trip to Montenegro');
  await page.getByLabel('More actions', { exact: true }).click();
  await tap('Record a meeting');
  await tap('Everyone agrees · Start');
  await text(/Recording · 0:0[1-9]/).waitFor();
  await tap('Pause');
  await text(/Paused ·/).waitFor();
  const paused = await text(/Paused ·/).textContent();
  await page.waitForTimeout(1100);
  assert.equal(await text(/Paused ·/).textContent(), paused);
  await tap('Continue');
  await tap('Stop');
  await text(/Sending ·/).waitFor();
  await text(/Transcribing and summarizing/).waitFor();
  await tap('Open meeting note');
  await text(/The group will plant basil/).waitFor();
  await text(/Speaker 1/).waitFor();
  await text(/Speaker 2/).waitFor();
  assert.deepEqual(errors, []);
  console.log('Room meeting preview: consent, page, pause, resume, send, open summary and speakers.');
} catch (error) {
  console.error(errors, (await page.locator('body').innerText()).slice(-1000));
  throw error;
} finally { await browser.close(); }
