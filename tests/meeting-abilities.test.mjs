// The meeting abilities beyond recording: kinds of summary and typed notes, skills, tasks, uploaded recordings, one audio
// file, the meetings database, joining from the calendar and the agent after a meeting. Real notes store, stand-in AI and audio.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMeetingService, DEFAULT_CONSENT } from '../host/meetings/session.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { summarizeMeeting, summaryGuidance, validateMeetingSummary, OWN_NOTES } from '../host/meetings/summary.mjs';
import { runMeetingSkill, skillPayload } from '../host/meetings/skills.mjs';
import { mixMeetingAudio, readWav, wavDurationMs } from '../host/meetings/audio.mjs';
import { meetingCalendarEvents, joinLink } from '../host/meetings/calendar-events.mjs';
import { meetingValues } from '../host/meetings/database.mjs';
import { meetingMarkdown } from '../host/meetings/notes.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(read, predicate, what) { const end = Date.now() + 15_000; while (Date.now() < end) { const value = await read(); if (predicate(value)) return value; await delay(15); } throw new Error(`Did not settle: ${what}`); }
const directory = mkdtempSync(join(tmpdir(), 'localflow-meeting-abilities-'));
/** A 16-bit PCM WAV with a constant level, optionally with a LIST chunk before the data. */
function wav(path, { rate = 16000, channels = 1, seconds = 1, level = 0.25, list = false } = {}) {
  const frames = Math.round(rate * seconds), data = Buffer.alloc(frames * channels * 2), extra = list ? Buffer.concat([Buffer.from('LIST'), Buffer.from([4, 0, 0, 0]), Buffer.from('INFO')]) : Buffer.alloc(0);
  for (let index = 0; index < frames * channels; index++) data.writeInt16LE(Math.round(level * 32767), index * 2);
  const head = Buffer.alloc(36); head.write('RIFF'); head.writeUInt32LE(36 + extra.length + 8 + data.length - 8 + 8, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * channels * 2, 28); head.writeUInt16LE(channels * 2, 32); head.writeUInt16LE(16, 34);
  const tag = Buffer.alloc(8); tag.write('data'); tag.writeUInt32LE(data.length, 4);
  writeFileSync(path, Buffer.concat([head, extra, tag, data]));
}
const point = (text, evidence) => ({ text, evidence });
const labels = Object.fromEntries(['overview', 'keyPoints', 'topics', 'decisions', 'actions', 'openQuestions', 'nextSteps', 'transcript', 'microphone', 'remote', 'owner', 'dueDate'].map(key => [key, key]));
const summaryOf = (segments, extra = {}) => ({ title: 'Plan', language: 'en', labels, overview: [point('We ship in March.', [segments[0].id])], topics: [{ title: 'Launch', points: [point('March launch.', [segments[0].id])] }], keyPoints: [], decisions: [point('Ship in March.', [segments[0].id])],
  actions: [{ ...point('Write the release notes', [segments[0].id]), owner: null, dueDate: null, ownerQuote: null, dueQuote: null }, { ...point('Book the venue', [segments[0].id]), owner: null, dueDate: null, ownerQuote: null, dueQuote: null }], openQuestions: [], nextSteps: [], ...extra });

