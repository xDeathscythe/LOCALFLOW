import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createMeetingUpload } from '../host/link/meetings.mjs';
import { createMeetingService } from '../host/meetings/session.mjs';
import { createNotesWorkspaces } from '../host/notes/workspaces.mjs';

const directory = mkdtempSync(join(tmpdir(), 'lf-room-')), notes = createNotesWorkspaces(directory);
const bytes = Buffer.concat([Buffer.alloc(128, 1), Buffer.alloc(128, 2), Buffer.alloc(123, 3)]);
const args = { requestId: 'meeting-abcdefgh', format: 'caf', startedAt: Date.now() - 30000, total: bytes.length };
let meetings, receiver, recognized = 0, summaries = 0;
async function boot() {
  meetings = await createMeetingService({
    directory, notes: notes.meetings, phoneNotes: notes.phoneMeetings, familiar: ['en'], native: async () => ({ state: 'idle' }),
    transcription: { async send(_, { path }) {
      assert.deepEqual(readFileSync(path), bytes);
      recognized++; return { rawText: 'We leave on Friday.', duration: 4, language: 'en' };
    }, cancel() {} },
    separateSpeakers: async () => [[0, 4000, 1]],
    summarize: async ({ segments }) => {
      assert.equal(segments[0].speaker, 'Speaker 1');
      summaries++;
      return { title: 'Travel', overview: [{ text: 'Friday departure', evidence: [segments[0].id] }], actions: [], decisions: [], nextSteps: [], openQuestions: [] };
    },
  });
  receiver = createMeetingUpload(directory, async () => meetings);
}
const send = (offset, payload = Buffer.alloc(0), device = 'first', signal = new AbortController().signal) =>
  receiver.upload({ ...args, offset }, { payload, device: { id: device }, signal });
try {
  await notes.workspaces.switchTo(await notes.workspaces.create({ name: 'Second workspace' }));
  await boot();
  assert.equal((await send(128, bytes.subarray(128, 256))).received, 0);
  const first = bytes.subarray(0, 128);
  assert.deepEqual((await Promise.all([send(0, first), send(0, first)])).map(x => x.received), [128, 128]);
  assert.equal((await send(0, undefined, 'second')).received, 0);
  await assert.rejects(send(128, bytes.subarray(128), 'first', AbortSignal.abort()), /abort/i);
  await meetings.close(); await boot();
  assert.equal((await send(0)).received, 128);
  assert.equal((await send(256, bytes.subarray(256))).received, 128);
  assert.equal((await send(128, bytes.subarray(128, 256))).received, 256);
  const last = bytes.subarray(256);
  const [one, two] = await Promise.all([send(256, last), send(256, last)]);
  assert.ok(one.noteId); assert.equal(one.noteId, two.noteId);
  for (let i = 0; i < 200 && (await send(0)).state === 'transcribing'; i++) await delay(30);
  assert.equal((await send(0)).state, 'ready');
  await meetings.close(); await boot();
  const replay = await send(256, last);
  assert.equal(replay.noteId, one.noteId); assert.equal(replay.state, 'ready');
  const page = await notes.main.read(one.noteId);
  assert.match(page.content, /Speaker 1/); assert.match(page.content, /Friday departure/); assert.match(page.content, /We leave on Friday/);
  assert.equal(recognized, 1); assert.equal(summaries, 1);
  assert.equal((await meetings.call('status')).sessions.length, 1);
  console.log('Meeting upload: interrupted, repeated, isolated, restarted and saved once.');
} finally {
  await meetings?.close(); await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 30, retryDelay: 200 });
}
