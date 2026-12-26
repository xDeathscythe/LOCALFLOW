// The part of `npm run test:shortcuts` that needs the system's own keyboard and mouse hooks. Windows runs the
// low-level hook watcher (backend/hotkey_watcher.py) and real side-button hooks; macOS replays key and mouse
// events through its event-tap helper (scripts/macos-input.swift) without posting them. Both are required on their system.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const run = (command, args) => { const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', windowsHide: true }); if (result.error) throw result.error; if (result.status) process.exit(result.status); };
if (process.platform === 'win32') {
  run(process.execPath, ['scripts/run-python.cjs', 'backend/hotkey_watcher.py', '--self-check']);
  run(process.execPath, ['scripts/run-python.cjs', 'tests/mouse-shortcut.test.py']);
  console.log('SHORTCUTS_SYSTEM_OK Windows hooks');
} else if (process.platform === 'darwin') {
  run(process.execPath, ['tests/macos-input.test.cjs']);
  run(process.execPath, ['tests/macos-mouse.test.cjs']);
  console.log('SHORTCUTS_SYSTEM_OK macOS event tap');
} else { console.log(`SHORTCUTS_SYSTEM_NOT_APPLICABLE: LocalFlow has no global shortcuts on ${process.platform}.`); }
