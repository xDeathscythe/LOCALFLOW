// The meeting abilities in the built interface (npm run build:release), in headless Chromium against the real meeting host
// and notes store in a temporary folder: the /meet block in a page, skills, kinds of summary, tasks, uploading a recording,
// joining from the calendar, filters of the Meetings page, settings, saving the audio and Filed in. Only the recorder,
// speech recognition and the language model are stand-ins. Nothing opens on the screen.
//   node tests/meeting-block-ui.test.mjs [--windows]      MEETING_UI_SHOTS=<folder> keeps pictures
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createNotesService } from '../host/notes-service.mjs';
import { createMeetingService } from '../host/meetings/session.mjs';
import { meetingCalendarEvents } from '../host/meetings/calendar-events.mjs';

const root = path.resolve('runtime/release-ui'), directory = fs.mkdtempSync(path.join(os.tmpdir(), 'localflow-meeting-block-ui-')), shots = process.env.MEETING_UI_SHOTS;
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync(path.resolve('runtime/browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = path.resolve('runtime/browsers');
const { chromium } = await import('playwright');
const windows = process.argv.includes('--windows'), form = windows ? 'windows' : 'mac';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http.createServer((request, response) => {
  const file = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

function wav(file, seconds = 1) {
  const bytes = Buffer.alloc(44 + seconds * 32000);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40);
  for (let at = 44; at < bytes.length; at += 2) bytes.writeInt16LE(4000, at);
  fs.writeFileSync(file, bytes);
}
const spoken = { 'microphone-0': 'I will send the proposal on Friday.', 'remote-0': 'Great, then the beta goes to a hundred people.' };
const label = Object.fromEntries(['overview', 'keyPoints', 'topics', 'decisions', 'actions', 'openQuestions', 'nextSteps', 'transcript', 'microphone', 'remote', 'owner', 'dueDate'].map(key => [key, key]));
const summaries = [];
const summarize = async ({ session, segments, kind, ownNotes }) => {
  summaries.push({ kind, ownNotes });
  const at = source => [(segments.find(segment => segment.source === source) || segments[0]).id], point = (text, source) => ({ text, evidence: at(source) });
  return { title: session.title, language: 'en', labels: { ...label, actions: 'Action items', decisions: 'Decisions' }, overview: [point(`The beta goes to a hundred people${kind === 'sales' ? ', the customer agreed' : ''}.`, 'remote'), ...(ownNotes ? [{ text: 'The budget is 40k.', evidence: ['own-notes'] }] : [])], keyPoints: [],
    topics: [{ title: 'Beta', points: [point('A hundred people get the beta.', 'remote')] }], decisions: [point('Beta for a hundred people.', 'remote')], actions: [{ ...point('Send the proposal', 'microphone'), owner: null, dueDate: 'Friday', ownerQuote: null, dueQuote: 'on Friday' }], openQuestions: [], nextSteps: [] };
};
const ask = async ({ payload }) => ({ title: payload.request.startsWith('Catch') ? 'Where things stand' : 'Answer', points: [{ text: 'The beta goes to a hundred people.', evidence: [payload.transcript.at(-1).id], owner: null, dueDate: null }] });
const notes = createNotesService(directory, () => {}), calls = [], dialogs = { open: [], save: [] }, listeners = new Set(), publish = value => { for (const listener of listeners) void listener(value); };
let capture = null;
const native = async (method, value) => {
  if (method === 'open-dialog') return dialogs.open.shift() ?? [];
  if (method === 'save-dialog') return dialogs.save.shift() ?? null;
  calls.push(value);
  if (value.action === 'detect') return { candidates: [] };
  if (['probe', 'sources'].includes(value.action)) return { supported: true, platform: windows ? 'windows' : 'macos', permissions: { microphone: 'granted', systemAudio: 'granted' }, processLoopback: true, devices: [{ id: 'mic', label: 'Test microphone', source: 'microphone', default: true }], sessions: [{ processId: 42, application: 'Fixture call', source: 'remote' }], candidates: [], warnings: [] };
  if (value.action === 'status') return capture || { state: 'idle' };
  if (value.action === 'start') return capture = { ...value, state: 'recording', elapsedMs: 0, sources: ['microphone', 'remote'].map(source => ({ source, available: true })) };
  if (value.action === 'pause' || value.action === 'resume') return capture = { ...capture, state: value.action === 'pause' ? 'paused' : 'recording' };
  if (value.action === 'mute') return { ...capture, muted: value.muted };
  if (value.action === 'stop') { const last = { ...capture, state: 'stopped' }; capture = null; return last; }
  return null;
};
const transcription = { isBusy: () => false, cancel() {}, async send(_, { path: file, options }) {
  if (options.window) return { rawText: 'x', language: 'en', duration: 30, fileDuration: 30, segments: [{ start: 1, end: 4, text: 'Thanks for joining the interview.', language: 'en' }] };
  const text = spoken[path.basename(file).split('-').slice(0, 2).join('-')];
  return { rawText: text, language: 'en', segments: [{ start: 0, end: 1, text, language: 'en' }] };
} };
const service = await createMeetingService({ directory, notes, native, transcription, summarize, ask, runAgent: async () => {}, familiar: Promise.resolve(['en']), pollMs: 1e6, notify: publish });
const soon = Date.now() + 5 * 60_000, upcoming = [{ id: 'e1', calendarId: 'work', status: 'confirmed', summary: 'Weekly sync', start: { dateTime: new Date(soon).toISOString() }, end: { dateTime: new Date(soon + 30 * 60_000).toISOString() }, hangoutLink: 'https://meet.example.test/abc-defg', recurringEventId: 'weekly', attendees: [{ email: 'me@example.test', self: true }, { email: 'ana@example.test', displayName: 'Ana' }] }];
await service.call('calendar-events', { events: meetingCalendarEvents(upcoming) });
const account = { status: 'ready', error: '', user: { id: 'u', name: 'Test' }, calendar: { enabled: true, available: true, status: 'ready', error: '', calendars: [], selected: [] }, upcoming, devices: [], computers: [], remote: {}, sync: {} };
const agents = [{ id: 'agent-1', name: 'Follow-up writer', instructions: 'Write a follow-up.', pages: 'all', write: true, approval: 'ask', web: false, trigger: { type: 'manual' }, createdAt: 1, running: false }];
const browser = await chromium.launch(), errors = [];
async function open(theme, width = 1180) {
  const page = await browser.newPage({ viewport: { width, height: 860 } });
  page.setDefaultTimeout(10_000);
  page.on('pageerror', error => { if (error.message !== 'Unknown notes operation.') errors.push(error.message); });
  await page.exposeFunction('hostCall', async (method, args) => {
    try {
      if (method === 'meeting-call') return { value: await service.call(args[0], args[1] ?? {}) };
      if (method === 'account-call') return { value: account };
      if (method === 'notes-call') return { value: args[0] === 'agentList' ? agents : await notes.call(args[0], args[1] ?? {}) };
      if (method.startsWith('notes-') && notes[method.slice(6)]) return { value: await notes[method.slice(6)](...args) };
      return { value: method === 'get-shortcuts' ? {} : null };
    } catch (error) { return { error: error.message }; }
  });
  await page.addInitScript(([theme, form]) => {
    Object.defineProperty(navigator, 'platform', { get: () => form === 'mac' ? 'MacIntel' : 'Win32' });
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
  }, [theme, form]);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForSelector('.navList', { state: 'attached' });
  listeners.add(value => page.evaluate(value => window.send('meeting-event', value), value).catch(() => {}));
  return page;
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const shot = async (page, name) => { if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, `${form}-${name}.png`) }); } };
const openNote = async (page, noteId) => { await page.evaluate(noteId => window.send('meeting-event', { type: 'meeting-open-note', noteId }), noteId); await page.waitForFunction(id => document.querySelector(`.richNoteEditor[data-note-id="${id}"] .noteProse`)?.editor, noteId); };
const meetings = async page => { await page.evaluate(() => window.send('edge-action', 'transcribe')); await page.getByRole('heading', { name: 'Meetings', exact: true }).waitFor(); };
const contrast = (page, scope) => page.evaluate(async scope => {
  await Promise.all(document.getAnimations().filter(animation => animation instanceof CSSTransition).map(animation => animation.finished.catch(() => {})));
  const luminance = color => { const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => { value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const solid = element => { for (let node = element; node; node = node.parentElement) { const color = getComputedStyle(node).backgroundColor; if (!/, 0\)$|, 0?\.\d+\)$|\/ 0?\.\d+\)$|transparent/.test(color) && color.startsWith('rgb')) return color; } return 'rgb(0, 0, 0)'; };
  return [...document.querySelectorAll(`${scope} :is(h2,h3,p,small,time,button,strong,span,li)`)].filter(element => element.innerText?.trim() && element.offsetWidth && !element.disabled && element.children.length === 0 && getComputedStyle(element).color.startsWith('rgb')).map(element => {
    const [a, b] = [luminance(getComputedStyle(element).color), luminance(solid(element))].sort((x, y) => y - x);
    return { text: element.innerText.slice(0, 40), ratio: (a + .05) / (b + .05) };
  }).filter(item => item.ratio < 4.4);
}, scope);
const chunks = start => { for (const source of ['microphone', 'remote']) { const file = path.join(start.directory, `${source}-0-0-1000000.wav`); wav(file); service.nativeEvent({ type: 'chunk', sessionId: start.sessionId, source, index: 0, path: file, startMs: 0, endMs: 1000 }); } };

