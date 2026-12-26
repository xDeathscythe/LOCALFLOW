// The real shell runs the new Notes on Windows and macOS: node tests/native-notes.cjs [package]
//   package: release/LocalFlow-<version>-Windows-x64, …/LocalFlow.app, or a shell binary. Without it the release shell in
//   src-tauri/target runs on the files of this checkout.
// It drives the shell through its test hook (src-tauri/src/test_driver.rs, only with LOCALFLOW_TEST_DRIVER=1 and a
// separate profile), the same way on both systems: no debugging port is needed, so WebView2 and WKWebView run as usual.
// Windows open on the screen: it runs only after a graphical change (AGENTS.md), and in GitHub Actions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..'), mac = process.platform === 'darwin', windows = process.platform === 'win32';
const target = process.argv.slice(2).find(value => !value.startsWith('--'));
const directory = fs.mkdtempSync(path.join(root, 'runtime', 'native-notes-')), profile = path.join(directory, 'profile');
fs.mkdirSync(profile);
// The program and the folder it runs from: a package uses only what it carries.
function program() {
  const name = windows ? 'localflow-desktop.exe' : 'localflow-desktop';
  if (!target) return { binary: path.join(root, 'src-tauri/target/release', name), appRoot: root };
  const full = path.resolve(target);
  if (full.endsWith('.app')) return { binary: path.join(full, 'Contents/MacOS/LocalFlow'), app: full };
  if (fs.statSync(full).isDirectory()) return { binary: path.join(full, 'LocalFlow.exe') };
  return { binary: full };
}
const { binary, appRoot, app } = program();
assert(fs.existsSync(binary), 'Build the shell first: ' + binary);
const environment = { ...process.env, LOCALFLOW_USER_DATA: profile, LOCALFLOW_PACKAGED: '1', LOCALFLOW_TEST_NO_INPUT: '1', LOCALFLOW_TEST_NO_WARMUP: '1', LOCALFLOW_TEST_DRIVER: '1' };
delete environment.LOCALFLOW_APP_ROOT;
if (appRoot) environment.LOCALFLOW_APP_ROOT = appRoot;
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
let logs = '', shell, sequence = 1;
const pending = new Map();

