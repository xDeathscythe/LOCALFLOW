// Feature host: stdin/stdout are private structured messages, never a network listener.
const fs = require('node:fs');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { spawn } = require('node:child_process');
const runtime = require('../host/runtime-config.cjs');
const { terminateProcess } = require('../host/child-process.cjs');
const { createTranscriptionWorker } = require('../host/transcription-worker.cjs');
const { createCleanupAuthManager } = require('../host/cleanup-auth.cjs');
const { createPasteHandler } = require('../host/paste-text.cjs');
const { readShortcuts, ensureShortcuts, saveShortcut, watcherShortcuts } = require('../host/shortcuts.cjs');
const { LIVE_MODEL } = require('../host/realtime-config.cjs');

const directory = process.env.LOCALFLOW_USER_DATA;
if (!directory || !path.isAbsolute(directory)) throw new Error('Use an absolute LocalFlow profile.');
fs.mkdirSync(directory, { recursive: true });
runtime.loadDotEnv(); runtime.ensureRuntimeEnv();
process.env.CODEX_HOME = path.join(directory, 'niwa/codex');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(runtime.resourcesRoot(), 'runtime/browsers');
process.env.LOCALFLOW_VOICE_OUTPUT_DIR = path.join(directory, 'voice-output');
ensureShortcuts(directory);

