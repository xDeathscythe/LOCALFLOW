// Runs the built note page (npm run build:release) in headless Chromium against a real notes store in a temporary folder.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createNotesStore } from '../host/notes-store.mjs';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'localflow-note-window-')), root = path.resolve('runtime/release-ui');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((request, response) => {
  const file = path.join(root, new URL(request.url, 'http://x').pathname);
  if (!file.startsWith(root) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 460, height: 400 } });
const errors = []; page.on('pageerror', error => errors.push(error.message));
const changes = [], store = createNotesStore(directory, change => changes.push(change));
let failure = '';
await page.exposeFunction('hostCall', (method, args) => {
  if (failure && method === 'notes-save') return { error: failure };
  try { return { value: store[method.replace('notes-', '')](...args), changes: changes.splice(0) }; } catch (error) { return { error: error.message }; }
});
await page.addInitScript(() => {
  window.__LOCALFLOW_THEME = 'light'; window.natives = []; window.listeners = {}; window.uploads = [];
  const callbacks = []; let handlers = 0;
  window.send = (event, payload) => { for (const handler of window.listeners[event] || []) callbacks[handler]({ event, payload }); };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'quick-note' }, currentWebview: { label: 'quick-note' } },
    transformCallback: callback => { callbacks[++handlers] = callback; return handlers; },
    async invoke(command, value) {
      if (command === 'plugin:event|listen') { (window.listeners[value.event] ||= []).push(value.handler); return value.handler; }
      if (command === 'native_call') { window.natives.push([value.method, ...value.args]); (window.times ||= {})[value.method] = performance.now(); return null; }
      if (command === 'upload_note_assets') { window.uploads.push(value.byteLength); return [{ name: 'shot.png', url: 'localflow-asset://9f64a747e1b97f131fabb6b447296c9b/shot%2Epng', mime: 'image/png', size: value.byteLength }]; }
      if (command !== 'host_call') return null;
      const result = await window.hostCall(value.method, value.args);
      for (const change of result.changes || []) window.send('niwa-event', { type: 'notes-changed', ...change });
      if (result.error) throw result.error;
      return result.value;
    },
  };
});
const notes = () => store.list().items.map(item => store.read(item.id));
const natives = method => page.evaluate(method => window.natives.filter(call => call[0] === method), method);
const wait = milliseconds => page.waitForTimeout(milliseconds);
const command = process.platform === 'darwin' ? 'Meta' : 'Control';
let sequence = 0;
const open = () => page.evaluate(sequence => window.send('quick-note-open', sequence), ++sequence);
const surface = () => page.evaluate(() => { const style = document.querySelector('.quickNote').style; return { scale: Number(style.transform.slice(6, -1)), opacity: Number(style.opacity) }; });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/note.html`);
  await page.waitForSelector('.noteProse'); await page.waitForFunction(() => window.natives.some(call => call[0] === 'quick-note-ready'));
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.quickNote')).opacity), '0', 'Invisible until the shortcut.');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');

  const frames = await page.evaluate(async () => {
    window.send('quick-note-open', 1); const values = [], focused = document.activeElement.classList.contains('noteProse'), start = performance.now();
    while (performance.now() - start < 600) { await new Promise(requestAnimationFrame); values.push(Number(document.querySelector('.quickNote').style.transform.slice(6, -1))); }
    return { values, focused };
  }); sequence = 1;
  assert(frames.focused, 'The editor has the keyboard in the same moment.');
  assert(frames.values.some(value => value > 1.0005) && frames.values.some(value => value < .99) && frames.values.at(-1) === 1, 'Opens with the grow spring.');
  await page.keyboard.type('Shopping'); await page.keyboard.press('Enter'); await page.keyboard.type('milk');
  assert.deepEqual(notes(), []); await wait(900);
  assert.equal(notes().length, 1); assert.equal(notes()[0].label, 'Shopping'); assert.match(notes()[0].content, /milk/);
  assert.equal(await page.locator('[role=status]').first().textContent(), 'Saved in Notes');

  // A pasted image becomes an image of the page, like in the Notes editor.
  await page.evaluate(() => { const data = new DataTransfer(); data.items.add(new File([new Uint8Array([1, 2, 3])], 'shot.png', { type: 'image/png' })); document.querySelector('.noteProse').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  await page.waitForSelector('.noteProse img'); await page.keyboard.type('after image');
  assert.deepEqual(await page.evaluate(() => window.uploads), [3]);
  await page.screenshot({ path: path.join(directory, 'note.png') });

  // Escape closes an open menu first, then the note; the text is stored although the pause for saving is not over.
  await page.keyboard.press('Enter'); await page.keyboard.type('/'); await page.waitForSelector('.noteBlockMenu');
  await page.keyboard.press('Escape'); await page.waitForSelector('.noteBlockMenu', { state: 'detached' });
  assert.equal((await natives('quick-note-release')).length, 0);
  await page.locator('.noteProse').click(); await page.keyboard.press('Control+End'); await page.keyboard.type('last words'); await page.keyboard.press('Escape');
  await wait(100); assert.equal((await natives('quick-note-release')).length, 1); assert.match(notes()[0].content, /last words/); assert.match(notes()[0].content, /shot\.png/);
  await wait(300); assert.deepEqual(await natives('quick-note-hide'), [['quick-note-hide', 1]]);
  assert(await page.evaluate(() => window.times['quick-note-hide'] - window.times['quick-note-release']) > 240, 'The window stays until the note has folded.'); assert((await surface()).opacity < .05);

  // Opened again soon: the same note. Closing and opening halfway continues from the same place.
  await open(); await wait(400); assert.match(await page.locator('.noteProse').textContent(), /last words/);
  // A computer that draws slower than the note folds has closed it already; then this tries again.
  let turned;
  for (let attempt = 0; attempt < 8; attempt++) {
    const hidden = (await natives('quick-note-hide')).length;
    turned = await page.evaluate(async sequence => {
      const scale = () => Number(document.querySelector('.quickNote').style.transform.slice(6, -1)), frame = () => new Promise(requestAnimationFrame);
      const start = performance.now(); window.send('quick-note-close');
      while (scale() >= .995 && performance.now() - start < 200) await frame();
      const before = scale(); window.send('quick-note-open', sequence); const elapsed = performance.now() - start; await frame(); return { before, after: scale(), elapsed };
    }, ++sequence);
    await wait(500);
    turned.hidden = (await natives('quick-note-hide')).length - hidden;
    if (turned.elapsed < 200) break;
  }
  assert(turned.elapsed < 200 && turned.before < .995 && Math.abs(turned.after - turned.before) < .06, JSON.stringify(turned));
  assert.equal(turned.hidden, 0, 'The interrupted closing does not hide the note.');

  // Text that cannot be stored stays on screen.
  failure = 'The disk is full.'; await page.keyboard.type(' unsaved'); const hides = (await natives('quick-note-hide')).length; await page.keyboard.press('Escape'); await wait(600);
  assert.equal((await natives('quick-note-hide')).length, hides); assert.equal((await surface()).opacity, 1); assert.match(await page.locator('[role=alert]').textContent(), /disk is full/);
  failure = ''; await page.getByRole('button', { name: 'Try again' }).click(); await wait(100);
  assert.match(notes()[0].content, /unsaved/); assert.equal(await page.locator('[role=alert]').count(), 0);

  // Changes made in Notes appear; a new note starts by shortcut, and after a longer pause.
  const [first] = notes(); store.save({ ...first, content: 'Edited in Notes', document: undefined }); changes.length = 0;
  await page.evaluate(id => window.send('niwa-event', { type: 'notes-changed', ids: [id], tree: false }), first.id);
  await page.waitForFunction(() => document.querySelector('.noteProse').textContent === 'Edited in Notes');
  await page.locator('.noteProse').click(); await page.keyboard.press(`${command}+n`); await wait(100); await page.keyboard.type('Second'); await page.keyboard.press(`${command}+w`); await wait(400);
  assert.deepEqual(notes().map(note => note.label), ['Shopping', 'Second']); assert.equal(notes()[0].content, 'Edited in Notes');
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 6 * 60_000; }); await open(); await wait(200);
  await page.keyboard.type('Third'); await wait(50);
  await page.evaluate(() => new Promise((resolve, reject) => window.dispatchEvent(new CustomEvent('localflow-save-before-quit', { cancelable: true, detail: { resolve, reject } }))));
  assert.deepEqual(notes().map(note => note.label), ['Shopping', 'Second', 'Third'], 'Quitting saves an open note.');
  await page.getByRole('button', { name: 'Open in LocalFlow' }).click(); await wait(350);
  assert.deepEqual(await natives('quick-note-reveal'), [['quick-note-reveal', notes()[2].id]]);
  assert.deepEqual(errors, []);
  console.log('QUICK_NOTE_WINDOW_OK focus, springs, autosave, image paste, menus, closing and reopening, failed save, live changes, new notes', path.join(directory, 'note.png'));
} finally { await browser.close(); server.close(); store.close(); }
