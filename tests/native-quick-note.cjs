// The floating note on Windows: focus, real keys, saving, focus return, glass and region. Used by native-desktop.test.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

module.exports = async function checkQuickNote(page, browser, pid, directory) {
  const call = (method, value) => page.evaluate(({ method, value }) => window.__TAURI__.core.invoke('native_call', { method, args: [value] }), { method, value });
  const script = (...values) => ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('tests/native-note-window.ps1'), '-NativeProcessId', String(pid), ...values];
  const run = (...values) => { const result = spawnSync('powershell.exe', script(...values), { windowsHide: true, encoding: 'utf8' }); assert.equal(result.status, 0, result.stderr || result.stdout); return result.stdout.trim(); };
  const state = () => JSON.parse(run('-Action', 'state'));
  const keys = value => run('-Action', 'keys', '-Keys', value);
  const wait = milliseconds => page.waitForTimeout(milliseconds);
  const until = async (check, message, limit = 15_000) => { const end = Date.now() + limit; for (;;) { const value = await check(); if (value) return value; if (Date.now() > end) assert.fail(`${message}: ${JSON.stringify(state())}`); await wait(50); } };
  const contents = () => page.evaluate(async () => { const { items } = await window.localflow.notesList(); return Promise.all(items.filter(item => item.kind === 'note').map(async item => (await window.localflow.notesRead(item.id)).content)); });
  const textPath = path.join(directory, 'target.txt');
  const target = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('tests/native-note-target.ps1'), '-TextPath', textPath], { windowsHide: true, stdio: 'ignore' });
  try {
    await until(() => browser.contexts().flatMap(context => context.pages()).find(view => view.url().endsWith('/note.html')), 'The note is loaded after startup');
    await call('window-hide');
    await until(() => fs.existsSync(textPath), 'The other app starts'); await wait(500);
    assert.equal(state().visible, false);

    await call('quick-note-toggle'); await wait(700);
    const opened = state();
    assert(opened.visible && opened.topmost && opened.focused, 'The note opens above the other app with the keyboard: ' + JSON.stringify(opened));
    assert(opened.region && opened.region[0] > 0 && opened.region[2] < opened.width, 'The glass is cut to the note: ' + JSON.stringify(opened));
    keys('Note from Windows');
    for (const theme of ['dark', 'light', 'static-black', 'static-white']) {
      await call('set-appearance', theme); await wait(350); run('-Action', 'shot', '-ImagePath', path.join(directory, `note-${theme}.png`));
      assert.equal(Boolean(state().region), !theme.startsWith('static'), `${theme}: only the glass themes need a region`);
    }
    await call('set-appearance', 'dark'); await wait(200);
    keys('{ESC}'); await wait(500);
    const closed = state();
    assert.equal(closed.visible, false, 'Escape closes the note'); assert.equal(closed.foreground, 'Note target', 'The keyboard returns to the other app');
    keys('after'); await until(() => fs.readFileSync(textPath, 'utf8') === 'ready\nafter', 'Keys go to the other app again: ' + JSON.stringify(fs.readFileSync(textPath, 'utf8')));
    assert.deepEqual(await contents(), ['Note from Windows']);

    for (const name of ['opening', 'closing']) {
      const frames = spawn('powershell.exe', script('-Action', 'frames', '-ImagePath', path.join(directory, `note-${name}.png`)), { windowsHide: true });
      await new Promise(resolve => frames.stdout.once('data', resolve)); await call('quick-note-toggle');
      await new Promise(resolve => frames.once('exit', resolve)); await wait(300);
    }
    assert.equal(state().visible, false, 'The shortcut closes a note that has the keyboard');
    console.log('NATIVE_QUICK_NOTE_OK topmost, focus and its return, real keys, normal store, region per theme');
  } finally { spawnSync('taskkill.exe', ['/PID', String(target.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); }
};
