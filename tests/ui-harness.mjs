// Runs the built interface (npm run build:release) with the real feature host in headless Chromium.
// Nothing opens on screen: native calls (dialogs, clipboard, windows) are answered here and recorded.
//   const app = await openApp(); await app.page.click(...); await app.close();
// Dialogs: app.answers['open-dialog'].push([path]) and app.answers['save-dialog'].push(path) are used in order.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// LOCALFLOW_TEST_LATE=300, or --late for 200 ms: see where it is used below.
const late = () => Number(process.env.LOCALFLOW_TEST_LATE) || (process.argv.includes('--late') ? 200 : 0);
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync(path.join(root, 'runtime/browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(root, 'runtime/browsers');
const { chromium } = await import('playwright');
const { storeUploads } = await import('../host/notes/uploads.mjs');
const { resolveAsset } = (await import('../host/notes/asset-path.cjs')).default;
const types = { '.wasm': 'application/wasm', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.pdf': 'application/pdf', '.json': 'application/json' };

/** Windows keeps files of a program that has just ended for a moment. A folder that stays behind in the temporary files is no failed test. */
export async function removeFolder(folder) {
  for (let tries = 0; ; tries++) try { fs.rmSync(folder, { recursive: true, force: true }); return; } catch (error) { if (tries >= 40) { console.warn(`Left behind: ${folder} (${error.code})`); return; } await new Promise(resolve => setTimeout(resolve, 200)); }
}
export async function openApp({ meetingService, profile, platform = process.argv.includes('--windows') ? 'windows' : 'mac', theme = 'dark', viewport = { width: 1280, height: 820 }, page: file = 'index.html', ui = path.join(root, 'runtime/release-ui'), env = {}, csp = false, frameHosts = [] } = {}) {
  // csp: pages get the content security policy of the shell (src-tauri/tauri.conf.json), as in the desktop windows;
  // frameHosts adds test servers of this computer to its frame-src.
  const policy = csp ? JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8')).app.security.csp.replace(/frame-src ([^;]+)/, (_all, list) => `frame-src ${[list, ...frameHosts].join(' ')}`) : '';
  const temporary = !profile;
  profile ||= fs.mkdtempSync(path.join(os.tmpdir(), 'localflow-ui-'));
  let due = 0;
  const natives = [], calls = [], events = [], errors = [], answers = { 'open-dialog': [], 'save-dialog': [], 'confirm-model': [] };
  const child = spawn(process.execPath, [path.join(root, 'desktop/service.cjs')], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, LOCALFLOW_USER_DATA: profile, LOCALFLOW_APP_ROOT: root, LOCALFLOW_PACKAGED: '0', LOCALFLOW_TEST_NO_INPUT: 'all', LOCALFLOW_TEST_NO_WARMUP: '1', ...env } });
  let sequence = 0, logs = '', page; const pending = new Map();
  child.stderr.on('data', data => { logs += data; });
  child.on('exit', () => { for (const request of pending.values()) request.reject(new Error(`Host stopped. ${logs.slice(-2000)}`)); pending.clear(); });
  const native = (method, args) => {
    natives.push([method, ...args]);
    if (answers[method]) return answers[method].shift() ?? (method === 'open-dialog' ? [] : null);
    // A recorder that is idle and has nothing to offer, as on a computer without meeting audio.
    if (method === 'meeting-call') return args[0]?.action === 'probe' ? { supported: false, devices: [], sessions: [], candidates: [], warnings: [] } : { state: 'idle' };
    if (method === 'get-appearance') return theme;
    if (method === 'set-appearance') return args[0];
    if (method === 'get-edge-settings' || method === 'set-edge-settings') return args[0] || {};
    return null;
  };
  child.stdin.on('error', () => {}); // A test may kill the host while an answer is on its way to it.
  const send = packet => child.stdin.writable && child.stdin.write(JSON.stringify(packet) + '\n');
  // Host events reach every window, as the shell sends them to all.
  const replies = new Map(), windows = [], emit = (event, payload) => Promise.all(windows.map(each => each.evaluate(([event, payload]) => window.__harnessSend?.(event, payload), [event, payload]).catch(() => {})));
  createInterface({ input: child.stdout }).on('line', line => {
    let packet; try { packet = JSON.parse(line); } catch { return; }
    if (packet.native) send({ nativeId: packet.nativeId, value: native(packet.native, packet.args) });
    // A test with a meeting service of its own hears only that one, not the host's as well.
    else if (packet.event) { events.push(packet); if (!(meetingService && packet.event === 'meeting-event')) void emit(packet.event, packet.value); }
    else { const request = pending.get(packet.id); pending.delete(packet.id); if (packet.error) request?.reject(new Error(packet.error)); else request?.resolve(packet.value); }
  });
  const call = (method, ...args) => meetingService && method === 'meeting-call' ? meetingService.call(...args) : new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); send({ id, method, args }); });
  const server = http.createServer((request, response) => {
    const target = path.join(ui, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    if (!target.startsWith(ui) || !fs.existsSync(target) || !fs.statSync(target).isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream', ...(policy && path.extname(target) === '.html' ? { 'Content-Security-Policy': policy } : {}) }).end(fs.readFileSync(target));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch(), context = await browser.newContext({ viewport, colorScheme: theme === 'light' ? 'light' : 'dark' });
  const prepare = async (page, label) => {
    page.setDefaultTimeout(8000); windows.push(page);
    page.on('pageerror', error => errors.push(error.stack || error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.route('http://localflow-asset.localhost/**', route => {
      try { const target = resolveAsset(path.join(profile, 'notes'), 'localflow-asset://' + new URL(route.request().url()).pathname.slice(1)); return route.fulfill({ status: 200, contentType: types[path.extname(target).toLowerCase()] || 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*', /* the rules src-tauri/src/assets.rs sends */ 'Content-Security-Policy': /\.html?$/i.test(target) ? "sandbox allow-scripts allow-forms; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:" : "default-src 'none'" }, body: fs.readFileSync(target) }); }
      catch { return route.fulfill({ status: 404, body: '' }); }
    });
    await page.exposeFunction('__harnessInvoke', async (command, value) => {
      try {
        // LOCALFLOW_TEST_LATE=300 lets the answers of the host come up to that many milliseconds late, in their order as in the app.
        if (command === 'host_call') calls.push([value.method, value.args?.[0]]);
        if (command === 'host_call' && late() > 0) { const answer = await call(value.method, ...(value.args || [])); due = Math.max(due, Date.now() + Math.random() * late()); await new Promise(resolve => setTimeout(resolve, Math.max(0, due - Date.now()))); return { value: answer }; }
        if (command === 'host_call') return { value: await call(value.method, ...(value.args || [])) };
        if (command === 'native_call') return { value: native(value.method, value.args || []) };
        if (command === 'upload_note_assets') {
          const bytes = Buffer.from(value.data, 'base64'), files = JSON.parse(decodeURIComponent(value.files)); let offset = 0;
          return { value: await storeUploads(path.join(profile, 'notes'), files.map(file => ({ name: file.name, data: new Uint8Array(bytes.subarray(offset, offset += file.size)) }))) };
        }
        if (command === 'desktop_ready') await call('desktop-ready');
        if (command === 'frontend_reply') replies.get(value.id)?.(value);
        return { value: null };
      } catch (error) { return { error: error.message }; }
    });
    await page.addInitScript(({ theme, platform, label }) => {
      Object.defineProperty(navigator, 'platform', { get: () => platform === 'mac' ? 'MacIntel' : 'Win32' });
      window.__LOCALFLOW_THEME = theme; window.__LOCALFLOW_ASSET_ORIGIN = 'http://localflow-asset.localhost/';
      const callbacks = {}, listeners = {}; let handlers = 0;
      window.__harnessSend = (event, payload) => { for (const handler of listeners[event] || []) callbacks[handler]?.({ event, payload }); };
      window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: (event, id) => { listeners[event] = (listeners[event] || []).filter(value => value !== id); } };
      window.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label }, currentWebview: { label } },
        transformCallback: callback => { callbacks[++handlers] = callback; return handlers; },
        async invoke(command, value, options) {
          if (command === 'plugin:event|listen') { (listeners[value.event] ||= []).push(value.handler); return value.handler; }
          if (command.startsWith('plugin:')) return null;
          if (command === 'upload_note_assets') { const bytes = new Uint8Array(value); let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); value = { data: btoa(text), files: options.headers['x-asset-files'] }; }
          const result = await window.__harnessInvoke(command, value);
          if (result.error !== undefined) throw result.error;
          return result.value;
        },
      };
    }, { theme, platform, label });
  };
  page = await context.newPage(); await prepare(page, 'main');
  // LOCALFLOW_TEST_SLOW=6 makes the interface six times slower, as on a small or busy computer: it brings out what only works when everything is quick.
  if (Number(process.env.LOCALFLOW_TEST_SLOW) > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.LOCALFLOW_TEST_SLOW) });
  await page.goto(`http://127.0.0.1:${server.address().port}/${file}`);
  // A busy computer may take a while to draw the first screen. If none comes, this says what stood there instead.
  await page.waitForFunction(() => document.getElementById('root')?.childElementCount !== 0, null, { timeout: 30_000 }).catch(async error => {
    const seen = await page.evaluate(() => ({ state: document.readyState, text: document.body.innerText.slice(0, 400), loaded: performance.getEntriesByType('resource').slice(-12).map(item => `${item.name.split('/').pop()} ${Math.round(item.duration)} ms`) })).catch(problem => problem.message);
    throw new Error(`The interface did not start. ${error.message}\n${JSON.stringify(seen)}\nerrors: ${errors.join('\n')}\nlast calls: ${calls.slice(-8).map(item => JSON.stringify(item).slice(0, 120)).join('\n')}\nhost: ${logs.slice(-1500)}`);
  });
  /** A second window of the same app on the same host, as when a page is opened in a new window. */
  const openWindow = async (target = file) => { const other = await context.newPage(); await prepare(other, `window-${windows.length}`); await other.goto(`http://127.0.0.1:${server.address().port}/${target}`); return other; };
  /** What the shell does before a window closes or the app quits: the window saves what it holds and answers. */
  let flushes = 0; const flush = (target = page) => new Promise((resolve, reject) => { const id = 1e6 + ++flushes; replies.set(id, reply => { replies.delete(id); if (reply.error) reject(new Error(reply.error)); else resolve(reply.value); }); void target.evaluate(packet => window.__harnessSend?.('desktop-request', packet), { id, method: 'flush', args: [] }); });
  return { page, profile, call, emit, natives, calls, events, errors, answers, openWindow, flush, logs: () => logs,
    // Brainstorm, Notes and Stormy are in the sidebar; every other section is in the profile menu.
    /** Everything of Notes that is not a page is in the menu of its sidebar; its settings are a tab of Settings. */
    async place(name, target = page) {
      if (name === 'Notes settings') { await this.section('settings'); await target.getByRole('tab', { name: 'Notes', exact: true }).click(); await target.locator('.wsSettings').waitFor(); return; }
      const pane = target.locator('.notesTreePane'); if (name === 'Search') { await pane.getByRole('button', { name, exact: true }).click(); return; }
      await pane.getByRole('button', { name: 'Notes menu' }).click(); await target.getByRole('menu', { name: 'Notes menu' }).getByRole('menuitem', { name, exact: true }).click();
    },
    async section(name) { if (['account', 'phone', 'shortcuts', 'about'].includes(name)) { await this.section('settings'); await page.locator(`[data-tab="${name}"]`).click(); return; } if (name === 'scrub') { const board = page.locator('#profile-menu').getByRole('button', { name: 'Scrub board' }); if (!await board.isVisible()) await page.locator('.profileTrigger').click(); await board.click(); await page.locator('#profile-menu').waitFor({ state: 'hidden' }); return; } const target = page.locator(`[data-section="${name}"]`).first(); /* the garden is on the first screen, and drawing it the first time takes seconds without a graphics card */ const patient = { timeout: 30_000 }; if (!await target.isVisible()) await page.locator('.profileTrigger').click(patient); await target.click(patient); if (name === 'notes') { // The host opens the notes the first time here, which a computer that has just started does slowly.
        const start = Date.now(); await page.locator('.noteWorkspace').first().waitFor({ state: 'attached', timeout: 45_000 }).catch(async error => { throw new Error(`Notes did not open. ${error.message}\nscreen: ${(await page.locator('body').innerText()).slice(0, 400)}\nerrors: ${errors.join('\n')}\nlast calls: ${calls.slice(-10).map(item => JSON.stringify(item).slice(0, 120)).join('\n')}\nwaiting for: ${[...pending.keys()].join(', ')}\nhost: ${logs.slice(-1500)}`); });
        if (Date.now() - start > 5000) console.log(`Notes needed ${Date.now() - start} ms to open.`);
      }
      await page.locator('#profile-menu').waitFor({ state: 'hidden', ...patient }).catch(async error => { // says why it is still there
        error.message += '\n' + JSON.stringify(await page.evaluate(section => { const menu = document.querySelector('#profile-menu'); return { asked: section, page: document.querySelector('.workspace')?.dataset.page, open: menu.matches(':popover-open'), display: getComputedStyle(menu).display, moving: menu.getAnimations().map(item => `${item.transitionProperty} ${item.playState} ${item.currentTime}`), focus: document.activeElement?.outerHTML.slice(0, 160) }; }, name)); throw new Error(error.message); }); }, // its closing takes a moment
    async close({ crash = false } = {}) {
      // No flush, blur or graceful shutdown before a forced stop.
      if (crash) await new Promise(resolve => { child.once('exit', resolve); child.kill('SIGKILL'); });
      await browser.close(); server.closeAllConnections(); server.close();
      if (!crash) await Promise.race([call('close').catch(() => {}), new Promise(resolve => setTimeout(resolve, 5000).unref())]);
      if (child.exitCode === null && child.signalCode === null) { const gone = new Promise(resolve => child.once('exit', resolve)); child.kill(); await Promise.race([gone, new Promise(resolve => setTimeout(resolve, 5000).unref())]); }
      if (temporary) await removeFolder(profile);
    } };
}
