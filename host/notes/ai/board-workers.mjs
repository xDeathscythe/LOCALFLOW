import { spawn } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { taskEnvironment } from '../../claude-tasks.mjs';
import runtime from '../../runtime-config.cjs';

const programs = {
  claude: { label: 'Claude Code', check: ['auth', 'status', '--json'], args: ['-p', '--verbose', '--output-format', 'stream-json', '--permission-mode', 'acceptEdits', '--no-session-persistence'] },
  codex: { label: 'Codex CLI', check: ['login', 'status'], args: ['exec', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'workspace-write', '--json', '-'] },
  cursor: { label: 'Cursor Agent', check: ['status'], args: ['-p', '--output-format', 'stream-json'] },
};
const windows = process.platform === 'win32';

export function workingFolder(path) {
  try { if (isAbsolute(path) && statSync(path).isDirectory()) return realpathSync(path); } catch { /* Gone or inaccessible. */ }
  throw new Error('Choose an existing working folder on this computer.');
}

// No shell, even for npm installations. Only fixed flags go in argv. Never forward
// account details, command output or tool arguments to Notes.
function invoke(binary, args, env, { cwd, signal, input, progress } = {}) {
  signal?.throwIfAborted();
  const script = /\.c?js$/i.test(binary), checking = input === undefined;
  return new Promise((resolve, reject) => {
    const child = spawn(script ? process.execPath : binary, script ? [binary, ...args] : args,
      { cwd, env, shell: false, windowsHide: true, detached: !windows });
    let status = '', diagnostic = '', buffer = '', result = '', failed = false, failure;
    function stop(message) {
      if (failure) return;
      failure = new Error(message);
      if (!child.pid) return;
      if (windows) {
        const kill = spawn(join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
        kill.on('error', () => child.kill()).on('close', code => { if (code) child.kill(); });
      } else {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
      }
    }
    const abort = () => stop('Stopped.');
    const timer = setTimeout(() => stop('The command took too long. Try again.'), checking ? 20_000 : 30 * 60_000);
    signal?.addEventListener('abort', abort, { once: true });
    function event(line) {
      let data;
      try { data = JSON.parse(line); } catch { return; }
      if (!data || typeof data !== 'object') return;
      if (data.type === 'result') { result = data.result; failed ||= Boolean(data.is_error); }
      if (data.type === 'item.completed' && data.item?.type === 'agent_message') result = data.item.text;
      if (data.type === 'turn.failed') failed = true;
      if (['item.started', 'tool_call', 'assistant', 'system', 'turn.started'].includes(data.type)) progress(data.type);
    }
    child.on('error', () => stop('The command could not start. Check its installation.'));
    child.stderr.setEncoding('utf8').on('data', text => { if (checking && diagnostic.length < 65536) diagnostic += text; });
    child.stdout.setEncoding('utf8').on('data', text => {
      if (checking) { if (status.length < 65536) status += text; return; }
      const lines = (buffer + text).split('\n'); buffer = lines.pop();
      if (buffer.length > 8_000_000) { buffer = ''; stop('The command returned too much data.'); }
      for (const line of lines) event(line);
    });
    child.on('close', code => {
      clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (failure) return reject(failure);
      if (checking) return resolve(code === 0 ? stripVTControlCharacters(args[0] === 'auth' ? status : status + '\n' + diagnostic) : '');
      if (buffer) event(buffer);
      if (code !== 0 || failed) return reject(new Error('The task failed. Check the agent’s sign-in and folder permissions.'));
      if (typeof result !== 'string' || !result.trim()) return reject(new Error('The agent finished without returning an answer.'));
      resolve(result.trim().slice(0, 20_000));
    });
    child.stdin.on('error', () => {}).end(input);
  });
}

export function createBoardWorkers({ find = runtime.resolveBoardBinary, environment = taskEnvironment } = {}) {
  async function ready(id, signal) {
    if (!Object.hasOwn(programs, id)) throw new Error('Choose a supported board worker.');
    const { label, check } = programs[id], binary = find(id);
    if (!binary) throw new Error(`${label} is not installed on this computer.`);
    const env = await environment(), status = await invoke(binary, check, env, { signal });
    let signedIn = false;
    if (id === 'claude') {
      try { signedIn = JSON.parse(status).loggedIn === true; } catch { /* Unknown is unavailable. */ }
    } else signedIn = /\b(?:logged in|signed in|authenticated as)\b/i.test(status) && !/\b(?:not|never|unauthenticated)\b|signed out|logged out/i.test(status);
    if (!signedIn) throw new Error(`Sign in to ${label} on this computer and check again.`);
    return { binary, env };
  }
  return {
    ready,
    list: () => Promise.all(Object.entries(programs).map(async ([id, { label }]) => {
      try { await ready(id); return { id, label }; } catch (error) { return { id, label, error: error.message }; }
    })),
    async run({ id, folder, input, signal, step }) {
      const { binary, env } = await ready(id, signal), { label, args } = programs[id];
      const cwd = workingFolder(folder);
      if (cwd !== folder) throw new Error('The working folder changed. Choose it again.');
      let last;
      const update = (title, status = 'running') => {
        if (last === title) return;
        last = title; step({ id, name: id, title: `${label} · ${title}`, status });
      };
      update('Starting');
      try {
        const text = await invoke(binary, args, env, { cwd, input, signal, progress: type => update(type === 'assistant' ? 'Writing' : 'Working') });
        update('Finished', 'completed');
        return { text, sources: [] };
      } catch (error) { update(signal.aborted ? 'Stopped' : 'Failed', 'failed'); throw error; }
    },
  };
}
