// Drives a built macOS shell with its own profile: node tests/native-quick-note-macos.cjs [shell] [--full-screen] [--keyboard].
// Another small app is active meanwhile and receives the keys that the note must not get, so no key reaches other apps.
// The shortcut comes from a stand-in for the keyboard helper; --keyboard uses the real helper and real key events.
// This takes the screen for a few seconds, so the test first waits until nobody is using the computer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const root = path.resolve('.'), directory = fs.mkdtempSync(path.join(root, 'runtime/native-check-')), profile = path.join(directory, 'profile'), appRoot = path.join(directory, 'app');
fs.mkdirSync(profile); fs.mkdirSync(path.join(appRoot, 'runtime/tools'), { recursive: true });
for (const entry of ['desktop', 'host', 'backend', 'assets', 'node_modules', 'extensions', 'package.json']) fs.symlinkSync(path.join(root, entry), path.join(appRoot, entry));
// A release shell uses only the bundled Node (npm run runtime:native).
if (fs.existsSync(path.join(root, 'runtime/node'))) fs.symlinkSync(path.join(root, 'runtime/node'), path.join(appRoot, 'runtime/node'));
const keys = path.join(directory, 'keys.jsonl'); fs.writeFileSync(keys, '');
const keyboard = process.argv.includes('--keyboard'), helper = path.join(appRoot, 'runtime/tools/localflow-input');
if (keyboard) fs.copyFileSync(path.join(root, 'runtime/tools/localflow-input'), helper);
else fs.writeFileSync(helper, `#!/bin/sh\necho '{"type":"ready"}'\nexec tail -n 0 -f '${keys}'\n`, { mode: 0o755 });
const tool = path.join(directory, 'windows'), targetApp = path.join(directory, 'target'), targetText = path.join(directory, 'target.txt');
for (const [source, output] of [['macos-windows', tool], ['macos-target', targetApp]]) execFileSync('swiftc', ['-Onone', path.join(root, `tests/${source}.swift`), '-o', output]);
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
let shell, target, logs = '';
function launch() {
  shell = spawn(path.resolve(process.argv.slice(2).find(value => !value.startsWith('--')) || 'src-tauri/target/debug/localflow-desktop'), [], {
    env: { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH}`, LOCALFLOW_APP_ROOT: appRoot, LOCALFLOW_USER_DATA: profile, LOCALFLOW_PACKAGED: '1', LOCALFLOW_TEST_NO_WARMUP: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [shell.stdout, shell.stderr]) stream.on('data', data => { logs += data; });
}
const global = (command, ...values) => execFileSync(tool, [command, String(target.pid), ...values]);
const received = () => fs.existsSync(targetText) ? fs.readFileSync(targetText, 'utf8').split('\n').slice(1).join('\n') : null;
const run = (...values) => execFileSync(tool, [values[0], String(shell.pid), ...values.slice(1)], { encoding: 'utf8' });
const report = () => JSON.parse(run('report'));
const note = state => state.windows.find(window => window.name === 'LocalFlow note');
async function until(check, message, limit = 20_000) {
  const end = Date.now() + limit;
  while (Date.now() < end) { const value = await check(); if (value) return value; await wait(20); }
  assert.fail(`${message}\n${JSON.stringify(report())}\n${logs.slice(-3000)}`);
}
const shortcut = () => { if (keyboard) { global('shortcut-global'); return; } for (const event of ['pressed', 'released']) fs.appendFileSync(keys, JSON.stringify({ type: 'hotkey', event, action: 'quick-note', hotkey: 'Ctrl + Option + N' }) + '\n'); };
const shot = name => execFileSync('screencapture', ['-x', '-o', `-l${note(report()).id}`, path.join(directory, `${name}.png`)]);
const pages = () => { const database = new DatabaseSync(path.join(profile, 'notes/workspace.sqlite'), { readOnly: true }); try { return database.prepare("SELECT * FROM sqlite_master WHERE type='table'").all().map(table => [table.name, database.prepare(`SELECT * FROM "${table.name}"`).all()]); } finally { database.close(); } };
const stored = text => JSON.stringify(pages()).includes(text);
(async () => {
  const idle = () => JSON.parse(execFileSync(tool, ['report', '0'], { encoding: 'utf8' })).idle;
  for (let tries = 0; idle() < 15; tries++) { if (tries > 40) { console.log('NATIVE_QUICK_NOTE_SKIPPED somebody is using the computer'); return; } await wait(1000); }
  launch();
  await until(() => note(report()), 'The note window is prepared after startup.');
  await wait(1200);
  assert.equal(note(report()).onscreen, false);
  run('key', '13', String(0x100000)); // Command + W closes the main window.
  await until(() => !report().windows.find(window => window.name === 'LocalFlow').onscreen, 'The main window closes.');
  await wait(300);
  target = spawn(targetApp, [targetText, process.argv.includes('--full-screen') ? 'full-screen' : 'window'], { stdio: 'ignore' });
  await until(() => received() !== null && report().frontmost === target.pid, 'The target app is active.');
  await wait(300);
  const before = target.pid, start = Date.now();
  shortcut();
  await until(() => { const state = report(); return note(state).onscreen && state.focused === 'LocalFlow note'; }, 'The shortcut opens the note with the keyboard in it.');
  const openMs = Date.now() - start;
  assert(note(report()).layer > 0, 'The note floats above ordinary windows.');
  assert.equal(report().frontmost, before, 'Opening the note does not activate LocalFlow.');
  global('type-global', 'Keys:'); await wait(150);
  run('type', ' Milk and bread 日本語'); run('type', '\nsecond line');
  await wait(500); shot('open'); execFileSync('screencapture', ['-x', '-m', path.join(directory, 'screen.png')]);
  global('key-global', '53'); await wait(60); global('type-global', 'after');
  await until(() => !note(report()).onscreen, 'Escape closes the note.', 3000);
  assert.equal(report().frontmost, before, 'The previous app stays active.');
  await until(() => received() === 'after', `The previous app gets the keyboard back at once, and only then: ${JSON.stringify(received())}`, 1000);
  assert(stored('Keys: Milk and bread 日本語') && stored('second line'), 'Closing saves the text at once.');

  // The same note continues, and editing commands work although another app owns the menu bar.
  shortcut(); await until(() => report().focused === 'LocalFlow note', 'The note opens again.'); await wait(100);
  run('key', '0', String(0x100000)); run('type', 'Replaced'); await wait(100);
  shortcut(); await until(() => !note(report()).onscreen, 'The shortcut closes the note.', 3000);
  await until(() => stored('"content":"Replaced"') || stored('Replaced'), 'Replaced text is stored.');
  // Closing and opening at once keeps the note open.
  shortcut(); await until(() => report().focused === 'LocalFlow note', 'The note opens a third time.'); await wait(300);
  shortcut(); await wait(80); shortcut(); await wait(700);
  assert(note(report()).onscreen, 'A reopened note is not hidden by the earlier closing.');
  run('type', ' again'); run('key', '53'); await until(() => !note(report()).onscreen, 'The note closes.', 3000);
  assert(stored('Replaced again'));
  assert(fs.existsSync(path.join(profile, 'quick-note.json')), 'The place of the note is kept.');
  console.log(JSON.stringify({ result: 'NATIVE_QUICK_NOTE_OK', openMs, directory }));
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { fs.writeFileSync(path.join(directory, 'host.log'), logs); target?.kill(); shell?.kill('SIGTERM'); spawnSync('/usr/bin/pkill', ['-f', directory]); });
