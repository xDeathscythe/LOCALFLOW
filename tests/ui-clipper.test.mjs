// The web clipper extension in real Chromium (new headless mode, nothing on screen) against the real feature host:
// pairing with a code from LocalFlow, then an article, a selection and a link from a page on this computer.
// Needs the full Chromium of Playwright (runtime/browsers/chromium-*); the headless shell cannot load extensions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openApp } from './ui-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), extension = path.join(root, 'extensions/web-clipper');
const { chromium } = await import('playwright');
let executable = ''; try { executable = chromium.executablePath(); } catch { /* Not installed. */ }
if (!executable || !fs.existsSync(executable) || /headless_shell/.test(executable)) { console.log(`UI_CLIPPER_SKIPPED: only the Chromium headless shell is installed (${executable || 'no browser'}); the extension test needs the full Chromium: npx playwright install chromium`); process.exit(0); }
const paragraphs = Array.from({ length: 8 }, (_, at) => `<p>Paragraph ${at} of the clipped article has enough plain words to count as real text, with commas, and a <a href="/next">link</a>.</p>`).join('');
const site = http.createServer((request, response) => {
  if (request.url.startsWith('/pic.png')) return response.writeHead(200, { 'Content-Type': 'image/png' }).end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html><html><head><title>Garden | Growing beans on a small balcony</title></head><body><nav>Menu Home Shop</nav><article><h1>Growing beans on a small balcony</h1>${paragraphs}<p id="pick">Only <b>this sentence</b> is selected.</p></article></body></html>`);
});
await new Promise(resolve => site.listen(0, '127.0.0.1', resolve)); const web = `http://127.0.0.1:${site.address().port}`;
const app = await openApp({ env: { LOCALFLOW_LINK_PREVIEW_TEST: '1' } }), browserProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'localflow-clipper-browser-'));
const context = await chromium.launchPersistentContext(browserProfile, { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
const failures = [];
try {
  let [worker] = context.serviceWorkers(); worker ||= await context.waitForEvent('serviceworker', { timeout: 15000 });
  const id = new URL(worker.url()).host, popupUrl = `chrome-extension://${id}/popup.html`;
  // Pairing: the code is made by the host as the settings button makes it, and pasted in the popup.
  const { code } = await app.call('notes-call', 'clipperPair', {}), pairing = await context.newPage(), popup = pairing; popup.on('pageerror', error => failures.push(error.message)); await popup.goto(popupUrl);
  await popup.getByRole('textbox', { name: 'Connection code' }).fill(code); await popup.getByRole('button', { name: 'Connect' }).click();
  await popup.locator('#clip').waitFor({ state: 'attached' }); await pairing.close(); assert.equal((await app.call('notes-call', 'clipperStatus', {})).paired, true, 'the host knows the browser');
  const article = await context.newPage(); await article.goto(`${web}/beans`);
  const all = async () => { const flat = items => items.flatMap(item => [item, ...flat(item.children || [])]); return flat((await app.call('notes-list')).items); };
  const clip = async (mode, select) => {
    const before = new Set((await all()).map(item => item.id));
    await article.bringToFront(); if (select) await article.evaluate(() => getSelection().selectAllChildren(document.getElementById('pick')));
    // The popup closes itself after saving, as the real one does; each clip opens it again over the page.
    const popup = await context.newPage(); popup.on('pageerror', error => failures.push(error.message)); await article.bringToFront(); await popup.goto(popupUrl); await popup.locator('#title').waitFor(); await popup.waitForFunction(() => document.querySelector('#title').value);
    await popup.locator(`input[name=mode][value=${mode}]`).check(); await popup.getByRole('button', { name: 'Save', exact: true }).click();
    await popup.getByRole('status').filter({ hasText: /^Saved: / }).waitFor({ timeout: 15000 }).catch(async error => { throw new Error(`${mode}: ${await popup.getByRole('status').textContent()} ${error.message}`); });
    const made = (await all()).filter(item => !before.has(item.id)); assert.equal(made.length, 1, `${mode}: one new page`); return made[0];
  };
  let item = await clip('article'), page = await app.call('notes-read', item.id);
  assert.equal(item.label, "Growing beans on a small balcony"); assert(page.html.includes('Paragraph 7') && page.html.includes(`${web}/next`) && !page.html.includes('Menu Home'), page.html);
  item = await clip('selection', true); page = await app.call('notes-read', item.id);
  assert(/this sentence/.test(page.html) && !/Paragraph 3/.test(page.html), page.html);
  item = await clip('link'); page = await app.call('notes-read', item.id);
  assert(page.html.includes(`${web}/beans`) && !/Paragraph/.test(page.html), page.html);
  assert.deepEqual(failures, []);
  console.log('UI_CLIPPER_OK: extension loaded in Chromium, paired with the host, article, selection and link clipped');
} finally { await context.close(); await app.close(); site.close(); fs.rmSync(browserProfile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
process.exit(0);
