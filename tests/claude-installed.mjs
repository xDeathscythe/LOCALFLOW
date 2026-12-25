// Runs against a real Claude Code and the installed add-on. Nobody is signed in on a build machine, so a task must
// end with that reason; this proves that LocalFlow finds the program, starts it and reads its answer on this system.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import runtime from '../host/runtime-config.cjs';
import { createClaudeTasks } from '../host/claude-tasks.mjs';

const sdkFile = runtime.resolveClaudeSdk(), binary = runtime.resolveClaudeBinary();
assert(sdkFile, 'The add-on is not installed in this profile.');
assert(binary, 'Claude Code was not found.');
console.log('CLAUDE_BINARY', binary);
const { query } = await import(pathToFileURL(sdkFile).href);
assert.equal(typeof query, 'function');
const directory = mkdtempSync(join(tmpdir(), 'localflow-claude-'));
const tasks = createClaudeTasks({ directory, sdkFile, binary: runtime.resolveClaudeBinary, notify: () => {}, accessFor: () => 'read' });
const status = await tasks.refresh();
console.log('CLAUDE_STATUS', JSON.stringify(status));
if (!status.ready) {
  assert.match(status.message, /signed out/);
  const task = tasks.start({ text: 'Hello', chatId: 'chat', cwd: directory, access: 'read', model: 'claude-opus-5-6', effort: 'low' });
  for (let i = 0; i < 600 && tasks.read(task.id).status === 'running'; i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(tasks.read(task.id).status, 'failed'); assert.match(tasks.read(task.id).error, /signed out/);
}
await tasks.close();
console.log('CLAUDE_INSTALLED_OK');