const send = packet => process.stdout.write(JSON.stringify(packet) + '\n');
let link, linkReady, aiConnected;
const notify = (event, value) => { if (event === 'cleanup-auth-event') aiConnected = value.connected; link?.notice(event, value); send({ event, value }); };
let sequence = 0, closing = false;
const nativePending = new Map();
const native = (method, ...args) => new Promise((resolve, reject) => {
  const nativeId = ++sequence;
  const timer = setTimeout(() => { nativePending.delete(nativeId); reject(new Error('Desktop operation timed out.')); }, 180_000);
  nativePending.set(nativeId, { resolve, reject, timer }); send({ native: method, nativeId, args });
});
let upcomingEvents = [], notes, notesReady, agent, agentReady, hotkey, capture = false, voice, duplex, meetings, meetingsReady, account, accountReady;
const notesListeners = { changed: [], ready: [], close: [] };
// Many changes of the page tree in a short time (pages written through the local API, a sync, an AI agent) reach the
// windows as one event every 80 ms: each such event makes them read the whole page tree again, which froze Notes with thousands of pages.
// The first change of a quiet moment goes out at once, so a single edit is not delayed.
const mergeChanges = (a, b) => ({ ...a, ...b, tree: a.tree === false && b.tree === false ? false : a.tree === undefined && b.tree === undefined ? undefined : true, ids: a.ids?.length && b.ids?.length ? [...new Set([...a.ids, ...b.ids])] : undefined });
let heldChange = null, holdingChanges = null;
function windowsChanged(change) {
  // Changes that leave the page tree alone (a page's text, settings, comments) are cheap for the windows and go out at once.
  if (change.tree === false) { notify('niwa-event', { type: 'notes-changed', ...change }); return; }
  if (holdingChanges) { if (heldChange && (heldChange.workspace ?? null) !== (change.workspace ?? null)) { notify('niwa-event', { type: 'notes-changed', ...heldChange }); heldChange = change; } else heldChange = heldChange ? mergeChanges(heldChange, change) : change; return; }
  notify('niwa-event', { type: 'notes-changed', ...change });
  holdingChanges = setTimeout(() => { holdingChanges = null; const next = heldChange; heldChange = null; if (next) windowsChanged(next); }, 80);
  holdingChanges.unref?.();
}
async function getNotes() {
  if (!notesReady) notesReady = (async () => {
    const { createNotesWorkspaces } = await import('../host/notes/workspaces.mjs');
    notes = createNotesWorkspaces(directory, change => {
      for (const listen of notesListeners.changed) try { listen(change); } catch (error) { report(error); }
      windowsChanged(change); account?.notesChanged(change);
    });
    return notes;
  })().catch(error => { notesReady = null; throw error; });
  return notesReady;
}
async function getAgent() {
  if (!agentReady) agentReady = (async () => {
    const { createNiwaAgent } = await import('../host/niwa-agent.mjs');
    agent = createNiwaAgent({ directory, appRoot: runtime.appRoot(), binary: runtime.resolveNiwaCodexBinary,
      notes: await getNotes(), bundledConnectors: require('../host/bundled-connectors.cjs').bundledConnectors(runtime.resourcesRoot()),
      claude: { sdkFile: runtime.resolveClaudeSdk(), binary: runtime.resolveClaudeBinary },
      attention: ({ kind }) => void native('agent-state', { type: 'attention', critical: kind === 'approval' }).catch(report),
      captureScreen: (params, signal) => { signal?.throwIfAborted(); return native('capture-screen', params); },
      speak: async text => { const manager = getVoice(); return { model: voiceModel(), log: JSON.stringify(await manager.speak(voiceModel(), text)) }; },
      notify: value => { notify('niwa-event', value); if (['busy','voice','approval'].includes(value.type)) void native('agent-state', value).catch(report); },
    }); return agent;
  })().catch(error => { agentReady = null; throw error; });
  return agentReady;
}
function report(error) { notify('host-error', error.message); }
let gardensReady;
async function getGardens() {
  if (!gardensReady) gardensReady = (async () => {
    const { createGardens } = await import('../host/garden/index.mjs');
    return createGardens({ directory, notes: await getNotes(), notify: value => notify('garden-state', value),
      generate: async value => require('../host/notes/skills.cjs').runNoteSkill({ directory, binary: runtime.resolveNiwaCodexBinary, settings: (await getAgent()).snapshot().settings }, value),
    });
  })().catch(error => { gardensReady = null; throw error; });
  return gardensReady;
}
let history;
async function getHistory() { return history ||= (await import('../host/history-store.mjs')).createHistoryStore(directory, { temporary: path.join(directory, 'runtime/temp') }); }
async function getMeetings() {
  if (!meetingsReady) meetingsReady = (async () => {
    const { createMeetingService } = await import('../host/meetings/session.mjs');
    const { separateSpeakers } = await import('../host/meetings/speakers.mjs');
    meetings = await createMeetingService({ separateSpeakers, directory, notes:(await getNotes()).meetings, phoneNotes: (await getNotes()).phoneMeetings, transcription, native,
      announce: async (text, signal) => {
        const { speakNotice } = await import('../host/meetings/notice.mjs');
        return speakNotice(text, signal, voiceModel(), language => {
          getVoice(); // Resolve the packaged voice directory. Notice cancellation owns only its own worker.
          return require('../host/voice-output.cjs').createVoiceOutputManager(runtime.resourcesRoot(), { language });
        });
      },
      binary:runtime.resolveNiwaCodexBinary, getSettings:async () => (await getAgent()).snapshot().settings,
      // The Notes agent chosen in Meeting settings, after a meeting's notes are written.
      runAgent:value => notesHost.agentRun(value),
      notify:value => {
        notify('meeting-event', value);
        // The notch needs only the running recording and what it shows, not every saved meeting each second.
        if (value.type === 'meeting-state') void native('meeting-state', { active:value.active && { state:value.active.state, elapsedMs:value.active.elapsedMs }, focus:value.focus || null }).catch(report);
      },
    });
    return meetings;
  })().catch(error => { meetingsReady = null; throw error; });
  return meetingsReady;
}
async function getAccount() {
  if (!accountReady) accountReady = (async () => {
    const { createAccountService } = await import('../host/account/service.mjs'), { createNotesService } = await import('../host/notes-service.mjs');
    const deploymentFile = path.join(runtime.resourcesRoot(), 'account-service.json');
    const deployment = fs.existsSync(deploymentFile) ? JSON.parse(fs.readFileSync(deploymentFile, 'utf8')) : {};
    account = await createAccountService({ directory, bundledTunnel: (await import('../host/remote/tunnel.mjs')).bundledCloudflared(runtime.resourcesRoot()), allowLoopback:process.env.LOCALFLOW_ACCOUNT_DEVELOPMENT === '1', defaultServiceUrl:process.env.LOCALFLOW_ACCOUNT_SERVICE_URL || deployment.serviceUrl || '', notes:(await getNotes()).main, workspaces:(await getNotes()).workspaces, openStore:(folder, changed) => createNotesService(directory, changed, folder), notifyAi:value => notify('notes-ai', value), openBrowser:url => native('open-url', url),
      link:(request, response) => Boolean(link?.handleRemote(request, response)),
      notify:value => {
        notify('account-state', value);
        void updateMeetingCalendar(value.upcoming).catch(report);
        upcomingEvents = value.upcoming || [];
        void native('tray-events', require('../host/tray-events.cjs').trayEvents(value.upcoming)).catch(() => {});
      } });
    return account;
  })().catch(error => { accountReady = null; throw error; });
  return accountReady;
}
async function getLink() {
  if (!linkReady) linkReady = (async () => {
    const { createLinkService } = await import('../host/link/index.mjs');
    link = createLinkService({ directory, ai: notesHost, getMeetings, notes: (await getNotes()).main, transcription, notify: value => notify('link-state', value), account: () => account?.state(),
      name: () => account?.state().name || require('node:os').hostname(), version: require('../package.json').version,
      garden: (action, value) => { if (!handlers['garden-call']) throw new Error('Gardens are not available on this computer.'); return handlers['garden-call'](action, value); },
      status: async () => ({ speech: { model: transcriptionConfig?.whisperModel || process.env.LOCALFLOW_WHISPER_MODEL || '', language: transcriptionConfig?.language || process.env.LOCALFLOW_WHISPER_LANGUAGE || '', ready: Boolean(transcriptionConfig) }, ai: aiConnected ?? await Promise.race([auth.inspect().then(state => state.connected, () => false), new Promise(done => setTimeout(done, 2000, false))]) }) });
    return link;
  })().catch(error => { linkReady = null; throw error; });
  return linkReady;
}
// The account state also changes with every sync of the notes; the meetings only want to know about other events.
let calendarShown = '';
async function updateMeetingCalendar(events) {
  const next = JSON.stringify(events || []); if (closing || next === calendarShown) return;
  const { meetingCalendarEvents } = await import('../host/meetings/calendar-events.mjs');
  const service = await getMeetings();
  if (!closing) await service.call('calendar-events', { events:meetingCalendarEvents(events) });
  calendarShown = next;
}
const auth = createCleanupAuthManager({ codexBin: runtime.resolveCodexBinary, userDataPath: directory,
  notify: value => notify('cleanup-auth-event', value), openBrowser: url => native('open-url', url) });