// Kinds of summary and the user's own notes as a source.
{
  assert.deepEqual(summaryGuidance('auto'), {}); assert.equal(summaryGuidance('sales').summaryKind, 'sales'); assert.match(summaryGuidance('standup').kindInstructions, /blocks/);
  assert.deepEqual(summaryGuidance('own', '  Only decisions, in bullet points.  '), { summaryKind: 'own', kindInstructions: 'Only decisions, in bullet points.' }); assert.deepEqual(summaryGuidance('own', ''), {});
  const segments = [{ id: 'remote-0-0', source: 'remote', startMs: 0, endMs: 1000, text: 'We ship in March.', language: 'en' }];
  const fromNotes = summaryOf(segments, { overview: [point('Budget is 40k, as noted.', [OWN_NOTES])] });
  assert.throws(() => validateMeetingSummary(structuredClone(fromNotes), segments), /missing transcript segment/, 'Without notes nothing may cite them.');
  assert.equal(validateMeetingSummary(structuredClone(fromNotes), segments, 'Budget 40k').overview[0].evidence[0], OWN_NOTES);
  const payloads = [];
  const summary = await summarizeMeeting({ session: { startedAt: 0, title: 'Call', calendarEvent: { title: 'Weekly', attendees: ['Ana'], joinUrl: 'https://meet.example/x' } }, segments, kind: 'sales', ownNotes: 'Budget 40k', ask: async ({ payload }) => { payloads.push(payload); return fromNotes; } });
  assert.equal(summary.overview[0].text, 'Budget is 40k, as noted.');
  assert.deepEqual([payloads[0].summaryKind, payloads[0].ownNotes, payloads[0].calendarEvent], ['sales', 'Budget 40k', { title: 'Weekly', attendees: ['Ana'] }]);
  assert.match(payloads[0].kindInstructions, /customer/);
  const markdown = meetingMarkdown({ id: 'x', noteId: 'n', startedAt: 0, elapsedMs: 1000, imported: { name: 'call.m4a' } }, segments, summary);
  assert(!markdown.includes('own-notes') && markdown.includes('call\\.m4a') && markdown.includes('Recording'), 'Notes are cited without a dead link; an upload says where it came from.');
}

// Skills: one bounded request, evidence checked, asked again once.
{
  const segments = Array.from({ length: 400 }, (_, index) => ({ id: `remote-${index}-0`, source: 'remote', startMs: index * 1000, endMs: index * 1000 + 900, text: `Sentence number ${index} `.repeat(10) }));
  const { payload, evidence } = skillPayload({ skill: 'catch-up', session: { title: 'Long', spoken: [{ language: 'de', share: 1 }] }, segments, ownNotes: 'mine' });
  assert(JSON.stringify(payload).length < 48000 && payload.earlierPartLeftOut && payload.transcript.at(-1).id === 'remote-399-0', 'Catch me up reads the newest part.');
  assert.equal(payload.summaryLanguage, 'de'); assert(evidence.has(OWN_NOTES));
  let asked = 0;
  const answer = await runMeetingSkill({ skill: 'decisions', session: { title: 'Long' }, segments, ask: async ({ payload }) => { asked++; return { title: 'Decisions', points: [{ text: 'Ship it', evidence: [asked === 1 ? 'remote-0-0' : payload.transcript.at(-1).id], owner: null, dueDate: null }] }; } });
  assert.equal(asked, 2, 'A citation outside the request is asked again.'); assert.equal(answer.points[0].text, 'Ship it');
  await assert.rejects(runMeetingSkill({ skill: 'sing', session: {}, segments }), /Unknown/);
  await assert.rejects(runMeetingSkill({ skill: 'tasks', session: {}, segments: [] }), /Nothing/);
}

// One audio file: both sides at their place on the clock, a pause stays silent, other rates and channels are converted.
{
  const microphone = join(directory, 'microphone.wav'), remote = join(directory, 'remote.wav'), out = join(directory, 'mixed.wav');
  wav(microphone, { rate: 16000, seconds: 2, level: 0.25, list: true }); wav(remote, { rate: 48000, channels: 2, seconds: 1, level: 0.25 });
  assert.equal(Math.round(wavDurationMs(microphone)), 2000); assert.equal(readWav(remote).channels, 2);
  const result = await mixMeetingAudio([{ path: microphone, startMs: 0, endMs: 2000 }, { path: remote, startMs: 1000, endMs: 2000 }, { path: microphone, startMs: 5000, endMs: 7000 }], out, { blockSeconds: 1 });
  const mixed = readWav(out), sample = seconds => mixed.data.readInt16LE(Math.round(seconds * mixed.rate) * 2) / 32768;
  assert.deepEqual([mixed.rate, mixed.channels, mixed.frames, result.durationMs], [24000, 1, 7 * 24000, 7000]);
  assert(Math.abs(sample(0.5) - 0.25) < 0.01 && Math.abs(sample(1.5) - 0.5) < 0.01 && sample(3.5) === 0 && Math.abs(sample(6) - 0.25) < 0.01, 'Levels add up where both sides speak.');
  await assert.rejects(mixMeetingAudio([], out), /no audio/);
}

