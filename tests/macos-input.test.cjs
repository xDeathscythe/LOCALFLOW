// Replays key events through the macOS keyboard helper without posting them to the system.
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { readShortcuts } = require('../host/shortcuts.cjs');
if (process.platform !== 'darwin') { console.log('MACOS_INPUT_SKIPPED'); process.exit(0); }
const helper = path.resolve('runtime/tools/localflow-input');
require('node:fs').mkdirSync(path.dirname(helper), { recursive: true });
const build = spawnSync('swiftc', ['-O', path.resolve('scripts/macos-input.swift'), '-o', helper], { encoding: 'utf8' });
assert.equal(build.status, 0, build.stderr);
const shortcuts = readShortcuts('/nonexistent');
const CTRL = 0x01, OPTION = 0x20, SHIFT = 0x02;
const ctrl = (flags = CTRL) => `flags 59 ${flags}`, option = flags => `flags 58 ${flags}`;
function replay(lines, config = shortcuts) {
  const result = spawnSync(helper, ['--replay'], { input: lines.join('\n') + '\n', encoding: 'utf8', env: { ...process.env, LOCALFLOW_SHORTCUTS_JSON: JSON.stringify(config), LOCALFLOW_SHORTCUT_CAPTURE: '0' } });
  assert.equal(result.status, 0, result.stderr);
  const output = result.stdout.trim().split('\n').map(line => JSON.parse(line));
  return { events: output.filter(value => value.type === 'hotkey').map(value => `${value.event} ${value.action}`), passed: output.filter(value => value.type === 'replayed' && !value.line.startsWith('flags')).map(value => value.passed) };
}
// Ctrl + Option is Niwa's default and the start of Ctrl + Option + N.
assert.deepEqual(replay([ctrl(), option(CTRL | OPTION), 'down 45', 'down 45', 'up 45', 'wait 0.3', option(CTRL), ctrl(0), 'wait 0.3']), { events: ['pressed quick-note', 'released quick-note'], passed: [false, false, false] });
assert.deepEqual(replay([ctrl(), option(CTRL | OPTION), 'wait 0.3', option(CTRL), ctrl(0)]).events, ['pressed niwa-agent', 'released niwa-agent']);
assert.deepEqual(replay([ctrl(), option(CTRL | OPTION), option(CTRL), ctrl(0), 'wait 0.3']).events, ['pressed niwa-agent', 'released niwa-agent'], 'A quick tap is not lost.');
assert.deepEqual(replay(['down 45', 'up 45', option(OPTION), 'down 45', 'up 45', option(0)]), { events: [], passed: [true, true, true, true] }, 'N and Option + N still type.');
assert.deepEqual(replay([ctrl(), `flags 56 ${CTRL | SHIFT}`, `flags 56 ${CTRL}`, ctrl(0)]).events, ['pressed dictation', 'released dictation']);
const modifiers = [ctrl(), `flags 56 ${CTRL | SHIFT}`];
assert.deepEqual(replay([...modifiers, 'held', 'held']).events, ['pressed dictation'], 'Remapped chords can be absent from Quartz state');
const chord = [...modifiers, 'held 59 56'];
assert.deepEqual(replay([...chord, 'held 59 56', 'held 59 56']).events, ['pressed dictation']);
for (const held of ['held 59', 'held 56', 'held']) {
  assert.deepEqual(replay([...chord, held]).events, ['pressed dictation', 'released dictation']);
  assert.deepEqual(replay([...chord, held, 'flags 56 1', ctrl(0), ...chord, 'held']).events,
    ['pressed dictation', 'released dictation', 'pressed dictation', 'released dictation']);
}
assert.deepEqual(replay([...chord, 'flags 60 7', 'held 59 60']).events, ['pressed dictation'], 'Right Shift is still held');
// Without a longer shortcut there is nothing to wait for.
const { 'quick-note': _, ...short } = shortcuts;
assert.deepEqual(replay([ctrl(), option(CTRL | OPTION), option(CTRL), ctrl(0)], short).events, ['pressed niwa-agent', 'released niwa-agent']);
// Cmd + Shift + K opens the command search; the app below never gets the K. Turned off, K types again.
const CMD = 0x08, cmd = flags => `flags 55 ${flags}`;
assert.deepEqual(replay([cmd(CMD), `flags 56 ${CMD | SHIFT}`, 'down 40', 'up 40', `flags 56 ${CMD}`, cmd(0)]), { events: ['pressed command-search', 'released command-search'], passed: [false, false] });
assert.deepEqual(replay([cmd(CMD), `flags 56 ${CMD | SHIFT}`, 'down 40', 'up 40', `flags 56 ${CMD}`, cmd(0)], { ...shortcuts, 'command-search': false }), { events: [], passed: [true, true] });
console.log('MACOS_INPUT_OK quick note and command search chords, Niwa prefix, tap, letter swallowing, dictation, shortcut off');
// A stale grant may pass preflight while the actual tap fails. Never post to the screen.
const access = spawnSync(helper, ['--replay'], {
  input: 'access 1 1 0 1\npaste first\naccess 1 0 1 1\npaste second\naccess 0 1 0 1\npaste third\n', encoding: 'utf8',
});
assert.equal(access.status, 0, access.stderr);
const replies = access.stdout.trim().split('\n').map(line => JSON.parse(line));
assert.deepEqual(replies.filter(row => row.access).map(row => row.access), [
  { listen: 'refused', post: 'ready' }, { listen: 'ready', post: 'refused' }, { listen: 'blocked', post: 'ready' },
]);
assert.deepEqual(replies.filter(row => row.type === 'paste-result').map(row => [row.id, row.ok]), [
  ['first', true], ['second', false], ['third', true],
]);
console.log('MACOS_PASTE_OK independent tap and paste permissions');