function getVoice() {
  if (!voice) {
    const { createVoiceOutputManager } = require('../host/voice-output.cjs');
    const { resolveTtsRoot } = require('../host/tts-runtime.cjs');
    process.env.LOCALFLOW_VOICE_ROOT = resolveTtsRoot(runtime.appRoot(), process.env.LOCALFLOW_PACKAGED === '1', process.env.LOCALAPPDATA || directory);
    voice = createVoiceOutputManager(runtime.resourcesRoot());
  }
  return voice;
}
const voiceModel = () => process.env.LOCALFLOW_VOICE_OUTPUT_MODEL || 'piper';
const voiceConfig = () => { const inventory = getVoice().inspect(); return { model: voiceModel(), voiceRoot: inventory.voiceRoot, options: inventory.options.map(({ python, ...option }) => option) }; };
// Settings can mount after the worker's ready event; keep its last config for get-transcription-config.
let transcriptionConfig = null;
const rememberConfig = config => { if (transcriptionConfig) transcriptionConfig = { ...transcriptionConfig, ...config }; return config; };
const transcription = createTranscriptionWorker({ python: runtime.resolvePython(), script: path.join(runtime.resourcesRoot(), 'backend/worker.py'), cwd: runtime.resourcesRoot(),
  notify: value => { if (value?.config) transcriptionConfig = value.config; notify('worker-progress', value); }, cleanup: (value, signal) => {
    duplex ||= require('../host/duplex-cleanup.cjs').createDuplexCleanup({ binary: runtime.resolveNiwaCodexBinary, directory,
      createTransport: () => ({ call: (method, args) => native('cleanup-transport', method, args), close: () => native('cleanup-close') }) });
    return duplex.clean(value, signal);
  } });
