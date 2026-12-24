import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { readJsonFile, writeJsonFile } from './niwa/host/niwa-store.mjs';

// Background tasks for Claude, run by the Claude Code binary the user installed and signed in to.
// LocalFlow never reads or passes on its credentials: the binary uses its own login.
export const CLAUDE_MODELS = [{
  model: 'claude-opus-5-6', displayName: 'Claude Opus 5.6', defaultReasoningEffort: 'high',
  supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'].map(reasoningEffort => ({ reasoningEffort })),
}];
const ACCESS = ['read', 'workspace', 'full'];
const MAX_RUNNING = 4, MAX_ENTRIES = 300, MAX_TASKS = 100, MAX_OUTPUT = 4000;
const READ_TOOLS = ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'AskUserQuestion'];
// Windows without Git Bash runs commands with PowerShell; with it Claude can have both.
const SHELLS = ['Bash', 'PowerShell'];
const WORKSPACE_TOOLS = [...READ_TOOLS, 'Edit', 'Write', 'NotebookEdit', 'Agent', 'TaskCreate', 'TaskGet', 'TaskList', 'TaskUpdate', 'TaskStop', 'TodoWrite'];
const INSTRUCTIONS = 'You are running as a background task inside LocalFlow, a desktop app. The user is doing other things and sees your final message as the result, so make it complete and concise, in the language of the request. If the project has a CLAUDE.md or AGENTS.md that is not already in your context, read it before changing files.';

export const lowerAccess = (left, right) => ACCESS[Math.min(ACCESS.indexOf(left), ACCESS.indexOf(right))];

// Maps LocalFlow's access setting to Claude's permissions. Everything these options do not approve reaches canUseTool.
export function permissionOptions(access, platform = process.platform) {
  if (access === 'full') return { permissionMode: 'bypassPermissions', allowDangerouslySkipPermissions: true };
  // Settings files can hold allow rules, hooks and MCP servers that would add access, so restricted runs skip them.
  const isolated = { settingSources: [], strictMcpConfig: true };
  if (access === 'read') return { ...isolated, permissionMode: 'default', tools: READ_TOOLS, settings: { autoMemoryEnabled: false } };
  // As with Codex's workspace sandbox: edits in the project and sandboxed commands run, the rest asks. Native Windows has no sandbox, so there every command asks.
  const sandbox = platform === 'win32' ? { enabled: false } : { enabled: true, failIfUnavailable: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: true };
  return { ...isolated, permissionMode: 'acceptEdits', tools: [...WORKSPACE_TOOLS, ...(platform === 'win32' ? SHELLS : ['Bash'])], settings: { autoMemoryEnabled: false }, sandbox };
}

const clip = (text, length = MAX_OUTPUT) => text.length > length ? `${text.slice(0, length)}\n… ${text.length - length} more characters` : text;
const oneLine = (text, length = 120) => { const line = String(text || '').replace(/\s+/g, ' ').trim(); return line.length > length ? `${Array.from(line).slice(0, length - 1).join('')}…` : line; };

const inProject = (file, cwd) => file && cwd && file.startsWith(cwd) && /[\\/]/.test(file[cwd.length]) ? file.slice(cwd.length + 1) : file;
function describeTool(name, input = {}, cwd = '') {
  if (SHELLS.includes(name)) return oneLine(input.description || input.command);
  return oneLine([name, inProject(input.file_path || input.notebook_path, cwd) || input.pattern || input.query || input.url || input.description || input.subject].filter(Boolean).join(' · '));
}
function toolDetail(name, input = {}) {
  if (SHELLS.includes(name)) return input.command || '';
  if (name === 'Edit') return `${input.file_path}\n${String(input.old_string ?? '').split('\n').map(line => `- ${line}`).join('\n')}\n${String(input.new_string ?? '').split('\n').map(line => `+ ${line}`).join('\n')}`;
  if (name === 'Write') return `${input.file_path}\n${input.content ?? ''}`;
  return JSON.stringify(input, null, 2);
}
const resultText = content => typeof content === 'string' ? content : (content || []).map(item => item.type === 'text' ? item.text : `[${item.type}]`).join('\n');

