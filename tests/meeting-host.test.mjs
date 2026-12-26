// Languages, translation, automatic offers and the pill: everything the host decides, without audio or AI.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMeetingService } from '../host/meetings/session.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { readableTranscript } from '../host/meetings/transcript.mjs';
import { translateMeeting, currentTranslation } from '../host/meetings/translation.mjs';
import { parseSystemLanguages } from '../host/meetings/languages.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(read, predicate, what) { const end = Date.now() + 15_000; while (Date.now() < end) { const value = await read(); if (predicate(value)) return value; await delay(15); } throw new Error(`Did not settle: ${what}`); }
function wav(path) {
  const bytes = Buffer.alloc(44 + 32000); bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(32000, 40); writeFileSync(path, bytes);
}

// System languages, as macOS and Windows print them.
assert.deepEqual(parseSystemLanguages('(\n    "en-RS",\n    "sr-Latn-RS"\n)'), ['en', 'sr']);
assert.deepEqual(parseSystemLanguages('HKEY_CURRENT_USER\\Control Panel\\International\\User Profile\r\n    Languages    REG_MULTI_SZ    en-US\\0sr-Latn-RS\\0de-DE'), ['en', 'sr', 'de']);

// Transcript: the call heard through the speakers is dropped, one's own words are not, breaths are joined.
const said = (source, startMs, endMs, text, language = 'sr') => ({ id: `${source}-${startMs}`, source, startMs, endMs, text, language });
const timeline = readableTranscript([
  said('remote', 0, 5000, 'Hajde da počnemo sastanak na vreme danas.'), said('microphone', 200, 5200, 'hajde da počnemo sastanak vreme danas'),
  said('remote', 5200, 9000, 'Prva tema je budžet.'), said('microphone', 9500, 11000, 'Slažem se, budžet je najvažniji.'),
  said('remote', 11200, 12000, 'Da.'), said('microphone', 11300, 12100, 'Da.'),
  said('microphone', 60_000, 64_000, 'Prva tema je budžet.'), said('microphone', 64_100, 66_000, 'Second part.', 'en'),
]);
assert.deepEqual(timeline.map(value => [value.id, value.text]), [
  ['remote-0', 'Hajde da počnemo sastanak na vreme danas. Prva tema je budžet.'], ['microphone-9500', 'Slažem se, budžet je najvažniji.'],
  ['remote-11200', 'Da.'], ['microphone-11300', 'Da.'], ['microphone-60000', 'Prva tema je budžet.'], ['microphone-64100', 'Second part.'],
]);
assert.equal(timeline[0].endMs, 9000);

// Translation: batches, what is already in the language stays, an interruption goes on where it stopped.
{
  const segments = Array.from({ length: 130 }, (_, index) => ({ id: `s${index}`, source: 'remote', startMs: index, endMs: index + 1, language: index === 5 ? 'en' : 'sr', text: `Rečenica ${index}.` }));
  let saved = { language: 'en', segments: {} }, asked = [], fail = 2;
  const ask = async ({ payload }) => { asked.push(payload); if (!--fail) throw new Error('Offline'); return { translations: payload.segments.slice(asked.length === 1 ? 1 : 0).map(item => ({ id: item.id, text: `EN ${item.text}` })) }; };
  const run = () => translateMeeting({ segments, language: 'en', saved, save: value => { saved = structuredClone(value); }, ask });
  fail = 3; await assert.rejects(run(), /Offline/);
  assert.equal(asked[1].segments.length, 1, 'A part the model skipped is asked for again.');
  const finished = Object.keys(currentTranslation(saved, segments)).length;
  assert.equal(finished, 61); asked = [0]; await run();
  assert.equal(asked.slice(1).flatMap(payload => payload.segments).length, segments.length - finished, 'Finished parts are not translated again.');
  assert.equal(currentTranslation(saved, segments).s5, 'Rečenica 5.');
  assert.equal(currentTranslation(saved, [{ ...segments[0], text: 'Drugi tekst.' }]).s0, undefined, 'A changed text loses its translation.');
}

