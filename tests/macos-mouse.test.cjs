// Mouse side buttons as shortcuts on macOS, the counterpart of tests/mouse-shortcut.test.py on Windows: replayed
// through the event-tap helper, never posted to the system, no microphone and no privacy permission.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
if (process.platform !== 'darwin') { console.log('MACOS_MOUSE_SKIPPED: macOS only; Windows runs tests/mouse-shortcut.test.py'); process.exit(0); }
const helper = path.resolve(__dirname, '../runtime/tools/localflow-input'), source = path.resolve(__dirname, '../scripts/macos-input.swift');
if (!fs.existsSync(helper) || fs.statSync(helper).mtimeMs < fs.statSync(source).mtimeMs) { fs.mkdirSync(path.dirname(helper), { recursive: true }); const build = spawnSync('swiftc', ['-O', source, '-o', helper], { encoding: 'utf8' }); assert.equal(build.status, 0, build.stderr); }
const replay = (lines, config) => { const result = spawnSync(helper, ['--replay'], { input: `${lines.join('\n')}\n`, encoding: 'utf8', env: { ...process.env, LOCALFLOW_SHORTCUTS_JSON: JSON.stringify(config), LOCALFLOW_SHORTCUT_CAPTURE: '0' } }); assert.equal(result.status, 0, result.stderr); const output = result.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line)); return { events: output.filter(value => value.type === 'hotkey').map(value => `${value.event} ${value.action}`), passed: output.filter(value => value.type === 'replayed').map(value => value.passed) }; };
const back = { dictation: { keys: [5], label: 'Mouse Back' } };
assert.deepEqual(replay(['mouse down 3', 'wait 0.1', 'mouse up 3', 'wait 0.1'], back), { events: ['pressed dictation', 'released dictation'], passed: [false, false] }, 'Mouse Back starts and ends dictation and does not reach the app below');
assert.deepEqual(replay(['mouse down 4', 'mouse up 4', 'mouse down 2', 'mouse up 2'], back), { events: [], passed: [true, true, true, true] }, 'Other buttons pass through');
assert.deepEqual(replay(['mouse down 4', 'wait 0.1', 'mouse up 4', 'wait 0.1'], { dictation: { keys: [6], label: 'Mouse Forward' } }).events, ['pressed dictation', 'released dictation']);
console.log('MACOS_MOUSE_OK side buttons start and end shortcuts, other buttons pass');