function launch() {
  shell = spawn(binary, [], { env: environment, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: false });
  let rest = '';
  shell.stdout.on('data', bytes => {
    rest += bytes; const lines = rest.split('\n'); rest = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('LOCALFLOW_TEST ')) { logs += line + '\n'; continue; }
      const packet = JSON.parse(line.slice(15)), request = pending.get(packet.id);
      if (!request) continue; pending.delete(packet.id);
      packet.error ? request.reject(new Error(packet.error)) : request.resolve(packet.value);
    }
  });
  shell.stderr.on('data', bytes => { logs += bytes; });
  shell.stdin.on('error', () => {});
  shell.exited = new Promise(resolve => shell.once('exit', code => resolve(code)));
}
function send(packet, limit = 20_000) {
  const id = sequence++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`No answer to ${packet.command} in ${limit} ms`)); }, limit);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    shell.stdin.write(JSON.stringify({ id, ...packet }) + '\n');
  });
}
/** Runs a function in a window of the shell and returns its result. */
const evaluate = (window, script, arg = null, limit) => send({ command: 'eval', window, script: script.toString(), arg }, limit);
async function until(window, script, arg = null, message = 'Condition', limit = 30_000) {
  const end = Date.now() + limit; let last;
  for (;;) {
    try { const value = await evaluate(window, script, arg, 5000); if (value) return value; last = value; } catch (error) { last = error.message; }
    if (Date.now() > end) assert.fail(`${message} (last: ${JSON.stringify(last)})\n${logs.slice(-4000)}`);
    await wait(150);
  }
}
const windowList = () => send({ command: 'windows' });
async function quit() {
  await evaluate('main', () => { void window.__TAURI__.core.invoke('native_call', { method: 'application-quit', args: [] }); return true; });
  const code = await Promise.race([shell.exited, wait(30_000).then(() => 'timeout')]);
  assert.equal(code, 0, 'Quitting saves everything and ends the shell: ' + logs.slice(-3000));
}
async function start() {
  launch();
  await until('main', () => Boolean(document.querySelector('.navList')), null, 'The main window starts', 90_000);
  await evaluate('main', () => {
    window.__test = { errors: [], violations: [], messages: [] };
    // WebKit reports a size measurement that it delivers one frame later as an error event. Nothing is lost by it.
    addEventListener('error', event => { if (event.message !== 'ResizeObserver loop completed with undelivered notifications.') window.__test.errors.push(String(event.message)); });
    addEventListener('unhandledrejection', event => window.__test.errors.push(String(event.reason?.message || event.reason)));
    document.addEventListener('securitypolicyviolation', event => window.__test.violations.push({ directive: event.effectiveDirective || event.violatedDirective, uri: event.blockedURI }));
    addEventListener('message', event => window.__test.messages.push(event.data));
    // A frame that has loaded; load does not bubble, so it is caught on the way down.
    document.addEventListener('load', event => { if (event.target.tagName === 'IFRAME') event.target.dataset.testLoaded = '1'; }, true);
    document.querySelector('[data-section="notes"]').click();
    return true;
  });
  await until('main', () => Boolean(document.querySelector('.notesPageTree, .wsNavRow')), null, 'Notes opens');
}
const openPage = id => evaluate('main', id => { window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })); return true; }, id);
const editorOf = id => until('main', id => Boolean(document.querySelector(`.richNoteEditor[data-note-id="${id}"] .noteProse`)?.editor), id, 'The page opens in the editor ' + id);
const upload = (name, file) => evaluate('main', async ({ name, bytes }) => (await window.localflow.notesUploadAssets([{ name, data: new Uint8Array(bytes) }]))[0], { name, bytes: [...fs.readFileSync(file)] }, 60_000);
// A small PDF with one page and a line of text.
function pdfFile(file) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const text = 'BT /F1 18 Tf 30 100 Td (LocalFlow PDF block) Tj ET';
  objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let body = '%PDF-1.4\n'; const offsets = [];
  objects.forEach((object, index) => { offsets.push(body.length); body += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(at => String(at).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  fs.writeFileSync(file, body); return file;
}

async function run() {
  const checks = [];
  const passed = name => { checks.push(name); console.log('NATIVE_NOTES_STEP', name); };
  await start(); passed('start');
  const startErrors = await evaluate('main', () => window.__test.errors); assert.deepEqual(startErrors, [], 'Notes starts without errors');

  // Files of every kind, through the real upload command and asset protocol of the shell.
  const picture = await upload('日本語 picture.png', path.join(root, 'assets/localflow-logo-32.png'));
  const video = await upload(mac ? 'clip.mp4' : 'clip.webm', path.join(root, 'tests/fixtures', mac ? 'tiny.mp4' : 'tiny.webm'));
  const otherVideo = await upload(mac ? 'clip.webm' : 'clip.mp4', path.join(root, 'tests/fixtures', mac ? 'tiny.webm' : 'tiny.mp4'));
  const pdf = await upload('Report.pdf', pdfFile(path.join(directory, 'report.pdf')));
  const html = await evaluate('main', async () => (await window.localflow.notesUploadAssets([{ name: 'block.html', data: new TextEncoder().encode('<!doctype html><meta charset="utf-8">\n<p id="out"></p><script>out.textContent = 6 * 7; parent.postMessage({ localflowHtmlBlock: 6 * 7 }, "*");</script>') }]))[0]);
  for (const asset of [picture, video, pdf, html]) assert.match(asset.url, /^localflow-asset:\/\//);

  // A page with blocks of every main kind.
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const document = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Native heading' }] }, paragraph('Native page 日本語 العربية'),
    { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('First point')] }] },
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [paragraph('Done task')] }] },
    { type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text: 'const answer = 42;' }] },
    { type: 'htmlBlock', attrs: { src: html.url, height: 120 } },
    { type: 'embed', attrs: { url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' } },
    { type: 'embed', attrs: { url: 'https://example.invalid/page' } },
    { type: 'image', attrs: { src: picture.url, alt: 'Logo' } },
    { type: 'attachment', attrs: { href: video.url, title: video.name || 'clip', kind: 'video' } },
    { type: 'attachment', attrs: { href: otherVideo.url, title: otherVideo.name || 'clip 2', kind: 'video' } },
    { type: 'attachment', attrs: { href: pdf.url, title: 'Report.pdf', kind: 'pdf', height: 300 } },
    paragraph('End of page'),
  ] };
  const page = await evaluate('main', async document => window.localflow.notesCreate({ label: 'Native blocks 日本語', content: 'Native page', document }), document);
  await openPage(page.id); await editorOf(page.id);
  const blocks = await until('main', () => { const prose = document.querySelector('.noteProse'); const found = ['h1', 'ul li', 'ul[data-type="taskList"] li, li[data-checked]', 'pre code', '.noteHtml', '.note-video', '.note-pdf', 'img[data-asset-src]'].map(selector => Boolean(prose.querySelector(selector))); return found.every(Boolean) && found; }, null, 'Every block is shown');
  assert(blocks); passed('page with blocks');

  // Picture, videos and the PDF reader load through the asset protocol.
  await evaluate('main', () => { for (const element of document.querySelectorAll('.noteProse .noteMedia')) element.scrollIntoView(); return true; });
  await until('main', () => { const image = document.querySelector('.noteProse img[data-asset-src]'); image?.scrollIntoView(); return image?.complete && image.naturalWidth === 32; }, null, 'The picture loads');
  const played = await until('main', () => { const list = [...document.querySelectorAll('.noteProse .note-video video')]; list.forEach(video => { video.scrollIntoView(); if (video.preload !== 'auto') { video.preload = 'auto'; video.load(); } }); return list.length === 2 && list.every(video => video.readyState >= 1 || video.error) && list.map(video => ({ src: video.currentSrc, width: video.videoWidth, error: video.error?.code || 0 })); }, null, 'The videos load their size', 40_000);
  const nativeVideo = played.find(entry => entry.src.includes(mac ? '.mp4' : '.webm') || entry.src === played[0].src);
  assert.equal(nativeVideo.width, 64, 'The usual video format of this system plays: ' + JSON.stringify(played));
  console.log('NATIVE_NOTES_VIDEO', JSON.stringify(played));
  passed('file asset picture and video');
  await until('main', () => { const pdf = document.querySelector('.noteProse .note-pdf'); pdf?.scrollIntoView(); const canvas = pdf?.querySelector('canvas[aria-label="Page 1"]'); if (!canvas || !canvas.width) return false; const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; for (let at = 0; at < data.length; at += 4) if (data[at + 3] && (data[at] < 200 || data[at + 1] < 200)) return true; return false; }, null, 'The PDF reader draws the page', 40_000);
  passed('file asset PDF');

  // The interactive block runs in its own frame and talks only by messages.
  await until('main', () => { document.querySelector('.noteHtml')?.scrollIntoView(); return window.__test.messages.some(message => message?.localflowHtmlBlock === 42); }, null, 'The HTML block runs');
  passed('HTML block');

  // Allowed sites load in a frame; others show a card, and the shell refuses a frame made by hand.
  await until('main', () => { const frame = document.querySelector('.noteProse iframe[title="YouTube embed"]'); frame?.scrollIntoView(); return frame?.dataset.testLoaded === '1'; }, null, 'The allowed embed loads', 45_000);
  await until('main', () => { document.querySelectorAll('.noteProse .noteEmbed').forEach(embed => embed.scrollIntoView()); return [...document.querySelectorAll('.noteProse .noteFileCard')].some(card => /cannot be shown inside a page/.test(card.textContent)); }, null, 'An unknown site gets a card instead of a frame', 45_000);
  await evaluate('main', () => { const frame = document.createElement('iframe'); frame.id = 'test-blocked'; frame.src = 'https://example.com/'; document.body.append(frame); return true; });
  // Pages that the host did not check may not load in a frame: WKWebView asks the navigation rule for every frame,
  // WebView2 through FrameNavigationStarting (src-tauri/src/embeds.rs). The frame stays empty and readable.
  await new Promise(resolve => setTimeout(resolve, 4000));
  assert.equal(await evaluate('main', () => { try { return document.getElementById('test-blocked').contentWindow.location.href; } catch { return 'loaded'; } }), 'about:blank', 'The shell refuses a frame of an unchecked site');
  assert(!(await evaluate('main', () => window.__test.violations)).some(entry => /youtube/.test(entry.uri)), 'The allowed site is not refused');
  await evaluate('main', () => { document.getElementById('test-blocked').remove(); return true; });
  passed('embed allowed and blocked');

  // A file dropped on the page becomes a picture block; the shell leaves drops to the page.
  const dropped = await evaluate('main', async bytes => {
    const prose = document.querySelector('.noteProse'), before = prose.querySelectorAll('img[data-asset-src]').length, transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], 'dropped.png', { type: 'image/png' }));
    const box = prose.getBoundingClientRect(), at = { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: box.left + 40, clientY: box.top + 20 };
    prose.dispatchEvent(new DragEvent('dragenter', at)); prose.dispatchEvent(new DragEvent('dragover', at)); prose.dispatchEvent(new DragEvent('drop', at));
    return before;
  }, [...fs.readFileSync(path.join(root, 'assets/localflow-logo-32.png'))]);
  await until('main', before => document.querySelectorAll('.noteProse img[data-asset-src^="localflow-asset:"]').length > before, dropped, 'The dropped file becomes a picture block');
  passed('drag and drop of a file');

  // A database with rows in its table.
  const database = await evaluate('main', async () => { const item = await window.localflow.notesCreate({ kind: 'database', label: 'Native tasks 日本語' }); for (const label of ['Write report', 'Call back', 'مرحبا row']) await window.localflow.notesDatabaseAddRow({ id: item.id, label }); return item; });
  await openPage(database.id);
  await until('main', () => { const table = document.querySelector('.notesDatabaseTable'); return table && ['Write report', 'Call back', 'مرحبا row'].every(text => table.textContent.includes(text)); }, null, 'The database shows its rows');
  await evaluate('main', id => window.localflow.notesDatabaseAddRow({ id, label: 'Added while open' }), database.id);
  await until('main', () => document.querySelector('.notesDatabaseTable')?.textContent.includes('Added while open'), null, 'A new row appears in the open table');
  passed('database');

  // The search shortcut: Cmd+K on macOS, Ctrl+K on Windows.
  await openPage(page.id); await editorOf(page.id);
  await evaluate('main', mac => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true })); return true; }, mac);
  await until('main', () => Boolean(document.querySelector('.wsPalette input')), null, 'The shortcut opens the search');
  await evaluate('main', () => { const input = document.querySelector('.wsPalette input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Native tasks'); input.dispatchEvent(new Event('input', { bubbles: true })); return true; });
  await until('main', () => document.querySelector('.wsPalette')?.textContent.includes('Native tasks 日本語'), null, 'The search finds the database');
  await evaluate('main', () => { document.querySelector('.wsPalette input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true; });
  await until('main', () => !document.querySelector('.wsPalette'), null, 'Escape closes the search');
  passed('search shortcut');

  // Export to PDF; the test answers the save dialog.
  const exported = path.join(directory, 'exported page.pdf');
  await send({ command: 'dialog', answer: exported });
  const job = await evaluate('main', id => window.localflow.notesCall('exportStart', { format: 'pdf', title: 'Native blocks', ids: [id], subpages: false, files: true, paper: 'A4' }), page.id);
  assert(job?.id, 'The export starts: ' + JSON.stringify(job));
  const finished = await until('main', () => window.localflow.notesCall('exportState').then(state => state && state.status !== 'running' && state.status !== 'queued' && state), null, 'The export finishes', 120_000);
  assert.equal(finished.status, 'done', 'The PDF export works: ' + JSON.stringify(finished));
  assert.equal(path.resolve(finished.result.path), path.resolve(exported));
  assert.equal(fs.readFileSync(exported).subarray(0, 5).toString(), '%PDF-', 'The export is a PDF');
  passed('export of a PDF');

  // A notice with a way back to the page; macOS needs the app bundle for it.
  if (!mac || app) {
    await evaluate('main', id => window.__TAURI__.core.invoke('native_call', { method: 'notes-notify', args: [{ title: 'Native reminder', body: 'From the window test', pageId: id }] }), page.id);
    passed('notification call');
  } else console.log('NATIVE_NOTES_NOTICE_SKIPPED macOS shows notices only for the app bundle; pass LocalFlow.app');

  // The tray icon and its menu.
  assert.equal(await send({ command: 'tray' }), true, 'The tray icon is there');
  const search = async () => (await send({ command: 'windows' })).some(window => window.label === 'command-search' && window.visible);
  const settled = async (wanted, message) => { for (const end = Date.now() + 20_000; await search() !== wanted; await wait(150)) if (Date.now() > end) assert.fail(message); };
  await send({ command: 'tray', item: 'command-search' }); await settled(true, 'The tray opens the search window');
  await send({ command: 'tray', item: 'command-search' }); await settled(false, 'The same entry closes it');
  const count = await evaluate('main', async () => (await window.localflow.notesList()).items.length);
  await send({ command: 'tray', item: 'notes-new' });
  await until('main', count => window.localflow.notesList().then(list => list.items.length > count), count, 'The tray makes a new page');
  passed('tray');

  // A page link from another program goes to the running app.
  await openPage(database.id);
  if (mac && app) {
    const opened = spawnSync('/usr/bin/open', ['-a', app, `localflow-note://${page.id}`], { encoding: 'utf8' });
    assert.equal(opened.status, 0, opened.stderr);
  } else {
    const second = spawnSync(binary, [`localflow-note://${page.id}`], { env: environment, timeout: 30_000, encoding: 'utf8', windowsHide: false });
    assert.equal(second.status, 0, 'The second start hands the link over and ends: ' + (second.stderr || second.error?.message));
  }
  await editorOf(page.id);
  passed('localflow-note link');

  // The page in its own window: it shows, edits and saves the page when it closes.
  await evaluate('main', id => window.localflow.notesCall('pageWindow', { id }), page.id);
  let label;
  for (let i = 0; i < 100 && !label; i++) { label = (await windowList()).find(entry => /^notes-\d+$/.test(entry.label) && entry.visible)?.label; if (!label) await wait(150); }
  assert(label, 'The page window opens: ' + JSON.stringify(await windowList()));
  await until(label, () => document.querySelector('.noteProse')?.editor && document.querySelector('.noteProse').textContent.includes('Native page'), null, 'The page window shows the page');
  await until(label, () => {
    // Loads the frame again once a listener is there; on macOS the window allows each frame on its own.
    const frame = document.querySelector('.noteProse iframe[title="YouTube embed"]'); document.querySelector('.noteProse .noteHtml')?.scrollIntoView(); frame?.scrollIntoView();
    if (frame && !frame.dataset.testWatched) { frame.dataset.testWatched = '1'; frame.addEventListener('load', () => { frame.dataset.testLoaded = '1'; }); frame.src = frame.src; }
    return frame?.dataset.testLoaded === '1';
  }, null, 'The page window shows the allowed embed');
  await evaluate(label, () => { const editor = document.querySelector('.noteProse').editor; editor.commands.setTextSelection(editor.state.doc.content.size - 1); editor.commands.insertContent(' from the page window'); return true; });
  await evaluate(label, () => { void window.__TAURI__.window.getCurrentWindow().close(); return true; });
  for (let i = 0; i < 100 && (await windowList()).some(entry => entry.label === label); i++) await wait(150);
  assert(!(await windowList()).some(entry => entry.label === label), 'The page window closes');
  assert.match((await evaluate('main', id => window.localflow.notesRead(id), page.id)).content, /from the page window/, 'Closing the window saved the page');
  passed('page window');

  // Quitting right after typing saves the text.
  await openPage(page.id); await editorOf(page.id);
  await until('main', () => document.querySelector('.noteProse').textContent.includes('from the page window'), null, 'The main window shows the edit from the page window');
  await evaluate('main', () => { const editor = document.querySelector('.noteProse').editor; editor.commands.setTextSelection(editor.state.doc.content.size - 1); editor.commands.insertContent(' typed just before quitting'); return true; });
  const errors = await evaluate('main', () => window.__test.errors);
  assert.deepEqual(errors, [], 'Notes reports no uncaught errors');
  await quit();
  passed('quit saves');

  // Everything is still there after a restart.
  await start();
  const saved = await evaluate('main', id => window.localflow.notesRead(id), page.id);
  assert.match(saved.content, /typed just before quitting/);
  await openPage(page.id); await editorOf(page.id);
  await until('main', () => { const image = document.querySelector('.noteProse img[data-asset-src]'); image?.scrollIntoView(); return image?.naturalWidth === 32 && document.querySelector('.noteProse').textContent.includes('typed just before quitting'); }, null, 'The page and its picture are there after a restart');
  const rows = await evaluate('main', async id => (await window.localflow.notesDatabaseRead(id)).rows.map(row => row.values.title), database.id);
  for (const label of ['Write report', 'Call back', 'مرحبا row', 'Added while open']) assert(rows.includes(label), 'Row after restart: ' + label);
  assert(fs.existsSync(path.join(profile, 'notes/workspace.sqlite')));
  passed('restart with everything still there');
  await quit();
  console.log(JSON.stringify({ result: 'NATIVE_NOTES_OK', platform: process.platform, package: target || null, checks }));
}
const timer = setTimeout(() => { console.error('The native Notes test timed out\n' + logs.slice(-6000)); process.exit(1); }, 6 * 60_000);
run().catch(error => {
  console.error(error, '\n' + logs.slice(-6000)); process.exitCode = 1;
  if (mac) spawnSync('screencapture', ['-x', path.join(directory, 'failure.png')]);
}).finally(() => {
  clearTimeout(timer); fs.writeFileSync(path.join(directory, 'host.log'), logs);
  if (shell && shell.exitCode === null) { if (windows) spawnSync('taskkill.exe', ['/PID', String(shell.pid), '/T', '/F'], { stdio: 'ignore' }); else shell.kill('SIGKILL'); }
  if (mac) spawnSync('/usr/bin/pkill', ['-f', profile]);
});