// Calendar: who is invited, the link to join and the series; only https links count.
{
  const event = (extra = {}) => ({ id: 'e1', calendarId: 'work', summary: 'Weekly', start: { dateTime: '2026-12-28T09:00:00Z' }, end: { dateTime: '2026-12-28T09:30:00Z' }, attendees: [{ email: 'me@example.test', self: true }, { email: 'ana@example.test', displayName: 'Ana' }, { email: 'room@example.test', resource: true }, { email: 'ben@example.test', responseStatus: 'declined' }], ...extra });
  const [found] = meetingCalendarEvents([event({ hangoutLink: 'https://meet.example.test/abc', recurringEventId: 'series-1' })]);
  assert.deepEqual([found.attendees, found.joinUrl, found.seriesId], [['Ana'], 'https://meet.example.test/abc', 'work:series-1']);
  assert.equal(joinLink({ conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:+1' }, { entryPointType: 'video', uri: 'https://video.example.test/1' }] } }), 'https://video.example.test/1');
  assert.equal(joinLink({ hangoutLink: 'javascript:alert(1)' }), ''); assert.equal(meetingCalendarEvents([event({ hangoutLink: 'http://plain.example.test' })])[0].joinUrl, undefined);
  assert.deepEqual(meetingValues({ startedAt: Date.UTC(2026, 0, 2, 10), calendarEvent: { title: 'Weekly', seriesId: 's', attendees: ['Ana', 'Ana', ''] } })['meeting-attendees'], ['Ana']);
  assert.equal(meetingValues({ startedAt: 0, calendarEvent: { title: 'One-off' } })['meeting-series'], null, 'Only a repeating event makes a series.');
}

// The service, with the real notes store.
const notes = createNotesService(directory, () => {});
const calls = [], jobs = [], summaries = [], agentRuns = [], dialogs = { open: [], save: [] };
let captured = null;
const native = async (method, params) => {
  if (method === 'open-dialog') { calls.push(['open-dialog', params]); return dialogs.open.shift() ?? []; }
  if (method === 'save-dialog') { calls.push(['save-dialog', params]); return dialogs.save.shift() ?? null; }
  calls.push(params);
  if (params.action === 'detect') return { candidates: [] };
  if (params.action === 'status') return { state: 'idle' };
  if (params.action === 'start') { captured = { ...params, chunks: [] }; return { state: 'recording', sources: [] }; }
  if (params.action === 'stop') return { state: 'stopped', elapsedMs: 2000, chunks: captured.chunks };
  return {};
};
// An uploaded file is 15 minutes long: the worker reads it in a first part of 10 minutes and a second of 5.
const transcription = { isBusy: () => false, cancel() {}, async send(action, { path, options }) {
  jobs.push({ path, options });
  if (options.window) { const start = options.window.start, duration = start === 0 ? 600 : 300; return { rawText: 'x', language: 'en', duration, fileDuration: 900, segments: [{ start: 1, end: 3, text: `Part from ${start} s.`, language: 'en' }] }; }
  return { rawText: 'x', language: 'en', heard: { en: 1 }, segments: [{ start: 0, end: 0.9, text: path.includes('microphone') ? 'I will write the release notes.' : 'We ship in March.', language: 'en' }] };
} };
const summarize = async ({ session, segments, kind, ownNotes }) => { summaries.push({ kind, ownNotes }); return validateMeetingSummary(summaryOf(segments, { title: session.title }), segments, ownNotes); };
const ask = async ({ payload }) => ({ title: 'Catching up', points: [{ text: `So far: ${payload.transcript.length} parts`, evidence: [payload.transcript[0].id], owner: null, dueDate: null }] });
const service = await createMeetingService({ directory, notes, native, transcription, summarize, ask, runAgent: async value => { agentRuns.push(value); }, familiar: Promise.resolve(['en']), pollMs: 1e6 });
const call = (method, value) => service.call(method, value), status = () => call('status');
const sessionOf = async id => (await status()).sessions.find(session => session.id === id);
async function meeting(value = {}) {
  const { active } = await call('start', { loopbackMode: 'system', ...value });
  for (const [index, source] of ['microphone', 'remote'].entries()) { const path = join(captured.directory, `${source}-0-${index * 500000}-${index * 500000 + 1000000}.wav`); wav(path, { rate: source === 'remote' ? 48000 : 16000, channels: source === 'remote' ? 2 : 1 }); const chunk = { type: 'chunk', sessionId: active.id, source, index: 0, path, startMs: index * 500, endMs: index * 500 + 1000 }; captured.chunks.push(chunk); service.nativeEvent(chunk); }
  return active.id;
}
try {
  // Settings of earlier versions open with the new defaults; every new setting is checked.
  let { settings, consent } = await status();
  assert.deepEqual([settings.summaryKind, settings.summaryInstructions, settings.afterAgent, settings.fileIn, settings.databaseId, consent], ['auto', '', null, 'folder', null, DEFAULT_CONSENT]);
  ({ consent } = await call('configure', { consentText: 'This call is transcribed on my computer.' })); assert.equal(consent, 'This call is transcribed on my computer.');
  ({ consent, settings } = await call('configure', { consentText: '' })); assert.deepEqual([consent, settings.consentText], [DEFAULT_CONSENT, '']);
  await assert.rejects(call('configure', { consentText: 'x'.repeat(2001) }), /2000/); await assert.rejects(call('configure', { summaryKind: 'poem' }), /kind/);
  await assert.rejects(call('configure', { afterAgent: '../x' }), /agent/); await assert.rejects(call('configure', { fileIn: 'database' }), /database first/);
  await call('configure', { summaryKind: 'team', summaryInstructions: 'Keep it short.' });

  // A first meeting: no agent starts while none is chosen; typed notes and the user's own text in the note reach the summary.
  const first = await meeting({ title: 'Release' });
  await call('typed-notes', { id: first, text: 'Typed in the block: venue?', pageId: 'host-page-1' });
  await assert.rejects(call('typed-notes', { id: first, text: 'x'.repeat(20_001) }), /too long/);
  await call('stop');
  let done = await until(() => sessionOf(first), value => value.summaryState === 'ready', 'first summary');
  assert.equal(agentRuns.length, 0, 'Off at first.'); assert.deepEqual(summaries.at(-1), { kind: 'team', ownNotes: 'Typed in the block: venue?' });
  assert.equal(done.typedNotes, undefined, 'Typed notes stay out of the state every window receives.'); assert.equal((await call('read', { id: first })).typedNotes, 'Typed in the block: venue?');
  const note = await notes.read(done.noteId); await notes.save({ ...note, content: `My own line about the budget.\n\n${note.content}`, document: undefined });
  await call('retry', { id: first, kind: 'standup' }); await assert.rejects(call('retry', { id: first, kind: 'nope' }), /kind/);
  await until(() => sessionOf(first), value => value.summaryState === 'ready' && summaries.length === 2, 'summary again');
  assert.deepEqual(summaries.at(-1), { kind: 'standup', ownNotes: 'Typed in the block: venue?\n\nMy own line about the budget.' });

  // Skills over the transcript, and tasks into a database, once.
  const skill = await call('skill', { id: first, skill: 'catch-up' }); assert.equal(skill.title, 'Catching up'); assert.equal(skill.points[0].text, 'So far: 2 parts');
  await assert.rejects(call('skill', { id: first, skill: 'nope' }), /Unknown/);
  const tasks = await notes.create({ kind: 'database', label: 'Tasks' });
  await assert.rejects(call('tasks', { id: first, databaseId: done.noteId }), /Choose a database/);
  assert.deepEqual(await call('tasks', { id: first, databaseId: tasks.id }), { created: 2, skipped: 0, databaseId: tasks.id });
  assert.deepEqual(await call('tasks', { id: first, databaseId: tasks.id }), { created: 0, skipped: 2, databaseId: tasks.id }, 'Asking twice files nothing twice.');
  const rows = (await notes.databaseRead(tasks.id)).rows;
  assert.deepEqual(rows.map(row => row.values.title).sort(), ['Book the venue', 'Write the release notes']);
  assert.match((await notes.read(rows[0].pageId)).content, new RegExp(`localflow-note://${done.noteId}`), 'A task links back to its meeting.');

  // One audio file of the meeting; nothing is written when the dialog is cancelled.
  const saved = join(directory, 'release audio');
  assert.equal(await call('save-audio', { id: first }), null);
  dialogs.save.push(saved); const audio = await call('save-audio', { id: first });
  assert.equal(audio.path, `${saved}.wav`); assert.equal(Math.round(wavDurationMs(audio.path)), 1500); assert.equal(calls.find(value => value[0] === 'save-dialog')[1].defaultName, 'Release.wav');

  // The meetings database: new notes are filed there with date, attendees and series; a note can be filed elsewhere.
  ({ settings } = await call('database-setup'));
  const tree = (await notes.list()).items, folder = tree.find(item => item.label === 'Meetings'), database = folder.children.find(item => item.kind === 'database');
  assert.deepEqual([database.id, settings.fileIn], [settings.databaseId, 'database']);
  const schema = (await notes.databasePage({ id: database.id, metadataOnly: true })).database;
  assert.deepEqual(schema.properties.map(property => [property.name, property.type]), [['Name', 'title'], ['Date', 'date'], ['Attendees', 'multi_select'], ['Series', 'select']]);
  assert.deepEqual(schema.views.map(view => view.name), ['All meetings', 'By series', 'Calendar']);
  assert.equal((await call('database-setup')).settings.databaseId, database.id, 'Set up once.');
  const calendarEvent = { id: 'work:e1', title: 'Weekly sync', startMs: Date.UTC(2026, 11, 28, 9), endMs: Date.UTC(2026, 11, 28, 9, 30), attendees: ['Ana', 'Ben'], seriesId: 'work:s1', joinUrl: 'https://meet.example.test/abc' };
  const second = await meeting({ title: 'Weekly sync', calendarEvent });
  await call('stop'); done = await until(() => sessionOf(second), value => value.summaryState === 'ready', 'second summary');
  let row = (await notes.databaseRead(database.id)).rows.find(item => item.pageId === done.noteId);
  assert.deepEqual([row.values['meeting-attendees'], row.values['meeting-series'], row.values['meeting-date'].start.length], [['Ana', 'Ben'], 'Weekly sync', 16]);
  assert.deepEqual((await notes.databasePage({ id: database.id, metadataOnly: true })).database.properties[2].options.map(option => option.name), ['Ana', 'Ben']);
  const moved = await call('file-in', { id: second, parentId: folder.id });
  assert.equal(moved.session.noteId, done.noteId); assert(!(await notes.databaseRead(database.id)).rows.some(item => item.pageId === done.noteId));
  await call('file-in', { id: first, parentId: database.id });
  const firstNote = (await sessionOf(first)).noteId; row = (await notes.databaseRead(database.id)).rows.find(item => item.pageId === firstNote); assert(row?.values['meeting-date'], 'A note moved in gets its row values.');
  assert.match((await notes.read((await sessionOf(first)).noteId)).content, /My own line about the budget/, 'Filing keeps the note as it is.');

  // The agent after a meeting: chosen once, started once with the meeting note and the page of its block.
  await call('configure', { afterAgent: 'agent-1' });
  const third = await meeting({ title: 'Agent check' }); await call('link', { id: third, pageId: 'host-page-2' }); await call('stop');
  await until(() => sessionOf(third), value => value.agentStartedAt, 'agent started');
  const thirdNote = (await sessionOf(third)).noteId;
  assert.deepEqual(agentRuns.map(run => [run.id, run.pageIds]), [['agent-1', [thirdNote, 'host-page-2']]]); assert.match(agentRuns[0].text, /Agent check/);
  const before = summaries.length; await call('retry', { id: third }); await until(() => sessionOf(third), value => value.summaryState === 'ready' && summaries.length === before + 1, 'summary of third again');
  assert.equal(agentRuns.length, 1, 'Writing the summary again does not start the agent again.');
  await call('configure', { afterAgent: null });

  // An uploaded recording: copied into the meeting, read in parts that end at pauses, summarized, saved again as it was.
  const upload = join(directory, 'Interview with Ana.m4a'); writeFileSync(upload, Buffer.alloc(4096, 7));
  assert.equal(await call('import', {}), null, 'Cancelled dialog.');
  assert.deepEqual(calls.find(value => value[0] === 'open-dialog')[1].extensions, ['wav', 'mp3', 'm4a', 'mp4', 'caf', '3gp', 'aac', 'ogg', 'opus', 'webm', 'flac']);
  await assert.rejects(call('import', { path: join(directory, 'notes.txt') }), /audio file/);
  dialogs.open.push([upload]); const { id: imported } = await call('import', { languages: ['en'] });
  done = await until(() => sessionOf(imported), value => value.summaryState === 'ready', 'uploaded recording');
  assert.deepEqual([done.title, done.imported.name, done.elapsedMs, done.chunkCount, done.languages], ['Interview with Ana', 'Interview with Ana.m4a', 900_000, 2, ['en']]);
  assert.deepEqual(jobs.filter(job => job.options.window).map(job => [job.options.window.start, job.options.languages, job.options.familiar]), [[0, ['en'], ['en']], [600, ['en'], ['en']]]);
  const transcript = (await call('read', { id: imported })).transcript;
  assert.deepEqual(transcript.map(segment => [segment.startMs, segment.text]), [[1000, 'Part from 0 s.'], [601_000, 'Part from 600 s.']]);
  assert.match((await notes.read(done.noteId)).content, /Recording/);
  dialogs.save.push(join(directory, 'copy')); const copy = await call('save-audio', { id: imported });
  assert.equal(copy.path, join(directory, 'copy.m4a')); assert.deepEqual(readFileSync(copy.path), readFileSync(upload));
  assert.equal(calls.filter(value => value.action === 'start').length, 3, 'Uploading records nothing.');

  // Join from the calendar: the link and an offer; recording waits for the user's answer.
  await call('calendar-events', { events: [{ ...calendarEvent, id: 'work:e2', startMs: Date.now() + 3_600_000, endMs: Date.now() + 5_400_000 }, { id: 'work:e3', title: 'No link', startMs: Date.now() + 3_600_000, endMs: Date.now() + 5_400_000 }] });
  const joined = await call('join', { eventId: 'work:e2' });
  assert.equal(joined.url, 'https://meet.example.test/abc');
  const offered = await status();
  assert.deepEqual([offered.offer.kind, offered.offer.title, offered.offer.calendarEvent.attendees, offered.active], ['calendar', 'Weekly sync', ['Ana', 'Ben'], null]);
  await assert.rejects(call('join', { eventId: 'work:e3' }), /no link/);
  assert.equal(calls.filter(value => value.action === 'start').length, 3, 'Joining records nothing.');
  assert(existsSync(join(directory, 'meetings', imported, 'audio', 'imported.m4a')));
  console.log('MEETING_ABILITIES_OK: summary kinds and own instructions, typed notes and own text in the summary, skills, tasks to a database once, one audio file, meetings database with date/attendees/series, filed in, agent after a meeting once, uploaded recording in parts, join link and offer');
} finally { await service.close(); await notes.close(); }
