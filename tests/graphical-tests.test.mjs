// The rule that keeps window tests out of pushes without a graphical change.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decide, isGraphical, onlyVersion } from '../scripts/graphical-tests.mjs';

for (const file of ['src/components/NotesPage.tsx', 'src/styles/notes.css', 'public/edge.html', 'src-tauri/src/quick_note.rs', 'src-tauri/tauri.conf.json', 'tests/native-edge.cjs', 'note.html']) assert(isGraphical(file), file);
for (const file of ['host/notes-store.mjs', 'backend/worker.py', 'README.md', 'AGENTS.md', 'docs/x.md', 'tests/notes-databases.test.mjs', 'src/lib/notes.ts', 'src/types.ts', '.github/workflows/platforms.yml', 'src-tauri/src/bridge.rs', 'package.json']) assert(!isGraphical(file), file);
const bump = '--- a/src-tauri/tauri.conf.json\n+++ b/src-tauri/tauri.conf.json\n@@ -4 +4 @@\n-  "version": "0.3.23",\n+  "version": "0.3.24",';
assert(onlyVersion(bump)); assert(!onlyVersion(bump + '\n+  "width": 900,'));
assert.equal(decide(['src-tauri/tauri.conf.json', 'CHANGELOG.md'], () => bump).graphical, false, 'A version number is not a graphical change.');
assert.equal(decide(['host/notes-store.mjs', 'src/App.tsx']).graphical, true);

// The command itself, in a small repository with a pushed branch.
const script = path.resolve('scripts/graphical-tests.mjs'), directory = fs.mkdtempSync(path.join(os.tmpdir(), 'localflow-graphical-')), work = path.join(directory, 'work');
const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: work, stdio: 'pipe' });
const environment = { ...process.env }; for (const name of ['LOCALFLOW_GRAPHICAL', 'LOCALFLOW_GRAPHICAL_BASE', 'GITHUB_OUTPUT']) delete environment[name];
const run = (...args) => execFileSync(process.execPath, [script, ...args], { cwd: work, env: environment, encoding: 'utf8', stdio: 'pipe' });
const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true }); fs.writeFileSync(path.join(work, file), text); };
const commit = (file, text) => { write(file, text); git('add', '-A'); git('commit', '-qm', file); };
try {
  fs.mkdirSync(work); execFileSync('git', ['init', '-q', '--bare', path.join(directory, 'remote.git')]);
  git('init', '-q', '-b', 'main'); write('window-test.mjs', "console.log('WINDOW_OPENED', ...process.argv.slice(2));"); commit('host/a.mjs', '1');
  git('remote', 'add', 'origin', path.join(directory, 'remote.git')); git('push', '-qu', 'origin', 'main');
  commit('host/a.mjs', '2');
  assert.equal(run('--check').trim(), 'false'); assert.match(run('--run', 'window-test.mjs'), /GRAPHICAL_TEST_SKIPPED/);
  assert.match(run('--run', 'window-test.mjs', '--glass', '--force'), /WINDOW_OPENED --glass\n$/, 'The manual way runs it, without passing --force on.');
  commit('src/components/Page.tsx', '1'); commit('docs/a.md', '1');
  assert.equal(run('--check').trim(), 'true', 'Every commit of the push counts, not only the last one.'); assert.match(run('--run', 'window-test.mjs', '--glass'), /WINDOW_OPENED --glass/);
  git('push', '-q'); commit('README.md', '1'); assert.equal(run('--check').trim(), 'false', 'The next push without graphical changes skips them.');
  write('src/styles/new.css', 'a{}'); assert.match(run('--run', 'window-test.mjs'), /WINDOW_OPENED/, 'Changes that are not committed yet count locally.');
} finally { fs.rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
console.log('GRAPHICAL_TESTS_RULE_OK');