// The host's own environment carries LocalFlow's Python, cache, Codex and .env values. Claude gets the user's.
const PASSED = ['HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TMPDIR', 'SSH_AUTH_SOCK', 'CLAUDE_CONFIG_DIR', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS',
  'SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432',
  'ALLUSERSPROFILE', 'PUBLIC', 'TEMP', 'TMP', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS', 'PSModulePath', 'CLAUDE_CODE_GIT_BASH_PATH'];
const passedEnvironment = () => Object.fromEntries(PASSED.filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
const run = (command, args, options) => new Promise(resolve => {
  const child = execFile(command, args, { windowsHide: true, maxBuffer: 1024 * 1024, killSignal: 'SIGKILL', ...options }, (error, stdout) => resolve({ error, stdout: String(stdout || '') }));
  child.stdin?.end();
});
let shellPath;
export function taskEnvironment() {
  shellPath ||= (async () => {
    if (process.platform === 'win32') return process.env.PATH || '';
    const { stdout } = await run(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "\\n__LOCALFLOW_PATH__%s\\n" "$PATH"'], { env: passedEnvironment(), cwd: homedir(), timeout: 8000 });
    return stdout.match(/__LOCALFLOW_PATH__(.+)/)?.[1] || [join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');
  })();
  return shellPath.then(PATH => ({ ...passedEnvironment(), PATH }));
}

async function inspectClaude(binary) {
  if (!binary) return { ready: false, message: 'Claude Code is not installed on this computer. Install it from claude.com/claude-code, run “claude” in Terminal to sign in, then check again.' };
  const { error, stdout } = await run(binary, ['auth', 'status', '--json'], { env: await taskEnvironment(), timeout: 20_000 });
  let signedIn;
  // Only the sign-in flag is used; the account details in this output are dropped here.
  try { signedIn = JSON.parse(stdout).loggedIn === true; } catch { return { ready: false, message: `Claude Code did not report its sign-in status${error?.killed ? ' in time' : ''}. Run “claude” in Terminal to check it, then check again.` }; }
  return signedIn ? { ready: true, message: '' } : { ready: false, message: 'Claude Code is signed out. Run “claude auth login” in Terminal, then check again.' };
}

/**
 * @param accessFor returns the current access setting of the task's chat, or undefined when the chat is gone
 * @param notify receives { type: 'claude-task', task, entries? } and { type: 'claude-status', status }
 * @param attention is called when a task waits for the user or ends
 */
export function createClaudeTasks({ directory, sdkFile, binary, notify, accessFor, attention = () => {}, loadSdk = () => import(pathToFileURL(sdkFile).href), inspect = inspectClaude, onError = () => {} }) {
  const folder = join(directory, 'claude-tasks');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const tasks = new Map(), live = new Map(), saving = new Map();
  let status = { ready: false, checking: true, message: '' }, checking, closed = false;
  const file = id => join(folder, `${id}.json`);
  const save = task => {
    clearTimeout(saving.get(task.id)); saving.delete(task.id);
    try { writeJsonFile(file(task.id), task); } catch (error) { onError(new Error(`Could not save the Claude task: ${error.message}`)); }
  };
  const saveSoon = task => { if (!saving.has(task.id)) saving.set(task.id, setTimeout(() => save(task), 400)); };
  for (const name of readdirSync(folder).filter(name => name.endsWith('.json'))) {
    try {
      const task = readJsonFile(join(folder, name));
      // A quit or crash ends the process. The Claude session stays on disk and a follow-up resumes it.
      if (task.status === 'running') { task.status = 'interrupted'; for (const entry of task.entries) if (['running', 'queued'].includes(entry.status)) entry.status = 'stopped'; save(task); }
      tasks.set(task.id, task);
    } catch (error) { onError(new Error(`Could not read a saved Claude task: ${error.message}`)); }
  }
  const newest = () => [...tasks.values()].sort((left, right) => right.updatedAt - left.updatedAt);
  const prune = () => { for (const task of newest().filter(task => !live.has(task.id)).slice(MAX_TASKS)) { tasks.delete(task.id); rmSync(file(task.id), { force: true }); } };

  const summary = task => {
    const { entries, ...rest } = task;
    const approvals = [...(live.get(task.id)?.approvals.values() || [])].map(({ finish, ...approval }) => approval);
    const last = entries.at(-1);
    return { ...rest, approvals, activity: last?.role === 'user' ? '' : oneLine(last?.title || last?.text) };
  };
  const publish = task => { const run = live.get(task.id); const entries = run ? [...run.dirty] : []; run?.dirty.clear(); if (run) { clearTimeout(run.timer); run.timer = null; } notify({ type: 'claude-task', task: summary(task), entries }); };
  const touch = (task, entry) => {
    task.updatedAt = Date.now(); saveSoon(task);
    const run = live.get(task.id);
    if (!run) return;
    if (entry) run.dirty.add(entry);
    run.timer ||= setTimeout(() => publish(task), 80);
  };
  const addEntry = (task, entry) => {
    const value = { id: randomUUID(), timestamp: Date.now(), ...entry };
    task.entries.push(value);
    if (task.entries.length > MAX_ENTRIES) task.entries.splice(0, task.entries.length - MAX_ENTRIES);
    touch(task, value); return value;
  };

  const refresh = () => checking ||= (async () => {
    try { status = await inspect(binary()); } catch (error) { status = { ready: false, message: `Claude Code could not be checked: ${error.message}` }; }
    notify({ type: 'claude-status', status }); return status;
  })().finally(() => { checking = null; });

  // Waits for the user for as long as the task runs. Stopping the task or losing Claude declines the request.
  const askUser = (task, run, request, signal) => new Promise(resolve => {
    const id = randomUUID();
    const finish = answer => { if (!run.approvals.delete(id)) return; signal?.removeEventListener('abort', decline); publish(task); resolve(answer); };
    const decline = () => finish(false);
    if (run.stopping || signal?.aborted) return resolve(false);
    signal?.addEventListener('abort', decline, { once: true });
    run.approvals.set(id, { id, ...request, finish });
    publish(task); attention({ kind: 'approval', task: summary(task) });
  });
  const canUseTool = (task, run) => async (name, input, { signal, title, decisionReason } = {}) => {
    if (name === 'AskUserQuestion') {
      const questions = (input.questions || []).map((question, index) => ({ id: String(index), header: question.header, question: question.question, options: question.options }));
      const answers = await askUser(task, run, { title: 'Claude needs your input', questions }, signal);
      if (!answers || typeof answers !== 'object') return { behavior: 'deny', message: 'The user did not answer. Continue with your best judgement or finish with the open question.' };
      return { behavior: 'allow', updatedInput: { ...input, answers: Object.fromEntries(questions.map(question => [question.question, (answers[question.id]?.answers || []).join(', ')])) } };
    }
    // Codex searches the web in every access mode as well.
    if (name === 'WebSearch') return { behavior: 'allow', updatedInput: input };
    if (task.access === 'read' && !READ_TOOLS.includes(name)) return { behavior: 'deny', message: 'This LocalFlow chat has read-only access.' };
    const heading = name === 'SandboxNetworkAccess' ? `Claude wants network access to ${input.host}` : input.dangerouslyDisableSandbox ? 'Claude wants to run a command outside the sandbox' : title || `Claude wants to use ${name}`;
    const allowed = await askUser(task, run, { title: heading, detail: [name === 'SandboxNetworkAccess' ? 'A command in the sandbox asked for this host.' : toolDetail(name, input), decisionReason].filter(Boolean).join('\n\n') }, signal);
    return allowed === true ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'The user declined this action.' };
  };

  const receive = (task, run, message) => {
    // Until Claude has answered there may be no saved session to resume.
    if (message.type === 'assistant') task.resumable = true;
    // Subagents report to Claude; the task shows the Agent call and its result.
    if (message.parent_tool_use_id) return;
    if (message.type === 'stream_event') {
      const event = message.event;
      if (event.type === 'content_block_start' && event.content_block.type === 'text') run.text = null;
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        run.text ||= addEntry(task, { role: 'assistant', text: '', status: 'running' });
        run.text.text += event.delta.text; touch(task, run.text);
      }
    }
    if (message.type === 'assistant') {
      if (message.error === 'authentication_failed') void refresh();
      for (const block of message.message.content) {
        if (block.type === 'text' && block.text.trim()) {
          const entry = run.text || addEntry(task, { role: 'assistant' });
          Object.assign(entry, { text: block.text, status: 'completed' }); run.text = null; touch(task, entry);
        }
        if (block.type === 'tool_use') addEntry(task, { id: block.id, role: 'tool', title: describeTool(block.name, block.input, task.cwd) || block.name, text: clip(toolDetail(block.name, block.input)), status: 'running' });
      }
    }
    if (message.type === 'user' && Array.isArray(message.message.content)) for (const block of message.message.content) {
      const entry = block.type === 'tool_result' && task.entries.find(entry => entry.id === block.tool_use_id);
      if (!entry) continue;
      entry.status = block.is_error ? 'failed' : 'completed';
      const output = resultText(block.content);
      if (output) entry.text = clip(`${entry.text}\n\n${output}`, MAX_OUTPUT * 2);
      touch(task, entry);
    }
    if (message.type === 'result') run.result = message;
  };

  const settle = (task, run, status, error = '') => {
    if (live.get(task.id) !== run) return;
    for (const approval of [...run.approvals.values()]) approval.finish(false);
    const queued = task.entries.filter(entry => entry.status === 'queued');
    for (const entry of task.entries) if (entry.status === 'running') { entry.status = status === 'done' ? 'completed' : 'stopped'; run.dirty.add(entry); }
    task.error = error; task.updatedAt = Date.now();
    if (status === 'done' && queued.length && !closed) {
      for (const entry of queued) { entry.status = undefined; run.dirty.add(entry); }
      publish(task); return void execute(task, queued.map(entry => entry.text).join('\n\n'));
    }
    for (const entry of queued) { entry.status = 'not sent'; run.dirty.add(entry); }
    task.status = status; task.completedAt = Date.now();
    clearTimeout(run.timer); run.timer = null;
    const entries = [...run.dirty];
    live.delete(task.id); save(task); prune(); run.finish();
    if (closed) return;
    notify({ type: 'claude-task', task: summary(task), entries });
    if (status !== 'stopped') attention({ kind: status, task: summary(task) });
  };

  async function execute(task, text) {
    const run = { approvals: new Map(), dirty: new Set(), timer: null, text: null, stopping: false, query: null };
    run.finished = new Promise(resolve => { run.finish = resolve; });
    live.set(task.id, run);
    // Each turn takes the chat's current setting; a chat that no longer exists keeps the task's last one.
    task.access = accessFor(task.chatId) || task.access;
    Object.assign(task, { status: 'running', error: '', result: '', startedAt: Date.now(), completedAt: undefined, updatedAt: Date.now() });
    save(task); publish(task);
    let failure = '';
    try {
      if (!existsSync(task.cwd)) throw new Error(`The project folder is missing: ${task.cwd}`);
      const current = await refresh();
      if (!current.ready) throw new Error(current.message);
      const [sdk, env] = await Promise.all([loadSdk(), taskEnvironment()]);
      if (run.stopping || closed) return settle(task, run, closed ? 'interrupted' : 'stopped');
      if (!task.resumable) task.sessionId = randomUUID();
      run.query = sdk.query({ prompt: text, options: {
        ...permissionOptions(task.access), canUseTool: canUseTool(task, run), settingsDelivery: 'initialize',
        pathToClaudeCodeExecutable: binary(), cwd: task.cwd, env, model: task.model, effort: task.effort,
        ...(task.resumable ? { resume: task.sessionId } : { sessionId: task.sessionId }),
        systemPrompt: { type: 'preset', preset: 'claude_code', append: INSTRUCTIONS }, includePartialMessages: true,
      } });
      for await (const message of run.query) receive(task, run, message);
    } catch (error) { failure = error.message || String(error); }
    clearTimeout(run.kill);
    const result = run.result;
    if (closed) return settle(task, run, 'interrupted');
    if (run.stopping) return settle(task, run, 'stopped');
    if (result?.subtype === 'success' && !result.is_error) { task.result = result.result; return settle(task, run, 'done'); }
    settle(task, run, 'failed', result?.errors?.join('\n') || result?.result || failure || 'Claude ended without a result.');
  }

  const find = id => { const task = tasks.get(id); if (!task) throw new Error('Claude task not found.'); return task; };
  const checkText = text => { if (typeof text !== 'string' || !text.trim() || text.length > 100_000) throw new Error('Enter a message of 1–100000 characters.'); return text.trim(); };
  const checkCapacity = () => { if (closed) throw new Error('LocalFlow is closing.'); if (live.size >= MAX_RUNNING) throw new Error(`${MAX_RUNNING} Claude tasks are already running. Stop one or wait for a result.`); };
  void refresh();
  return {
    status: () => status, refresh,
    list: () => newest().map(summary),
    read: id => { const task = find(id); return { ...summary(task), entries: task.entries }; },
    start({ text, title, chatId, cwd, access, model, effort, source = 'user' }) {
      const prompt = checkText(text); checkCapacity();
      if (!ACCESS.includes(access)) throw new Error('Invalid Claude access.');
      const selected = CLAUDE_MODELS.find(item => item.model === model);
      if (!selected?.supportedReasoningEfforts.some(item => item.reasoningEffort === effort)) throw new Error('Unknown Claude model or effort.');
      const task = { id: randomUUID(), chatId, cwd, access, model, effort, source, title: oneLine(title || prompt, 80), createdAt: Date.now(), updatedAt: Date.now(), entries: [] };
      tasks.set(task.id, task); addEntry(task, { role: 'user', text: prompt });
      void execute(task, prompt); return summary(task);
    },
    message(id, text) {
      const task = find(id), prompt = checkText(text), running = live.has(id);
      if (!running) checkCapacity();
      // The first turn may have ended before Claude saved a session; then the new one needs the original request.
      const first = !running && !task.resumable ? task.entries.find(entry => entry.role === 'user')?.text : '';
      addEntry(task, { role: 'user', text: prompt, ...(running ? { status: 'queued' } : {}) });
      if (!running) { void execute(task, first ? `${first}\n\n${prompt}` : prompt); notify({ type: 'claude-task', task: summary(task), entries: [task.entries.at(-1)] }); }
      return summary(task);
    },
    stop(id) {
      const task = find(id), run = live.get(id);
      if (!run || run.stopping) return summary(task);
      run.stopping = true;
      for (const approval of [...run.approvals.values()]) approval.finish(false);
      // An interrupt lets Claude save the turn; the process is ended if that takes too long.
      run.query?.interrupt().catch(() => run.query.close());
      run.kill = setTimeout(() => run.query?.close(), 5000);
      return summary(task);
    },
    respond(id, approvalId, answer) { const approval = live.get(find(id).id)?.approvals.get(approvalId); if (!approval) throw new Error('Request is no longer pending.'); approval.finish(answer); },
    remove(id) { const task = find(id); if (live.has(id)) throw new Error('Stop the Claude task before removing it.'); clearTimeout(saving.get(id)); saving.delete(id); tasks.delete(id); rmSync(file(task.id), { force: true }); },
    // A running task keeps the access it started with, so its chat cannot be set lower until it ends.
    exceeds: (chatId, access) => [...live.keys()].some(id => { const task = tasks.get(id); return task.chatId === chatId && lowerAccess(task.access, access) !== task.access; }),
    async close() {
      closed = true;
      const ending = [...live.values()].map(run => {
        for (const approval of [...run.approvals.values()]) approval.finish(false);
        // Ending the process at once would leave its running command behind; an interrupt ends that too.
        run.query?.interrupt().catch(() => run.query.close());
        return run.finished;
      });
      let timer;
      await Promise.race([Promise.all(ending), new Promise(resolve => { timer = setTimeout(resolve, 4000); })]);
      clearTimeout(timer);
      for (const [id, run] of [...live]) { run.query?.close(); settle(tasks.get(id), run, 'interrupted'); }
      for (const id of [...saving.keys()]) save(tasks.get(id));
    },
  };
}