// macOS uses the Swift input helper (global shortcuts and paste); it speaks the same JSON-lines protocol.
const inputHelper = () => {
  if (process.platform !== 'darwin') { const python = runtime.resolvePython(); return [python.command, [...python.args, path.join(runtime.resourcesRoot(), 'backend/hotkey_watcher.py')]]; }
  const helper = path.join(runtime.resourcesRoot(), 'runtime/tools/localflow-input');
  if (!fs.existsSync(helper)) throw new Error('The macOS keyboard helper is missing. Build it with: swiftc -O scripts/macos-input.swift -o runtime/tools/localflow-input');
  return [helper, []];
};
// The main window may subscribe after the helper is ready.
let inputAccess = {};
function updateAccess(changes) {
  inputAccess = { ...inputAccess, ...changes };
  notify('input-access', inputAccess);
}
function startHotkey() {
  if (hotkey) return hotkey;
  const [command, args] = inputHelper();
  const child = hotkey = spawn(command, args, {
    cwd: runtime.resourcesRoot(), env: { ...process.env, LOCALFLOW_SHORTCUTS_JSON: JSON.stringify(watcherShortcuts(directory)), LOCALFLOW_SHORTCUT_CAPTURE: capture ? '1' : '0' },
    windowsHide: true, stdio: ['pipe','pipe','pipe'],
  });
  createInterface({ input: child.stdout }).on('line', line => {
    let value; try { value = JSON.parse(line); } catch { return; }
    if (child !== hotkey) return;
    if (value.access) updateAccess(value.access);
    if (value.type === 'paste-result') {
      if (process.platform === 'win32' && (value.ok || value.blocked)) updateAccess({ post: value.ok ? 'ready' : 'blocked' });
      child.emit('paste-result', value);
    }
    else if (value.type === 'text-selection' && !capture) void native('text-tools-selection', value).catch(report);
    else if (value.type === 'hotkey' && value.action === 'select-copy' && !capture) { if (value.event === 'pressed') void native('text-tools-open', { mode:'capture' }).catch(report); }
    else if (value.type === 'hotkey' && value.action === 'quick-note' && !capture) { if (value.event === 'pressed') void native('quick-note-toggle').catch(report); }
    else if (value.type === 'hotkey' && value.action === 'command-search' && !capture) { if (value.event === 'pressed') void native('command-search-toggle').catch(report); }
    else if (value.type === 'hotkey' && value.action === 'join-call' && !capture) { if (value.event === 'pressed') { const call = require('../host/tray-events.cjs').callToJoin(upcomingEvents); void (call ? native('open-url', call.video) : native('notes-notify', { title: 'No call to join', body: 'No call with a video link is running or coming up today.' })).catch(report); } }
    else if (value.type === 'shortcut-captured' && capture) notify('shortcut-captured', value.binding);
    else if (value.type === 'hotkey' && !capture) notify('dictation-hotkey', value);
  });
  child.stderr.on('data', chunk => notify('worker-progress', { type: 'stderr', message: `[keyboard] ${chunk.toString().trim()}` }));
  child.on('error', report); child.stdin.on('error', report);
  child.on('close', () => {
    if (hotkey !== child) return;
    hotkey = null;
    if (!closing) updateAccess({ listen: 'offline', post: 'offline' });
  });
  return child;
}
const paste = createPasteHandler({
  clipboard: { writeAudio: path => native('copy-audio', path), writeText: text => native('prepare-paste', text), finish: (change, restore) => native('finish-paste', change, restore) },
  getWorker: () => process.env.LOCALFLOW_TEST_NO_INPUT === 'all' ? null : startHotkey(),
});
const configure = async (key, value, params) => { await transcription.send('configure', params); process.env[key] = value; runtime.persistDotEnvValue(key, value); };
const textRequests = new Map();
// Node reports the kernel version on macOS; sw_vers has the one the user knows.
const systemName = () => { const os = require('node:os'); if (process.platform === 'darwin') try { return `macOS ${require('node:child_process').execFileSync('/usr/bin/sw_vers', ['-productVersion'], { encoding: 'utf8', timeout: 3000 }).trim()}`; } catch { return 'macOS'; } return `${os.version()} (${os.release()})`; };
const handlers = {
  'text-tools-run': async value => {
    const owner = value?.owner || 'main';
    if (textRequests.has(owner)) throw Error('A text request is already running.');
    const controller = new AbortController(); textRequests.set(owner,controller);
    try { return await require('../host/text-tools.cjs').runTextTool({ directory, binary:runtime.resolveNiwaCodexBinary, settings:(await getAgent()).snapshot().settings }, value, undefined, controller.signal); }
    finally { textRequests.delete(owner); }
  },
  'text-tools-cancel': owner => { textRequests.get(owner)?.abort(); },
  'desktop-ready': () => {
    notesListeners.ready.splice(0).forEach(run => run());
    if (!process.env.LOCALFLOW_TEST_NO_INPUT) {
      try { startHotkey(); } catch { updateAccess({ listen: 'offline', post: 'offline' }); }
    }
    if (!process.env.LOCALFLOW_TEST_NO_WARMUP) void transcription.send('warmup').catch(report);
    void getMeetings().catch(report);
    void getAccount().catch(report).then(getLink).then(link => link.resume()).catch(report);
    return true;
  },
  'meeting-call': async (method, value) => method === 'browser-folder'
    ? native('reveal-path', path.join(runtime.resourcesRoot(),'extensions/meeting-detection'))
    : (await getMeetings()).call(method, value ?? {}),
  'meeting-native-event': async value => (await getMeetings()).nativeEvent(value),
  'account-call': async (method, value) => (await getAccount()).call(method, value),
  'link-call': async (action, value) => (await getLink()).call(action, value),
  'garden-call': async (action, value) => (await getGardens()).call(action, value),
  'transcribe-file': async value => {
    if (!value || typeof value.path !== 'string' || !path.isAbsolute(value.path) || !fs.statSync(value.path).isFile()) throw new Error('Choose an existing audio file.');
    const { discard, ...job } = value;
    // Only the app's own temporary recordings may be thrown away, never a file someone chose.
    const temporary = discard === true && path.dirname(path.resolve(job.path)) === path.join(directory, 'runtime', 'temp');
    let result; try { result = await transcription.send('transcribe', job, job.requestId); } catch (error) { if (temporary) await fs.promises.rm(job.path, { force: true }).catch(report); throw error; }
    try {
      const entry = (await getHistory()).add({ id: value.requestId, name: value.name || path.basename(value.path), kind: value.kind, path: value.path, result, model: transcriptionConfig?.whisperModel });
      if (entry.id) notify('history-changed', { id: entry.id });
      return { ...result, path: entry.path, historyId: entry.id };
    } catch (error) { report(new Error(`The transcript could not be saved to History: ${error.message}`)); return result; }
  },
  'app-info': () => ({ data: directory, models: process.env.LOCALFLOW_WHISPER_DOWNLOAD_ROOT || '', system: `${systemName()} · ${process.arch}` }),
  'history-call': async (method, value) => {
    const store = await getHistory();
    if (method === 'reveal') return native('reveal-path', store.call('path', value));
    if (method === 'openFolder') return native('reveal-path', store.call('storage').folder);
    const result = store.call(method, value);
    if (['configure','rename','remove','removeAudio','clear','removeLeftovers'].includes(method)) notify('history-changed', { id: value?.id });
    return result;
  },
  'cancel-transcription': requestId => transcription.cancel(requestId),
  'set-whisper-model': async model => {
    if (!['base','small','large-v3-turbo',...runtime.BUNDLED_WHISPER_MODELS,'nemo-parakeet-tdt-0.6b-v3','nemo-canary-1b-v2'].includes(model)) throw new Error('Unsupported STT model.');
    if (!(await transcription.send('model-status', { model })).available) {
      if (!await native('confirm-model', model)) return null;
      await transcription.send('download-model', { model });
    }
    await configure('LOCALFLOW_WHISPER_MODEL', model, { model });
    return rememberConfig({ whisperModel: model, whisperDownloadRoot: process.env.LOCALFLOW_WHISPER_DOWNLOAD_ROOT });
  },
  'set-whisper-language': async language => {
    if (typeof language !== 'string' || !/^(auto|sr-en|[a-z]{2,3})$/.test(language)) throw new Error('Unsupported language code.');
    await configure('LOCALFLOW_WHISPER_LANGUAGE', language, { language });
    return rememberConfig({ language, outputLanguage: ['auto','sr-en'].includes(language) ? 'Original language' : language });
  },
  'get-transcription-config': () => transcriptionConfig,
  'cleanup-auth-status': () => auth.inspect(),
  'niwa-models': async () => {
    const agent = await getAgent();
    const models = await auth.models();
    return agent.updateCatalog(models);
  },
  'get-cleanup-models': async () => {
    const selected = process.env.LOCALFLOW_CLEANUP_MODEL || 'gpt-5.6-terra'; let models = [], error = '';
    try { models = (await auth.models()).map(item => ({ id: item.model, label: item.displayName })); } catch (failure) { error = failure.message; }
    if (!models.some(item => item.id === selected) && selected !== LIVE_MODEL) models.unshift({ id: selected, label: selected });
    return { selected, models: [...models.filter(item => item.id !== LIVE_MODEL), { id: LIVE_MODEL, label: 'Live 1 · realtime cleanup' }], error };
  },
  'set-cleanup-model': async model => { if (model !== LIVE_MODEL && !(await auth.models()).some(item => item.model === model)) throw new Error('Select an available model.'); await configure('LOCALFLOW_CLEANUP_MODEL', model, { cleanupModel: model }); return model; },
  'cleanup-auth-connect-codex': () => { agent?.disconnect(); return auth.connectCodex(); },
  'cleanup-auth-connect-api-key': key => { agent?.disconnect(); return auth.connectApiKey(key); },
  'cleanup-auth-disconnect': () => { agent?.disconnect(); return auth.disconnect(); },
  'cleanup-auth-cancel': () => auth.cancel(),
  'cleanup-auth-open-browser': () => auth.openCurrentBrowser(),
  'get-voice-output-config': voiceConfig,
  'set-voice-output-model': async model => {
    if (!require('../host/voice-output.cjs').ALLOWED_VOICE_OUTPUT_MODELS.has(model)) throw new Error('Unsupported voice model.');
    const manager = getVoice(); let option = manager.inspect().options.find(item => item.id === model);
    if (!option?.available && model !== 'xvasynth') { await require('../host/tts-runtime.cjs').ensureTtsRuntime(runtime.resourcesRoot(), manager.inspect().voiceRoot, model, model => native('confirm-model', model)); option = manager.inspect().options.find(item => item.id === model); }
    if (!option?.available) throw new Error(option?.detail || 'Voice is unavailable.');
    manager.stop(); process.env.LOCALFLOW_VOICE_OUTPUT_MODEL = model; runtime.persistDotEnvValue('LOCALFLOW_VOICE_OUTPUT_MODEL', model); return voiceConfig();
  },
  'input-access': () => {
    if (process.platform === 'darwin' && hotkey?.stdin.writable) hotkey.stdin.write('{"type":"refresh"}\n');
    return inputAccess;
  },
  'get-shortcuts': () => readShortcuts(directory),
  'set-shortcut-capture': active => { if (typeof active !== 'boolean') throw new Error('Invalid shortcut capture.'); capture = active; if(!process.env.LOCALFLOW_TEST_NO_INPUT)startHotkey().stdin.write(JSON.stringify({ capture:active }) + '\n'); },
  'set-shortcut': value => {
    const config = saveShortcut(directory, value?.action, value?.binding);
    if (process.platform === 'darwin') { terminateProcess(hotkey); hotkey = null; }
    if (!process.env.LOCALFLOW_TEST_NO_INPUT) startHotkey().stdin.write(JSON.stringify({ shortcuts: watcherShortcuts(directory) }) + '\n');
    return config;
  },
  'paste-text': text => paste(text),
  'paste-audio': path => paste(path, 'audio'),
  'recording-start': audioOnly => { voice?.cancel(); if (!audioOnly && !process.env.LOCALFLOW_TEST_NO_WARMUP) void transcription.send('warmup').catch(report); },
  'export-text': async value => { const target = await native('save-dialog', { title:'Export text', defaultName:value.defaultName || 'localflow-transcript.txt', extensions:['txt','md'] }); if (!target) return null; await fs.promises.writeFile(target, String(value.text || ''), 'utf8'); return target; },
  'notes-pick-assets': async () => { const files = await native('open-dialog', { title:'Add images or files', multiple:true }); return (await import('../host/notes/uploads.mjs')).importUploadPaths(path.join(directory,'notes'), files); },
  'notes-open-asset': url => native('reveal-path', require('../host/notes/asset-path.cjs').resolveAsset(path.join(directory,'notes'), url)),
  'notes-export-pdf': async value => { const target = await native('save-dialog', { title:'Export PDF', defaultName:String(value.title || 'Page').replace(/[<>:"/\\|?*]/g,'-')+'.pdf', extensions:['pdf'] }); if (!target) return null; const html = await require('../host/notes/pdf.cjs').printableHtml(path.join(directory,'notes'), value); const request = {html, path:target, landscape:value.landscape === true}; return process.platform === 'darwin' ? require('../host/notes/pdf-browser.cjs').printPdf(request) : native('print-pdf', request); },
  'notes-skill': async value => { if (handlers.writingBusy) throw new Error('A writing skill is already running.'); handlers.writingBusy = true; try { return await require('../host/notes/skills.cjs').runNoteSkill({ directory, binary:runtime.resolveNiwaCodexBinary, settings:(await getAgent()).snapshot().settings }, value); } finally { handlers.writingBusy = false; } },
  'niwa-select-files': () => native('open-dialog', { title:'Add files to chat', multiple:true }),
  'niwa-add-project': async () => { const files = await native('open-dialog', { title:'Choose a project', directory:true }); return files.length ? (await getAgent()).addProject({ path:files[0] }) : null; },
  'niwa-connect-browser': async () => require('../host/chrome-connection.cjs').connectChrome(await getAgent()),
  close: async () => { closing = true; await Promise.allSettled([meetingsReady,accountReady,linkReady,...notesListeners.close.map(async run => run())]); await link?.close(); await account?.close(); await meetings?.close(); await agent?.close(); await notes?.close(); history?.close(); transcription.stop(); duplex?.close(); terminateProcess(hotkey); hotkey = null; voice?.stop(); auth.close(); return true; },
};
// Notes features: a method of host/notes/features.mjs, or a host-side one that needs files, dialogs or the network.
const { createNotesHost } = require('../host/notes/host-features.cjs');
const notesHost = createNotesHost({ directory, native, notify, runtime, report, getNotes, getAgent,
  onNotesChanged: run => notesListeners.changed.push(run), onReady: run => notesListeners.ready.push(run), onClose: run => notesListeners.close.push(run) });
handlers['notes-call'] = async (method, value) => Object.hasOwn(notesHost, method) ? notesHost[method](value ?? {}) : (await getNotes()).call(method, value ?? {});
const agentMethods = {'projects':'projects','open-folder':'openFolder','new-chat':'newChat','select-chat':'selectChat','rename-chat':'renameChat','manage-project':'manageProject','undo-changes':'undoChanges','snapshot':'snapshot','connect':'connect','send':'send','start-voice':'startVoice','disconnect-browser':'disconnectBrowser','stop-voice':'stopVoice','interrupt':'interrupt','configure':'configure','save-connector':'saveConnector','toggle-connector':'toggleConnector','remove-connector':'removeConnector','forget':'forget','respond':'respond','claude-tasks':'claudeTasks','claude-task':'claudeTask','claude-start':'claudeStart','claude-message':'claudeMessage','claude-stop':'claudeStop','claude-respond':'claudeRespond','claude-remove':'claudeRemove','claude-refresh':'claudeRefresh'};
for (const [channel, method] of Object.entries(agentMethods)) handlers['niwa-'+channel] = async (...args) => (await getAgent())[method](...args);
for (const method of ['list','read','create','save','remove','duplicate','importLegacy','rename','move','trash','restore','history','restoreVersion','databaseRead','databaseSave','databaseAddRow','databaseMoveRow','databaseRunButton','databaseQuery','databasePage','databaseRow','databasePatch','databasePageAction','databaseOptions','databaseExport']) handlers['notes-'+method] = async (...args) => (await getNotes())[method](...args);

createInterface({ input: process.stdin }).on('line', line => {
  let packet; try { packet = JSON.parse(line); } catch { return; }
  if(process.env.LOCALFLOW_DEBUG_BRIDGE)console.error('[host] request',packet.id,packet.method);
  if (packet.nativeId) { const request = nativePending.get(packet.nativeId); if (!request) return; nativePending.delete(packet.nativeId); clearTimeout(request.timer); packet.error ? request.reject(new Error(packet.error)) : request.resolve(packet.value); return; }
  Promise.resolve().then(() => { if (closing && !['close','meeting-native-event'].includes(packet.method)) throw new Error('LocalFlow is closing.'); const handler = handlers[packet.method]; if (typeof handler !== 'function' || !Array.isArray(packet.args)) throw new Error('Unknown LocalFlow operation.'); return handler(...packet.args); })
    .then(value => send({ id:packet.id, value:value ?? null }), error => send({ id:packet.id, error:error.message }));
});
process.stdin.on('end', () => { void handlers.close().finally(() => process.exit()); });
