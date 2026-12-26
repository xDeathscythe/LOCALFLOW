import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createMeetingService } from '../../host/meetings/session.mjs';
import { createHost, until } from './host.mjs';

let summaries = 0;
const host = await createHost({ makeMeetings: options => createMeetingService({
  ...options, familiar: ['en'], native: async () => ({ state: 'idle' }),
  separateSpeakers: async () => [[0, 60000, 1]],
  summarize: async ({ segments }) => {
    summaries++;
    return { title: 'Planting day', actions: [], decisions: [], openQuestions: [], nextSteps: [],
      overview: [{ text: 'Bring seeds', evidence: [segments[0].id] }] };
  },
}) });
let phone = host.phone('room');
const current = () => phone.store.meetings.get()[0];
const state = name => until(() => current()?.state === name, () => JSON.stringify(current()));
try {
  await phone.start(); await phone.pair(await host.code()); await phone.settled();
  const page = await phone.createPage({ label: 'Garden' }); await phone.settled();
  phone.cut(); await until(() => phone.store.link.get().phase === 'offline', 'phone offline');
  await phone.startMeeting(page);
  await assert.rejects(phone.startVoice(), /meeting/);
  phone.frames.room(4); phone.pauseMeeting(); phone.frames.room(14);
  await state('paused'); phone.resumeMeeting(); phone.frames.room(4);
  phone.frames.interrupt(true); await state('interrupted');
  phone.frames.interrupt(false); await state('recording');
  phone.frames.room(30); await phone.stopMeeting();
  await state('waiting'); assert.equal(current().seconds, 38); assert.equal(current().pageId, page);
  assert.equal(host.speech.sent.length, 0);
  // A second recording dies mid-sentence after checkpointing. Simulate a lost native file.
  await phone.startMeeting(); phone.frames.room(6);
  await until(() => current().bytes >= 192000, 'durable parts');
  const id = current().id;
  phone.platform.files.remove(phone.platform.room.uri(id));
  await phone.quit();
  phone = host.phone('room'); await phone.start();
  await until(() => phone.store.meetings.get().every(m => m.state === 'ready'), () => JSON.stringify(phone.store.meetings.get()));
  assert.equal(summaries, 2);
  assert.deepEqual(host.speech.sent.map(m => m.size).sort((a, b) => a - b), [192000, 38 * 32000 + 44]);
  assert.ok(!phone.platform.files.exists(phone.platform.files.path(id + '-0.part', true)));
  const { noteId } = current();
  await until(() => phone.page(noteId)?.content.includes('Bring seeds'), 'summary returned to phone');
  assert.match(phone.page(noteId).content, /Speaker 1/);
  assert.match(phone.page(noteId).content, /Phrase of 6 seconds/);
  assert.match((await host.notes.read(noteId)).content, /Bring seeds/);

  host.speech.fail = 'Speech model missing';
  await phone.startMeeting(); phone.frames.room(5); await phone.stopMeeting();
  await state('failed'); assert.match(current().error, /speech model/);
  const failed = current();
  host.speech.fail = null; phone.retryMeeting(failed.id);
  await state('ready'); assert.equal(current().noteId, failed.noteId); assert.equal(summaries, 3);
  assert.equal(host.speech.sent.length, 4);
  // A frame header spanning two checkpoint files and a partial final frame.
  const frame = length => {
    const data = Buffer.alloc(length);
    data.set([255, 241, 96, 64 | (length >> 11), length >> 3, (length << 5) | 31, 252]);
    return data;
  };
  const aac = Buffer.concat([...Array(63).fill(frame(1000)), frame(997), frame(510)]);
  let heard;
  host.speech.inspect = audio => { heard = audio; };
  phone.platform.room.format = 'aac';
  await phone.startMeeting();
  writeFileSync(new URL(phone.platform.room.uri(current().id)), Buffer.concat([aac, frame(400).subarray(0, 150)]));
  await phone.stopMeeting(); await state('ready');
  assert.deepEqual(heard, aac);
  // The data size of this CAF was never finalized by the recorder.
  const caf = Buffer.alloc(96000); caf.write('caff'); caf.write('desc', 8); caf.writeUInt32BE(32, 16);
  caf.write('data', 52); caf.writeBigInt64BE(-1n, 56);
  phone.platform.room.format = 'caf';
  await phone.startMeeting();
  writeFileSync(new URL(phone.platform.room.uri(current().id)), caf);
  await phone.stopMeeting(); await state('ready');
  caf.writeBigInt64BE(BigInt(caf.length - 64), 56);
  assert.deepEqual(heard, caf);
  console.log('Room meetings: offline, paused, interrupted, restored, synced and retried.');
} finally { await host.close(); }
