// Runs the built interface (npm run build:release) in headless Chromium against the real meeting host and notes store in
// a temporary folder. Only the recorder, speech recognition and the summary are stand-ins. MEETING_UI_SHOTS=<folder> keeps pictures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createNotesService } from '../host/notes-service.mjs';
import { createMeetingService } from '../host/meetings/session.mjs';

const root = path.resolve('runtime/release-ui'), directory = fs.mkdtempSync(path.join(os.tmpdir(), 'localflow-meeting-ui-')), shots = process.env.MEETING_UI_SHOTS;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((request, response) => {
  const file = path.join(root, new URL(request.url, 'http://x').pathname.replace(/^\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

function wav(file, seconds = 1) {
  const bytes = Buffer.alloc(44 + seconds * 32000);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40);
  fs.writeFileSync(file, bytes);
}
const spoken = { 'microphone-0': ['Napisaću predlog do petka.', 'sr'], 'remote-0': ['Great, then we ship the beta to a hundred people.', 'en'] };
const label = Object.fromEntries(['overview', 'keyPoints', 'topics', 'decisions', 'actions', 'openQuestions', 'nextSteps', 'transcript', 'microphone', 'remote', 'owner', 'dueDate'].map(key => [key, key]));
const summarize = async ({ segments }) => {
  const at = source => [segments.find(segment => segment.source === source).id], point = (text, source) => ({ text, evidence: at(source) });
  return { title: 'Plan za betu', language: 'sr', labels: { ...label, actions: 'Zadaci', decisions: 'Odluke' }, overview: [point('Beta ide na sto ljudi, a predlog stiže do petka.', 'remote')], keyPoints: [], topics: [{ title: 'Beta', points: [point('Prvih sto ljudi dobija betu.', 'remote')] }],
    decisions: [point('Beta za sto ljudi.', 'remote')], actions: [{ ...point('Napisati predlog', 'microphone'), owner: null, dueDate: 'petka', ownerQuote: null, dueQuote: 'do petka' }], openQuestions: [], nextSteps: [] };
};
const listeners = new Set(), publish = value => { for (const listener of listeners) void listener(value); };
const notes = createNotesService(directory, () => {}), calls = [];
let capture = null, permissions = { microphone: 'granted', systemAudio: 'undetermined' };
const native = async (_, value) => {
  calls.push(value);
  if (value.action === 'detect') return { candidates: [] };
  if (value.action === 'request-permission') { permissions = { microphone: 'granted', systemAudio: 'granted' }; return permissions; }
  if (['probe', 'sources'].includes(value.action)) return { supported: true, platform: 'macos', permissions, processLoopback: true, devices: [{ id: 'mic', label: 'Test microphone', source: 'microphone', default: true }], sessions: [{ processId: 42, application: 'Fixture call', source: 'remote' }], candidates: [], warnings: [] };
  if (value.action === 'status') return capture || { state: 'idle' };
  if (value.action === 'start') return capture = { ...value, state: 'recording', elapsedMs: 0, sources: ['microphone', 'remote'].map(source => ({ source, available: true })) };
  if (value.action === 'pause' || value.action === 'resume') return capture = { ...capture, state: value.action === 'pause' ? 'paused' : 'recording' };
  if (value.action === 'mute') return { ...capture, muted: value.muted };
  if (value.action === 'stop') { const last = { ...capture, state: 'stopped' }; capture = null; return last; }
  return null;
};
const transcription = { isBusy: () => false, cancel() {}, async send(_, { path: file }) {
  const [text, language] = spoken[path.basename(file).split('-').slice(0, 2).join('-')];
  return { rawText: text, language, segments: [{ start: 0, end: 1, text, language }] };
} };
const service = await createMeetingService({ directory, notes, native, transcription, summarize, notify: publish });
const account = { status: 'ready', error: '', user: null, calendar: { enabled: false, available: true, status: '', error: '', calendars: [], selected: [] }, upcoming: [], devices: [], computers: [], remote: {} };
const browser = await chromium.launch(), errors = [];
async function open(theme, width = 1100) {
  const page = await browser.newPage({ viewport: { width, height: 820 } });
  page.setDefaultTimeout(10_000);
  // Only the notes store runs here, without the features of the host (files, network, language model).
  page.on('pageerror', error => { if (error.message !== 'Unknown notes operation.') errors.push(error.message); });
  await page.exposeFunction('hostCall', async (method, args) => {
    try {
      if (method === 'meeting-call') return { value: await service.call(args[0], args[1] ?? {}) };
      if (method === 'account-call') return { value: account };
      if (method.startsWith('notes-') && notes[method.slice(6)]) return { value: await notes[method.slice(6)](...args) };
      return { value: method === 'get-shortcuts' ? {} : null };
    } catch (error) { return { error: error.message }; }
  });
  await page.addInitScript(theme => {
    window.__LOCALFLOW_THEME = theme; window.listeners = {}; window.natives = [];
    const callbacks = []; let handlers = 0;
    window.send = (event, payload) => { for (const handler of window.listeners[event] || []) callbacks[handler]({ event, payload }); };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback: callback => { callbacks[++handlers] = callback; return handlers; },
      async invoke(command, value) {
        if (command === 'plugin:event|listen') { (window.listeners[value.event] ||= []).push(value.handler); return value.handler; }
        if (command === 'native_call') { window.natives.push([value.method, ...value.args]); return value.method === 'get-appearance' ? theme : null; }
        if (command !== 'host_call') return null;
        const result = await window.hostCall(value.method, value.args);
        if (result.error) throw result.error;
        return result.value;
      },
    };
  }, theme);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForSelector('.navList', { state: 'attached' }); // a narrow window folds the sidebar away
  listeners.add(value => page.evaluate(value => window.send('meeting-event', value), value).catch(() => {}));
  return page;
}
const meetings = async page => { await page.evaluate(() => window.send('edge-action', 'transcribe')); await page.getByRole('heading', { name: 'Meetings', exact: true }).waitFor(); };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const shot = async (page, name) => { if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const contrast = page => page.evaluate(async () => {
  await Promise.all(document.getAnimations().filter(animation => animation instanceof CSSTransition).map(animation => animation.finished.catch(() => {})));
  const luminance = color => { const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => { value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const solid = element => { for (let node = element; node; node = node.parentElement) { const color = getComputedStyle(node).backgroundColor; if (!/, 0\)$|, 0?\.\d+\)$|\/ 0?\.\d+\)$|transparent/.test(color) && color.startsWith('rgb')) return color; } return 'rgb(0, 0, 0)'; };
  return [...document.querySelectorAll('.meetingsPage :is(h1,h2,p,small,time,button,strong), .meetingNote :is(h2,p,span,time,button)')].filter(element => element.innerText?.trim() && element.offsetWidth && !element.disabled && getComputedStyle(element).color.startsWith('rgb')).map(element => {
    const [a, b] = [luminance(getComputedStyle(element).color), luminance(solid(element))].sort((x, y) => y - x);
    return { text: element.innerText.slice(0, 40), ratio: (a + .05) / (b + .05) };
  }).filter(item => item.ratio < 4.4);
});
try {
  const page = await open('dark');
  await meetings(page);
  await page.getByText('Finished meetings appear here', { exact: false }).waitFor();
  await button(page, 'Allow').click();
  await button(page, 'Allow').waitFor({ state: 'detached' });
  assert.deepEqual(calls.find(value => value.action === 'request-permission').kind, 'system-audio');
  await page.getByLabel('Add a spoken language').selectOption('sr');
  await button(page, 'Remove Serbian').waitFor();
  await page.getByLabel('Add a spoken language').selectOption('en');
  await button(page, 'Remove English').waitFor();
  assert.deepEqual((await service.call('status')).settings.languages, ['sr', 'en']);
  assert(!calls.some(value => value.action === 'start'), 'Opening the page and choosing languages records nothing.');

  await page.getByLabel('Meeting title').fill('Razgovor o beti');
  await page.getByLabel('Call audio').selectOption('42');
  await shot(page, 'start');
  await button(page, 'Start transcription').click();
  await page.getByRole('region', { name: 'Current meeting' }).waitFor();
  await button(page, 'Finish').waitFor();
  const start = calls.find(value => value.action === 'start');
  assert.equal(start.processId, 42); assert.equal(start.loopbackMode, 'process');
  for (const source of ['microphone', 'remote']) {
    const file = path.join(start.directory, `${source}-0-0-1000000.wav`); wav(file);
    service.nativeEvent({ type: 'chunk', sessionId: start.sessionId, source, index: 0, path: file, startMs: 0, endMs: 1000 });
  }
  await page.getByText('Napisaću predlog do petka.').waitFor();
  await page.evaluate(() => { for (let index = 0; index < 3; index++) window.send('meeting-level', { microphone: 1, remote: 0 }); });
  assert.equal(await page.locator('.meetingMeter[data-source=microphone] i').nth(2).evaluate(bar => bar.style.transform), 'scaleY(1)');
  await button(page, 'Mute me').click(); await page.getByText('You are muted').waitFor();
  await button(page, 'Pause').click(); await page.getByText('Paused, nothing is recorded').waitFor();
  await shot(page, 'paused');
  await button(page, 'Resume').click(); await button(page, 'Pause').waitFor();
  await shot(page, 'live');
  await button(page, 'Finish').click();
  const row = page.locator('.meetingRow').first();
  await row.getByText('Beta ide na sto ljudi').waitFor();
  assert.equal(await row.locator('.meetingTodo').innerText(), '1');
  assert.deepEqual(await contrast(page), []);

  // The note opens with the summary; tasks, evidence, search and the page editor work.
  await row.locator('.meetingRowTitle').click();
  await page.getByRole('heading', { name: 'Zadaci' }).waitFor();
  assert.equal(await page.locator('.meetingFacts').innerText().then(text => /Serbian/.test(text) && /English/.test(text)), true, 'Both spoken languages are named.');
  await shot(page, 'summary');
  await page.getByRole('checkbox', { name: 'Napisati predlog' }).click();
  await page.waitForFunction(() => document.querySelector('.meetingTasks input').checked);
  assert.deepEqual((await service.call('read', { id: start.sessionId })).actionStatus, [true]);
  await page.locator('.meetingTasks .meetingSource').click();
  await page.locator('.meetingTranscript article[data-highlighted=true]').getByText('Napisaću predlog').waitFor();
  await page.getByLabel('Search transcript').fill('hundred');
  assert.equal(await page.locator('.meetingTranscript article').count(), 1);
  assert.equal(await page.locator('.meetingTranscript mark').innerText(), 'hundred');
  await page.getByLabel('Search transcript').fill('');
  await shot(page, 'transcript');
  assert.deepEqual(await contrast(page), []);
  await page.getByRole('button', { name: 'Original' }).click();
  await page.locator('.meetingLanguageMenu').getByRole('button', { name: 'Remove English' }).waitFor();
  assert.deepEqual(await page.locator('.meetingLanguageMenu .meetingChip:not(.meetingChipAdd)').allInnerTexts().then(names => names.sort()), ['English', 'Serbian']);
  await page.keyboard.press('Escape');
  await button(page, 'Note').click();
  await page.waitForSelector('.noteProse');
  assert.equal(await page.locator('.notePageDesign').count(), 1);

  // Rename and delete from the list.
  await meetings(page);
  await row.hover(); await row.getByRole('button', { name: /^Actions for/ }).click(); await page.getByRole('menuitem', { name: 'Rename' }).click();
  await row.getByLabel('Meeting title').fill('Beta, dogovor'); await page.keyboard.press('Enter');
  await row.getByRole('button', { name: 'Beta, dogovor', exact: true }).waitFor();
  await row.hover(); await row.getByRole('button', { name: /^Actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Delete meeting' }).click(); await page.getByRole('menuitem', { name: 'Delete audio and transcript?' }).click();
  await page.getByText('Finished meetings appear here', { exact: false }).waitFor();
  assert((await notes.read(start.sessionId).catch(() => null)) === null && (await notes.list()).items.some(item => item.label === 'Meetings'), 'The note stays in Notes.');

  await button(page, 'Meeting settings').click();
  await page.getByRole('switch', { name: 'Keep the audio' }).click();
  await page.waitForFunction(() => !document.querySelector('[aria-label="Keep the audio"]').checked);
  await page.getByLabel('Summary language').selectOption('sr');
  await page.getByLabel('Translate every transcript').selectOption('en');
  await page.waitForFunction(() => document.querySelector('[aria-label="Translate every transcript"]').value === 'en');
  const { settings } = await service.call('status');
  assert.deepEqual([settings.retainAudio, settings.summaryLanguage, settings.translateTo], [false, 'sr', 'en']);
  await shot(page, 'settings');
  assert.deepEqual(await contrast(page), []);

  // Every theme stays readable, and a narrow window has no sideways scrolling.
  await Promise.all(['light', 'static-white', 'static-black'].map(async theme => { const other = await open(theme); await meetings(other); await other.getByLabel('Meeting title').waitFor(); await shot(other, `start-${theme}`); assert.deepEqual(await contrast(other), [], theme); await other.close(); }));
  const narrow = await open('dark', 520); await meetings(narrow); await narrow.getByLabel('Meeting title').waitFor();
  assert.equal(await narrow.locator('.meetingsPage').evaluate(element => element.scrollWidth <= element.clientWidth), true);
  assert.deepEqual(errors, []);
  console.log('MEETING_UI_OK permission, languages, start, levels, mute, pause, live text, finish, list, summary, tasks, evidence, search, rename, delete, settings, four themes, narrow window');
} finally { await browser.close(); server.close(); await service.close(); await notes.close(); }