try {
  const page = await open('dark'), host = await notes.create({ kind: 'note', label: 'Weekly planning', content: 'Agenda for the week.' });
  const tasks = await notes.create({ kind: 'database', label: 'Tasks' });
  await openNote(page, host.id);

  // /meet makes the block; the menu shows it under its usual name.
  await page.locator('.noteProse').click(); await page.keyboard.press(windows ? 'Control+End' : 'Meta+ArrowDown'); await page.keyboard.press('Enter');
  await page.keyboard.type('/meet'); await page.locator('.noteTriggerMenu').getByText('Meeting notes', { exact: true }).waitFor();
  await page.keyboard.press('Enter');
  const block = page.locator('.meetingBlock');
  await block.getByRole('button', { name: 'Start transcribing' }).waitFor();
  assert(!calls.some(value => value.action === 'start'), 'Inserting the block records nothing.');
  await shot(page, 'block-empty');
  assert.deepEqual(await contrast(page, '.meetingBlock'), []);

  // Starting records first, then links the block; what is typed inside reaches the meeting.
  await block.getByLabel('Call audio').selectOption('42');
  await block.getByRole('button', { name: 'Start transcribing' }).click();
  await block.getByText(/Transcribing · /).waitFor();
  const start = calls.find(value => value.action === 'start'); assert.deepEqual([start.processId, start.loopbackMode], [42, 'process']);
  const linked = await page.evaluate(() => document.querySelector('.noteProse').editor.getJSON().content.find(node => node.type === 'meetingBlock').attrs.meetingId);
  assert.equal(linked, start.sessionId);
  assert.equal((await service.call('read', { id: linked })).session.title, 'Weekly planning', 'The meeting is named after the page.');
  await block.locator('.meetingBlockNotes p').first().click(); await page.keyboard.type('Budget is 40k');
  for (let i = 0; i < 60 && !(await service.call('read', { id: linked })).typedNotes.includes('Budget is 40k'); i++) await page.waitForTimeout(100);
  assert.equal((await service.call('read', { id: linked })).typedNotes, 'Budget is 40k');
  chunks(start);
  await block.getByRole('button', { name: 'Transcript', exact: true }).click();
  await block.getByText('I will send the proposal on Friday.').waitFor();
  await block.getByRole('button', { name: 'Catch me up' }).click();
  await block.getByRole('article', { name: 'Where things stand' }).waitFor();
  await shot(page, 'block-recording');
  await block.getByRole('button', { name: 'Add the answer to the notes' }).click();
  await block.locator('.meetingBlockNotes').getByText('Where things stand').waitFor();
  await button(page, 'Pause').click(); await block.getByText(/Paused · /).waitFor();
  await button(page, 'Resume').click(); await block.getByText(/Transcribing · /).waitFor();

  // Finish: the summary reads the typed notes and cites them; another kind writes it again.
  await block.getByRole('button', { name: 'Finish' }).click();
  await block.getByRole('heading', { name: 'Action items' }).waitFor();
  assert.match(summaries.at(-1).ownNotes, /Budget is 40k/);
  await block.getByText('Your notes').first().waitFor();
  await block.getByLabel('Kind of summary').selectOption('sales');
  await block.getByText('the customer agreed', { exact: false }).waitFor();
  assert.equal(summaries.at(-1).kind, 'sales');
  await shot(page, 'block-summary');
  assert.deepEqual(await contrast(page, '.meetingBlock'), []);

  // Tasks into a database, from the block.
  await block.getByRole('button', { name: 'Make tasks' }).click();
  await block.getByLabel('Database for the tasks').selectOption(tasks.id);
  await block.getByRole('button', { name: 'Add tasks' }).click();
  await block.getByText('Added 1 task to Tasks.').waitFor();
  assert.deepEqual((await notes.databaseRead(tasks.id)).rows.map(row => row.values.title), ['Send the proposal']);

  // Markdown keeps the block, its meeting and the notes; the page opens again with the same block.
  for (let i = 0; i < 40 && !(await notes.read(host.id)).content.includes('data-type="meeting"'); i++) await page.waitForTimeout(100);
  const saved = (await notes.read(host.id)).content;
  assert.match(saved, new RegExp(`<div data-type="meeting" data-attrs='\\{"meetingId":"${linked}"[^']*'>[\\s\\S]*Budget is 40k[\\s\\S]*</div>`));
  const again = await open('light', 760); await openNote(again, host.id);
  const reopened = again.locator('.meetingBlock');
  await reopened.getByRole('heading', { name: 'Action items' }).waitFor();
  await reopened.getByRole('button', { name: 'Notes', exact: true }).click(); await reopened.locator('.meetingBlockNotes').getByText('Budget is 40k').waitFor();
  // Read back from Markdown, the block is the same node as before: same meeting, same notes.
  const roundTrip = await again.evaluate(() => { const editor = document.querySelector('.noteProse').editor, markdown = editor.getMarkdown(), parsed = editor.markdown.parse(markdown).content.find(node => node.type === 'meetingBlock'); let current; editor.state.doc.forEach(node => { if (node.type.name === 'meetingBlock') current = node; }); return { markdown, same: Boolean(parsed && current && editor.schema.nodeFromJSON(parsed).eq(current)) }; });
  assert(roundTrip.same, `The block reads back as written:\n${roundTrip.markdown}`);
  await reopened.getByRole('button', { name: 'Summary', exact: true }).click();
  await shot(again, 'block-light-narrow');
  assert.deepEqual(await contrast(again, '.meetingBlock'), []);
  assert.equal(await again.locator('.noteDocumentScroll').evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'A narrow window has no sideways scrolling.');
  await again.close();

  // The meeting page: More → save the audio; Filed in the meetings database made in settings.
  await meetings(page);
  await button(page, 'Meeting settings').click();
  const pane = page.locator('.meetingSettings');
  await pane.getByLabel('Kind of summary').selectOption('standup');
  await pane.getByLabel('Own instructions').fill('Start with the decisions.'); await pane.getByLabel('Notice for the others').click();
  await pane.getByLabel('Notice for the others').fill('This call is transcribed on my computer.'); await pane.getByLabel('Kind of summary').click();
  await pane.getByLabel('Agent after a meeting').selectOption('agent-1');
  await button(pane, 'Make a meetings database').click();
  await pane.getByLabel('File new meetings in').waitFor();
  let { settings, consent } = await service.call('status');
  assert.deepEqual([settings.summaryKind, settings.summaryInstructions, consent, settings.afterAgent, settings.fileIn, Boolean(settings.databaseId)], ['standup', 'Start with the decisions.', 'This call is transcribed on my computer.', 'agent-1', 'database', true]);
  await shot(page, 'settings');
  assert.deepEqual(await contrast(page, '.meetingSettings'), []);
  await pane.getByLabel('Agent after a meeting').selectOption(''); await pane.getByLabel('File new meetings in').selectOption('folder');
  await button(page, 'Back to meetings').click();

  // Copy notice puts the text on the clipboard; join opens the link and asks, recording nothing.
  await button(page, 'Copy notice').click();
  await page.waitForFunction(() => window.natives.some(([method, text]) => method === 'copy-text' && text === 'This call is transcribed on my computer.'));
  await page.getByRole('button', { name: 'Join Weekly sync' }).click();
  await page.waitForFunction(() => window.natives.some(([method, url]) => method === 'open-url' && url === 'https://meet.example.test/abc-defg'));
  await page.getByText('Scheduled now').waitFor();
  assert.equal(calls.filter(value => value.action === 'start').length, 1, 'Joining records nothing.');
  await button(page, 'Not now').click();

  // Uploading a recording makes a meeting with transcript and summary.
  const upload = path.join(directory, 'Interview with Ana.wav'); wav(upload, 2); dialogs.open.push([upload]);
  await button(page, 'Upload a recording').click();
  const row = page.locator('.meetingRow', { hasText: 'Interview with Ana' });
  await row.getByText('The beta goes to a hundred people', { exact: false }).waitFor();
  // Two more meetings, so the history has its filters.
  for (const title of ['Retro', 'Planning']) { const { active } = await service.call('start', { loopbackMode: 'system', title }); chunks({ directory: path.join(directory, 'meetings', active.id, 'audio'), sessionId: active.id }); await service.call('stop'); }
  await page.locator('.meetingRow', { hasText: 'Planning' }).getByText('The beta goes', { exact: false }).waitFor();
  const showFilter = page.getByRole('combobox', { name: 'Show', exact: true });
  const groupFilter = page.getByRole('combobox', { name: 'Group', exact: true });
  const timeFilter = page.getByRole('combobox', { name: 'Time', exact: true });
  await showFilter.selectOption('uploaded');
  assert.deepEqual(await page.locator('.meetingRowTitle').allInnerTexts(), ['Interview with Ana']);
  await showFilter.selectOption('all'); await groupFilter.selectOption('app');
  assert.deepEqual(await page.locator('.meetingHistory > section > h2').allInnerTexts().then(names => names.map(name => name.replace(/\d+$/, '').trim()).sort()), ['All computer audio', 'Fixture call', 'Uploaded recordings']);
  await showFilter.selectOption('open');
  // The summary of any of them may be the last to come.
  await page.waitForFunction(() => document.querySelectorAll('.meetingRow').length === 4, null, { timeout: 15_000 }).catch(() => {});
  assert.equal(await page.locator('.meetingRow').count(), 4, 'Every meeting here has an open action item.');
  await timeFilter.selectOption('week'); await groupFilter.selectOption('week');
  await page.getByRole('heading', { name: /This week/ }).waitFor();
  await shot(page, 'history');
  assert.deepEqual(await contrast(page, '.meetingsPage'), []);
  await showFilter.selectOption('all'); await timeFilter.selectOption('any'); await groupFilter.selectOption('day');

  // From the note of the uploaded meeting: save it as it was, then file it in the meetings database.
  await row.locator('.meetingRowTitle').click();
  await page.locator('.meetingFacts').getByText('Interview with Ana.wav').waitFor();
  await page.locator('.meetingTranscript, .meetingSummary').first().waitFor();
  await button(page, 'More for this meeting').click();
  const copy = path.join(directory, 'saved interview'); dialogs.save.push(copy);
  await button(page, 'Save the audio…').click();
  for (let i = 0; i < 40 && !fs.existsSync(`${copy}.wav`); i++) await page.waitForTimeout(100);
  assert.deepEqual(fs.readFileSync(`${copy}.wav`), fs.readFileSync(upload));
  await page.getByRole('group', { name: 'More for this meeting' }).getByText('Saved.').waitFor();
  await page.getByLabel('Filed in').selectOption(settings.databaseId);
  const uploaded = (await service.call('status')).sessions.find(session => session.imported);
  for (let i = 0; i < 40 && !(await notes.databaseRead(settings.databaseId)).rows.some(item => item.pageId === uploaded.noteId); i++) await page.waitForTimeout(100);
  assert((await notes.databaseRead(settings.databaseId)).rows.find(item => item.pageId === uploaded.noteId).values['meeting-date']);
  await button(page, 'Transcript').click();
  await page.locator('.meetingTranscript header').getByText('Recording').first().waitFor();
  await shot(page, 'uploaded');

  // Every theme stays readable on the Meetings page.
  for (const theme of ['light', 'static-white', 'static-black']) {
    const other = await open(theme); await meetings(other); await other.locator('.meetingRow').first().waitFor();
    await shot(other, `meetings-${theme}`); assert.deepEqual(await contrast(other, '.meetingsPage'), [], theme);
    await openNote(other, host.id); await other.locator('.meetingBlock .meetingSummary').waitFor(); await shot(other, `block-${theme}`); assert.deepEqual(await contrast(other, '.meetingBlock'), [], `block ${theme}`); await other.close();
  }
  assert.deepEqual(errors, []);
  console.log(`MEETING_BLOCK_UI_OK (${form}): /meet block, start before linking, typed notes in the summary, live transcript, catch me up into the notes, pause, finish, notes cited, kind of summary, tasks to a database, Markdown round trip, reopened page, settings, copy notice, join and offer, upload, filters and grouping, save audio, filed in, four themes, narrow window`);
} finally { await browser.close(); server.close(); await service.close(); await notes.close(); }