const directory = mkdtempSync(join(tmpdir(), 'localflow-meeting-host-')), notes = createNotesService(directory, () => {});
let detected = [], captured = null, spoken = 'hr', failTranslation = false, holdSummary = null, summaryLanguages = [];
const calls = [], jobs = [], states = [];
const native = async (method, params) => {
  calls.push(params);
  if (params.action === 'detect') return { candidates: detected };
  if (params.action === 'status') return { state: 'idle' };
  if (params.action === 'start') { captured = { ...params, chunks: [] }; return { state: 'recording', sources: [{ source: 'microphone', available: true }] }; }
  if (params.action === 'stop') return { state: 'stopped', elapsedMs: 1000, chunks: captured.chunks };
  if (params.action === 'pause') return { state: 'paused' };
  return { kind: params.kind };
};
const transcription = { isBusy: () => false, cancel() {}, async send(action, { options }) { jobs.push(options); return { rawText: 'x', language: spoken, heard: { [spoken]: 1 }, segments: [{ start: 0, end: 1, text: `Zdravo na ${spoken}. Kako ste?`, language: spoken }] }; } };
const summarize = async ({ session, segments }) => {
  summaryLanguages.push(session.spoken); if (holdSummary) await holdSummary;
  const point = { text: 'Dogovoren je rok. Zatim je bilo reči o budžetu.', evidence: [segments[0].id] };
  return { title: 'Dogovor', language: 'sr', labels: {}, overview: [point], topics: [], keyPoints: [], decisions: [], actions: ['Prvo', 'Drugo'].map(text => ({ ...point, text, owner: null, dueDate: null })), openQuestions: [], nextSteps: [] };
};
const translate = options => translateMeeting({ ...options, ask: async ({ payload }) => { if (failTranslation) throw new Error('No connection.'); return { translations: payload.segments.map(item => ({ id: item.id, text: `EN ${item.text}` })) }; } });
const service = await createMeetingService({ directory, notes, native, transcription, summarize, translate, familiar: Promise.resolve(['sr', 'en']), pollMs: 20, notify: value => { if (value.type === 'meeting-state') states.push(JSON.stringify(value)); } });
const call = (method, value) => service.call(method, value), status = () => call('status');
const record = async () => { const path = join(captured.directory, 'remote-0-0-1000000.wav'); wav(path); const chunk = { type: 'chunk', sessionId: captured.sessionId, source: 'remote', index: 0, path, startMs: 0, endMs: 1000 }; captured.chunks.push(chunk); service.nativeEvent(chunk); };
try {
  const chat = { callId: 'chat-1', processId: 7, application: 'Chat', capture: true, render: false }, phone = { callId: 'call-1', processId: 9, application: 'Phone', microphoneDeviceId: 'mic', capture: true, render: true };
  assert.equal((await status()).focus, null);
  detected = [chat]; await delay(150);
  assert.equal((await status()).offer, null, 'A voice message is not a call.');
  detected = [chat, phone];
  const offered = await until(status, value => value.offer, 'automatic offer');
  assert.deepEqual(offered.focus, { kind: 'offer', id: offered.offer.id, title: '', application: 'Phone', offerKind: 'call', processId: 9 });
  await call('decline'); await delay(150);
  assert.equal((await status()).offer, null, 'A declined call stays declined.');
  const manual = await call('offer', { kind: 'manual' });
  assert.deepEqual([manual.offer.processId, manual.offer.application, manual.offer.microphoneDeviceId, manual.focus.offerKind], [9, 'Phone', 'mic', 'manual'], 'Asking by hand works for a declined call.');
  await call('dismiss', { id: manual.offer.id }); assert.equal((await status()).focus, null);
  detected = [chat, { ...phone, callId: 'call-2' }];
  await until(status, value => value.offer?.callId === 'call-2', 'offer of the next call');
  detected = [chat]; await until(status, value => !value.offer, 'an ended call takes its offer with it');
  await delay(80); detected = [chat, { ...phone, callId: 'call-3' }]; await until(status, value => value.offer, 'third call');

  // Recording, the end of the call, and the way through the pill.
  await call('configure', { languages: ['sr', 'en'], translateTo: 'en' });
  await assert.rejects(call('configure', { languages: ['Serbian'] }), /languages/); await assert.rejects(call('configure', { translateTo: 'Serbian' }), /language code/);
  const { active } = await call('accept'); const id = active.id;
  assert.deepEqual([captured.processId, captured.loopbackMode], [9, 'process']);
  await call('pause'); assert.equal((await status()).focus.kind, 'paused');
  detected = [chat]; const ended = await until(status, value => value.focus.callEnded, 'end of call');
  assert.equal(ended.active.id, id, 'A call that ended never stops the recording by itself.');
  await assert.rejects(call('delete', { id }), /Stop/); await assert.rejects(call('set-languages', { id, languages: ['sr'], retranscribe: true }), /Stop/);
  let release; holdSummary = new Promise(resolve => { release = resolve; });
  await record(); await call('stop');
  const working = await until(status, value => value.focus?.stage === 'summarizing', 'summary');
  assert.equal(working.focus.kind, 'processing'); assert.equal(working.focus.id, id);
  assert.deepEqual([jobs[0].languages, jobs[0].familiar], [['sr', 'en'], ['sr', 'en']]);
  release(); holdSummary = null;
  const ready = await until(status, value => value.sessions[0].translations?.en?.state === 'ready', 'summary and translation');
  assert.equal(ready.focus.kind, 'ready'); assert.equal(ready.focus.noteId, ready.sessions[0].noteId);
  assert.deepEqual([ready.sessions[0].excerpt, ready.sessions[0].actionCount, ready.sessions[0].openActionCount], ['Dogovoren je rok.', 2, 2]);
  assert.match((await notes.read(ready.sessions[0].noteId)).content, /Dogovoren je rok/, 'A meeting is ready only when its note is.');
  assert.equal((await call('action-check', { id, index: 0, text: 'Prvo', checked: true })).session.openActionCount, 1);
  await call('dismiss', { id }); assert.equal((await status()).focus, null);

  // Reading a translation, and a failed one that can be asked for again.
  const read = await call('read', { id, language: 'en' });
  assert.deepEqual(read.translation, { language: 'en', state: 'ready', segments: { 'remote-0-0': 'EN Zdravo na hr. Kako ste?' } });
  assert.equal((await call('read', { id })).translation, null); assert.equal((await call('read-note', { noteId: ready.sessions[0].noteId, language: 'de' })).translation, null);
  failTranslation = true; await call('translate', { id, language: 'de' });
  await until(status, value => value.sessions[0].translations.de.state === 'error', 'failed translation');
  failTranslation = false; await call('translate', { id, language: 'de' });
  await until(status, value => value.sessions[0].translations.de.state === 'ready', 'repeated translation');

  // Wrong language: recognized again from the kept audio, summarized again, old translations gone.
  spoken = 'sr'; await call('set-languages', { id, languages: ['sr'], retranscribe: true });
  const corrected = await until(status, value => value.sessions[0].summaryState === 'ready', 'second recognition');
  assert.deepEqual(jobs.at(-1).languages, ['sr']); assert.deepEqual(jobs.at(-1).heard, {}, 'What was heard wrongly does not count any more.');
  assert.deepEqual(corrected.sessions[0].spoken, [{ language: 'sr', share: 1 }]); assert.deepEqual(summaryLanguages.at(-1), [{ language: 'sr', share: 1 }]);
  assert.equal((await call('read', { id })).transcript[0].text, 'Zdravo na sr. Kako ste?'); assert.equal((await call('read', { id, language: 'de' })).translation, null);
  assert.deepEqual((await call('read', { id })).session.languages, ['sr']);

  await call('rename', { id, title: 'Budžet za proleće' }); await call('retry', { id });
  const renamed = await until(status, value => value.sessions[0].summaryState === 'ready', 'summary after renaming');
  assert.equal(renamed.sessions[0].title, 'Budžet za proleće'); assert.equal((await notes.read(renamed.sessions[0].noteId)).label, 'Budžet za proleće');
  await call('delete', { id, audioOnly: true });
  assert(!existsSync(join(directory, 'meetings', id, 'audio'))); await assert.rejects(call('set-languages', { id, languages: ['en'], retranscribe: true }), /not kept/);
  assert.equal((await call('read', { id })).transcript.length, 1);
  await call('delete', { id }); assert.equal((await status()).sessions.length, 0); assert(!existsSync(join(directory, 'meetings', id)));
  assert.equal((await notes.read(renamed.sessions[0].noteId)).label, 'Budžet za proleće', 'Deleting a meeting leaves its note.');

  // Without a known application the whole computer is recorded.
  detected = []; await delay(80); const bare = await call('offer', { kind: 'manual' });
  assert.equal(bare.focus.processId, 0); await call('accept'); assert.deepEqual([captured.processId, captured.loopbackMode], [0, 'system']); await call('stop');
  assert.deepEqual(await call('request-permission', { kind: 'system-audio' }), { kind: 'system-audio' }); await call('open-privacy-settings', { kind: 'microphone' }); assert.deepEqual(calls.at(-1), { action: 'open-privacy-settings', kind: 'microphone' });

  // Windows names the meeting application or the meeting in the open tab; a game or a voice chat has no name and is not offered.
  detected = [{ callId: 'game-1', processId: 12, application: 'Game', service: null, capture: true, render: true }]; await delay(150);
  assert.equal((await status()).offer, null, 'A voice chat is not a meeting.');
  detected = [{ callId: 'tab-1', processId: 13, application: 'Aera', service: 'Google Meet', capture: true, render: true }];
  assert.equal((await until(status, value => value.offer, 'meeting in a browser tab')).offer.application, 'Google Meet');
  await call('configure', { automaticOffers: false }); assert.equal((await status()).offer, null, 'Turning the questions off takes the open one back.');
  await call('configure', { automaticOffers: true }); await until(status, value => value.offer, 'the same call after turning them on'); await call('decline');
  assert.deepEqual(calls.find(value => value.action === 'detect' && 'browser' in value), { action: 'detect', browser: true });

  // An app that is refused twice in a row is left alone until the user allows it again.
  const player = { callId: 'noise-1', processId: 11, application: 'Player', capture: true, render: true };
  for (const callId of ['noise-1', 'noise-2']) { detected = [{ ...player, callId }]; await until(status, value => value.offer?.callId === callId, callId); await call('decline'); }
  detected = [{ ...player, callId: 'noise-3' }]; await delay(150);
  assert.equal((await status()).offer, null, 'No third question.');
  await call('configure', { askAgain: 'Player' }); await until(status, value => value.offer?.callId === 'noise-3', 'asked again'); await call('decline');
  assert(states.every((value, index) => !index || value !== states[index - 1]), 'Nothing is sent when nothing changed.');
  console.log('MEETING_HOST_OK: languages, second recognition, resumable translation, echo and fragments, automatic offers, end of call, pill focus, rename, delete');
} finally { await service.close(); await notes.close(); }
