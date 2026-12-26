import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createMeetingService } from '../host/meetings/session.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { summarizeMeeting } from '../host/meetings/summary.mjs';
import { skillPayload } from '../host/meetings/skills.mjs';
import { mergeNeighbours } from '../host/meetings/transcript.mjs';
import { labelSpeakers } from '../host/meetings/speakers.mjs';
import { createMeetingStore } from '../host/meetings/store.mjs';

// Existing summary citations remain reachable when separation adds paragraph boundaries.
const long = [0, 10000, 20000, 30000, 40000].map(startMs => ({ id: startMs, source: 'remote', text: 'Test', startMs, endMs: startMs + 10000 }));
const labeled = labelSpeakers(long, { speakerTurns: [[0, 10000, 1], [10000, 50000, 2]] });
assert.deepEqual(mergeNeighbours(labeled).map(s => s.id), [0, 10000, 30000]);
assert(labelSpeakers(long, { speakerTurns: [[0, 5000, 1], [5000, 10000, 2]] })[0].speakerUncertain);

const directory = mkdtempSync(join(tmpdir(), 'localflow-speakers-')), notes = createNotesService(directory, () => {});
const calls = [], requests = [];
let capture, fail = false, hold = false, interrupted = false;
const native = async (_, command) => {
  if (command.action === 'status') return { state: 'idle' };
  if (command.action === 'start') { capture = command; return { state: 'recording' }; }
  if (command.action === 'stop') { capture = null; return { state: 'stopped' }; }
  return {};
};
const separateSpeakers = async (files, signal) => {
  assert.equal(capture, null);
  calls.push(files);
  if (hold) return new Promise((_, reject) => signal.addEventListener('abort', () => {
    interrupted = true; reject(signal.reason);
  }, { once: true }));
  if (fail) throw Error('Model unavailable');
  return [[0, 2000, 1], [2000, 4000, 2], [4000, 6000, 1], [6000, 6500, null]];
};
const transcription = { async send(_, { path, options }) {
  if (path.includes('microphone')) return { rawText: 'My own idea.' };
  const segments = ['Hello', 'Hi there', 'How are you?', 'OK'].map((text, index) => ({ start: index * 2, end: index * 2 + 2, text }));
  if (options.window) return { segments, duration: 8, fileDuration: 16 };
  return { segments };
} };
const summarize = options => summarizeMeeting({ ...options, ask: async ({ payload }) => {
  requests.push(payload.transcript);
  const remote = payload.transcript.find(item => item.speakerRef);
  const point = { text: remote ? remote.speakerRef + ' said hello.' : 'Hello', evidence: [(remote || payload.transcript[0]).id] };
  const labels = Object.fromEntries(['overview', 'keyPoints', 'topics', 'decisions', 'actions', 'openQuestions', 'nextSteps', 'transcript', 'microphone', 'remote', 'owner', 'dueDate'].map(key => [key, key]));
  return { title: 'Call', language: 'en', labels, topics: [{ title: 'Greeting', points: [point] }], overview: [point], keyPoints: [], actions: [{ ...point, owner: null, dueDate: null, ownerQuote: null, dueQuote: null }], decisions: [], openQuestions: [], nextSteps: [] };
} });
const start = () => createMeetingService({ directory, notes, native, transcription, separateSpeakers, summarize, familiar: ['en'], pollMs: 1e6 });
let service = await start();
const call = (method, value) => service.call(method, value);
async function wait(id, test = value => value.session.summaryState === 'ready') {
  for (let n = 0; n < 400; n++) {
    const detail = await call('read', { id });
    if (test(detail)) return detail;
    await delay(30);
  }
  throw Error('Meeting did not settle');
}
try {
  const { active: { id } } = await call('start', { loopbackMode: 'system', calendarEvent: { attendees: ['Ana'] } });
  for (const source of ['microphone', 'remote']) {
    const path = join(capture.directory, source + '.wav');
    writeFileSync(path, Buffer.alloc(128));
    service.nativeEvent({ sessionId: id, type: 'chunk', index: 0, source, path, startMs: 0, endMs: 8000 });
  }
  await wait(id, value => value.session.processedChunks === 2);
  assert.equal(calls.length, 0);
  await assert.rejects(call('separate-speakers', { id }), /Stop/);
  await call('stop');
  const first = await wait(id);
  assert.deepEqual(first.transcript.filter(s => s.source === 'remote').map(s => s.speaker), ['Speaker 1', 'Speaker 2', 'Speaker 1', undefined]);
  assert(first.transcript.at(-1).speakerUncertain);
  assert(!first.transcript.find(s => s.source === 'microphone').speaker);
  assert.equal(calls[0].length, 1);
  assert.match(calls[0][0].path, /remote.wav$/);
  assert.equal(requests[0].find(s => s.source === 'remote').speaker, 'Speaker 1');
  assert(!('speakerTurns' in first.session));
  await call('action-check', { id, index: 0, text: first.summary.actions[0].text, checked: true });
  await call('edit-speaker', { id, speakerId: 1, name: 'Ana' });
  await assert.rejects(call('edit-speaker', { id, speakerId: 2, mergeInto: 99 }), /different/);
  const merged = await call('edit-speaker', { id, speakerId: 2, mergeInto: 1 });
  assert.deepEqual(merged.transcript.map(s => s.id), first.transcript.map(s => s.id));
  assert.deepEqual(merged.actionStatus, [true], 'A name change keeps the checked action.');
  assert.equal(merged.summary.overview[0].text, 'Ana said hello.');
  assert.equal(merged.transcript.filter(s => s.speaker === 'Ana').length, 3);
  assert((await notes.read(first.session.noteId)).content.includes('Ana'));
  assert.equal(skillPayload({ skill: 'detail', session: merged.session, segments: merged.transcript }).payload.transcript.filter(s => s.speaker === 'Ana').length, 3);
  await call('retry', { id }); await wait(id);
  assert.equal(requests.at(-1).filter(s => s.speaker === 'Ana').length, 3);
  await call('delete', { id, audioOnly: true });
  const path = join(directory, 'uploaded.wav'); writeFileSync(path, Buffer.alloc(128));
  await call('configure', { separateSpeakers: false });
  const old = await call('import', { path }); await wait(old.id);
  assert.equal(calls.length, 1);
  await service.close();
  service = await start();
  assert.equal((await call('status')).settings.separateSpeakers, false);
  assert.equal((await wait(id)).transcript.filter(s => s.speaker === 'Ana').length, 3);
  assert.equal((await wait(old.id)).session.speakerState, undefined);
  await call('separate-speakers', { id: old.id });
  assert.equal((await wait(old.id, d => d.session.speakerState === 'ready')).transcript[0].speaker, 'Speaker 1');
  assert.equal(calls.at(-1).length, 1, 'Two windows of one upload are decoded only once.');
  assert.equal(calls.at(-1)[0].startMs, 0);
  await call('configure', { separateSpeakers: true });
  fail = true;
  const fallback = await wait((await call('import', { path })).id);
  assert.equal(fallback.session.speakerState, 'error'); assert(fallback.transcript.length);
  // A live call preempts the speaker pass. The old meeting resumes when recording ends.
  fail = false; hold = true;
  const waiting = await call('import', { path });
  await wait(waiting.id, d => d.session.speakerState === 'running');
  await call('start', { loopbackMode: 'system' });
  assert(interrupted);
  await wait(waiting.id, d => d.session.speakerState === 'pending');
  hold = false;
  await call('stop');
  assert.equal((await wait(waiting.id)).session.speakerState, 'ready');
  const store = createMeetingStore(directory);
  assert.equal(store.get(id).speakerTurns.length, 4);
  console.log('MEETING_SPEAKERS_OK');
} finally { await service.close(); await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 5 }); }
