// A whole meeting in the built macOS shell: node tests/native-meetings-macos.cjs <speech.wav> [shell]. A stand-in app is in the
// call, LocalFlow notices it, records it, transcribes it with the local model and writes the note. LocalFlow runs with its own
// profile and a hidden main window, so only the notch is visible; the microphone is muted as soon as the recording starts.
// With --states instead of a file it only shows every state of the notch; nothing is recorded and macOS asks nothing.
// macOS asks for the microphone and for system audio, because the test app is another app than the installed LocalFlow.
// LOCALFLOW_TEST_PYTHON and LOCALFLOW_TEST_MODELS name an existing environment and model folder; both are only read.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const statesOnly = process.argv[2] === '--states';
const [speech, shellPath = 'src-tauri/target/release/localflow-desktop'] = process.argv.slice(2);
const root = path.resolve('.'), directory = fs.mkdtempSync(path.join(root, 'runtime/native-check-')), profile = path.join(directory, 'profile');
const bundle = (name, id, binary) => {
  const contents = path.join(directory, `${name}.app/Contents`);
  fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true }); fs.copyFileSync(binary, path.join(contents, 'MacOS', name));
  fs.copyFileSync(path.join(root, 'src-tauri/Info.plist'), path.join(contents, 'Info.plist'));
  for (const [key, value] of Object.entries({ CFBundleIdentifier: id, CFBundleExecutable: name, CFBundleName: name, CFBundlePackageType: 'APPL', LSUIElement: '1' })) execFileSync('plutil', ['-replace', key, '-string', value, path.join(contents, 'Info.plist')]);
  execFileSync('codesign', ['--force', '--sign', '-', path.dirname(contents)], { stdio: 'ignore' });
  return path.dirname(contents);
};
const appRoot = path.join(directory, 'app'), socket = path.join(os.tmpdir(), `lf-${process.pid}.sock`);
fs.mkdirSync(profile); fs.mkdirSync(path.join(appRoot, 'desktop'), { recursive: true });
for (const entry of ['host', 'backend', 'assets', 'node_modules', 'extensions', 'package.json', 'scripts', 'build']) fs.symlinkSync(path.join(root, entry), path.join(appRoot, entry));
fs.writeFileSync(path.join(profile, 'edge-panel.json'), JSON.stringify({ enabled: true, autoHide: true }));
fs.mkdirSync(path.join(appRoot, 'runtime/node'), { recursive: true }); 
// A copy: macOS would ask before the test app may open a Node that lives in Documents.
fs.copyFileSync(process.execPath, path.join(appRoot, 'runtime/node/node')); fs.chmodSync(path.join(appRoot, 'runtime/node/node'), 0o755);
// With --states the host's own state stays out, because its first "no meeting" would close the state on show.
// Stands between the shell and the real host and lets this test send requests to both, as the interface and the host do.
fs.writeFileSync(path.join(appRoot, 'desktop/service.cjs'), `
const { spawn } = require('node:child_process'), net = require('node:net'), lines = (stream, take) => require('node:readline').createInterface({ input: stream }).on('line', take);
const host = spawn(process.execPath, [${JSON.stringify(path.join(root, 'desktop/service.cjs'))}], { stdio: ['pipe', 'pipe', 'inherit'] }), waiting = new Map(); let count = 0;
const answer = packet => { const reply = waiting.get(packet.id ?? packet.nativeId); if (!reply) return false; waiting.delete(packet.id ?? packet.nativeId); reply(packet); return true; };
lines(process.stdin, line => { if (!answer(JSON.parse(line))) host.stdin.write(line + '\\n'); }).on('close', () => host.stdin.end());
lines(host.stdout, line => { let packet; try { packet = JSON.parse(line); } catch { return; } ${statesOnly ? `if (packet.native === 'meeting-state') { host.stdin.write(JSON.stringify({ nativeId: packet.nativeId, value: null }) + '\\n'); return; } ` : ''}if (packet.event || !answer(packet)) process.stdout.write(line + '\\n'); });
host.on('exit', () => process.exit());
net.createServer(client => lines(client, line => { const { native, method, args } = JSON.parse(line), id = 1e9 + ++count; waiting.set(id, packet => client.write(JSON.stringify({ value: packet.value, error: packet.error }) + '\\n'));
  if (native) process.stdout.write(JSON.stringify({ native: method, nativeId: id, args }) + '\\n'); else host.stdin.write(JSON.stringify({ id, method, args }) + '\\n'); })).listen(${JSON.stringify(socket)});
`);
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const ask = (native, method, ...args) => new Promise((resolve, reject) => {
  const client = net.connect(socket); let text = '';
  client.on('error', reject).on('data', data => { text += data; if (!text.endsWith('\n')) return; client.end(); const { value, error } = JSON.parse(text); error ? reject(new Error(error)) : resolve(value); });
  client.write(JSON.stringify({ native, method, args }) + '\n');
});
const meeting = (method, value = {}) => ask(false, 'meeting-call', method, value), native = (method, value) => ask(true, method, value);
const logs = path.join(directory, 'host.log'), tool = path.join(directory, 'windows'), callTool = path.join(directory, 'call');
async function until(check, message, limit = 30_000) {
  const end = Date.now() + limit; let last;
  while (Date.now() < end) { try { last = await check(); if (last) return last; } catch (error) { last = error.message; } await wait(150); }
  assert.fail(`${message} ${JSON.stringify(last)}\n${fs.existsSync(logs) ? fs.readFileSync(logs, 'utf8').slice(-3000) : ''}`);
}
const report = {}, step = text => console.error(`${new Date().toISOString().slice(11, 19)} ${text}`);
(async () => {
  for (const [source, output] of [['macos-windows', tool], ['macos-call', callTool]]) execFileSync('swiftc', ['-O', path.join(root, `tests/${source}.swift`), '-o', output]);
  const app = bundle('LocalFlowMeetingTest', 'local.localflow.meeting-test', path.resolve(shellPath)), fixture = bundle('Fixture Call', 'local.localflow.fixture-call', callTool);
  const environment = { PATH: '/usr/bin:/bin', LOCALFLOW_APP_ROOT: appRoot, LOCALFLOW_USER_DATA: profile, LOCALFLOW_PACKAGED: '1', LOCALFLOW_TEST_BACKGROUND: '1', LOCALFLOW_TEST_NO_INPUT: '1', LOCALFLOW_TEST_NO_WARMUP: '1',
    LOCALFLOW_PYTHON: process.env.LOCALFLOW_TEST_PYTHON || '', LOCALFLOW_WHISPER_DOWNLOAD_ROOT: process.env.LOCALFLOW_TEST_MODELS || '', LOCALFLOW_WHISPER_MODEL: 'large-v3', ...(process.env.LOCALFLOW_WHISPER_DEVICE ? { LOCALFLOW_WHISPER_DEVICE: process.env.LOCALFLOW_WHISPER_DEVICE } : {}) };
  execFileSync('open', ['-g', '-n', '--stdout', logs, '--stderr', logs, ...Object.entries(environment).flatMap(([key, value]) => value ? ['--env', `${key}=${value}`] : []), app]);
  const pid = Number(await until(() => spawnSync('pgrep', ['-f', app], { encoding: 'utf8' }).stdout.trim().split('\n')[0], 'The shell starts.'));
  const windows = () => JSON.parse(execFileSync(tool, ['report', String(pid)], { encoding: 'utf8' })).windows;
  const notch = () => windows().find(window => window.name === 'LocalFlow Edge');
  const shot = name => execFileSync('screencapture', ['-x', '-o', `-l${notch().id}`, path.join(directory, `${name}.png`)]);
  await until(async () => (await meeting('status')).sessions, 'The host answers.', 90_000);
  await until(() => notch()?.onscreen, 'The notch is visible.');
  step('notch visible');
  report.rest = notch().bounds;
  if (statesOnly) {
    const show = async (name, focus, hover) => { await native('meeting-state', { active: null, focus: focus && { id: 'states', title: 'Dogovor o lansiranju', application: 'Fixture call', elapsedMs: 65_000, ...focus } }); await native('edge-hover', hover ? 1 : null); await wait(1100); shot(name); report[name] = notch().bounds; };
    await show('controls', null, true); await show('offer', { kind: 'offer', offerKind: 'call' }); await show('recording-open', { kind: 'recording' }, true); await show('recording', { kind: 'recording' });
    await show('paused', { kind: 'paused' }, true); await show('processing', { kind: 'processing', progress: .6, stage: 'transcribing' }, true); await show('working', { kind: 'processing', progress: .6, stage: 'transcribing' }); await show('ready', { kind: 'ready', noteId: 'x' });
    assert.deepEqual([report.controls.Width, report.controls.Height, report.offer.Width, report.recording.Width, report.working.Width], [36, 147, 244, 33, 5], 'The window follows the shape.');
    console.log(JSON.stringify({ result: 'NATIVE_NOTCH_STATES_OK', directory, ...report })); return;
  }
  let permissions = (await meeting('sources')).permissions; report.permissionsBefore = permissions;
  for (const [key, kind] of [['microphone', 'microphone'], ['systemAudio', 'system-audio']]) if (permissions[key] === 'undetermined') void meeting('request-permission', { kind }).catch(() => {});
  permissions = await until(async () => { const { permissions } = await meeting('sources'); return Object.values(permissions).every(value => value !== 'undetermined') && permissions; }, 'Both permission questions are answered.', 120_000);
  step(`permissions ${JSON.stringify(permissions)}`);
  report.permissions = permissions;
  await meeting('configure', { languages: ['sr', 'en'] });

  execFileSync('open', ['-g', '-n', fixture, '--args', path.resolve(speech), '0.06']);
  const called = Date.now();
  const { focus: offer } = await until(async () => { const state = await meeting('status'); if (state.focus?.kind !== 'offer') return false;
    // The person at this computer may be in a call of their own; that one is never touched.
    if (state.focus.application !== 'Fixture Call') { await meeting('decline'); return false; }
    return state; }, 'LocalFlow notices the call.');
  report.offered = { afterMs: Date.now() - called, application: offer.application, kind: offer.offerKind }; assert.equal(offer.application, 'Fixture Call');
  step('offer');
  await wait(700); assert.equal(notch().bounds.Width, 244); shot('offer');
  const accepted = Date.now();
  const { active } = await meeting('accept'); report.startedMs = Date.now() - accepted; await meeting('mute', { muted: true });
  report.sources = active.sources?.map(source => ({ source: source.source, available: source.available, error: source.error }));
  await native('edge-hover', 1); await wait(900); shot('recording-open');
  await native('edge-hover', null); await wait(900); assert.equal(notch().bounds.Width, 33); shot('recording');
  await meeting('pause'); await wait(1200); shot('paused'); await meeting('resume');
  await until(async () => { const { focus } = await meeting('status'); return focus?.callEnded; }, 'LocalFlow notices the end of the call.', 180_000);
  step('call ended');
  await wait(900); shot('ended');
  const stopped = Date.now(); await meeting('stop'); await wait(700); shot('working');
  const id = active.id;
  const session = await until(async () => { const found = (await meeting('status')).sessions.find(item => item.id === id); return found && !found.pendingChunks && (found.summaryState === 'ready' || found.summaryError) && found; }, 'The recording is transcribed.', 600_000);
  step('transcribed');
  report.transcribedMs = Date.now() - stopped;
  // Without a Codex connection the note has the transcript and says why the summary is missing.
  const detail = await meeting('read', { id });
  const audio = path.join(profile, 'meetings', id, 'audio');
  report.chunks = fs.readFileSync(path.join(audio, 'manifest.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line)).filter(item => item.source === 'remote').map(({ startMs, endMs }) => [Math.round(startMs), Math.round(endMs)]);
  report.errors = session.errors;
  if (process.env.KEEP_AUDIO) fs.cpSync(audio, process.env.KEEP_AUDIO, { recursive: true });
  Object.assign(report, { spoken: session.spoken, elapsedMs: session.elapsedMs, summaryState: session.summaryState, summaryError: session.summaryError, transcript: detail.transcript.map(({ source, startMs, language, text }) => ({ source, startMs, language, text })) });
  assert(detail.transcript.some(segment => segment.source === 'remote' && segment.text));
  const note = await ask(false, 'notes-read', session.noteId); assert(note.content.includes(detail.transcript[0].text.slice(0, 12).replace(/[.,]/g, '').split(' ')[0]), 'The note holds the transcript.');
  report.note = { label: note.label, length: note.content.length };
  console.log(JSON.stringify({ result: 'NATIVE_MEETING_OK', directory, ...report }, null, 1));
})().catch(error => { console.error(error); console.error(JSON.stringify(report, null, 1)); process.exitCode = 1; }).finally(() => {
  spawnSync('/usr/bin/pkill', ['-f', directory]); fs.rmSync(socket, { force: true });
  // The recorded sound and the test apps go; pictures and logs stay in the ignored runtime folder.
  for (const entry of [profile, path.join(directory, 'LocalFlowMeetingTest.app'), path.join(directory, 'Fixture Call.app'), appRoot]) fs.rmSync(entry, { recursive: true, force: true });
});
