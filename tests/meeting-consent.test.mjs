import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMeetingService, DEFAULT_CONSENT } from '../host/meetings/session.mjs';
import { speakNotice, systemSpeech } from '../host/meetings/notice.mjs';
import { withoutNotices } from '../host/meetings/transcript.mjs';

const french = 'Bonjour, cet appel est enregistré.';
const signal = new AbortController().signal;
const calls = [];
const execute = async (...args) => { calls.push(args); return 'Alex en_US # Hello\nMarie Claire fr_FR # Bonjour'; };
await systemSpeech(french, 'fr', signal, 'darwin', execute);
assert.deepEqual(calls[1].slice(1, 3), [['-v', 'Marie Claire', '-f', '-'], french]);
await systemSpeech(french, 'fr', signal, 'win32', execute);
const request = JSON.parse(calls[2][2]);
assert.equal(request.language, 'fr');
assert.equal(Buffer.from(request.text, 'base64').toString(), french);
const played = [];
const voice = language => ({
  inspect: () => ({ options: [{ id: 'piper', available: true }] }),
  speak: async (engine, text) => played.push([engine, text, language]), stop() {},
});
const fallback = (text, language) => played.push(['system', text, language]);
await speakNotice(DEFAULT_CONSENT, signal, 'piper', voice, fallback);
await speakNotice(french, signal, 'piper', voice, fallback);
assert.deepEqual(played, [['piper', DEFAULT_CONSENT, 'en'], ['system', french, 'fr']]);
await speakNotice('Recording in progress.', signal, 'piper', voice, fallback);
assert.equal(played.at(-1)[0], 'piper');
const aborted = new AbortController();
const local = { ...voice('en'), speak: () => new Promise((_, reject) => { local.cancel = () => reject(Error('Stopped')); }) };
const interrupted = speakNotice(DEFAULT_CONSENT, aborted.signal, 'piper', () => local, fallback);
aborted.abort();
await assert.rejects(interrupted, { name: 'AbortError' });
assert.equal(played.length, 3, 'cancel must never trigger system speech');
const directory = mkdtempSync(join(tmpdir(), 'notice-test-'));
const jobs = [];
let audioDirectory;
const service = await createMeetingService({
  directory, familiar: [], notes: {}, pollMs: 1e6,
  transcription: { send: async () => ({ segments: [
    { start: 0, end: 1, text: french }, { start: 1, end: 2, text: 'Merci à tous.' },
  ] }) },
  native: async (_, { action, directory }) => {
    if (action === 'start') audioDirectory = directory;
    return { state: action === 'start' ? 'recording' : action === 'stop' ? 'stopped' : 'idle' };
  },
  announce: (text, signal) => new Promise((resolve, reject) => { jobs.push({ text, signal, resolve, reject }); signal.addEventListener('abort', resolve); }),
});
try {
  const call = service.call;
  await assert.rejects(call('configure', { sayNotice: 'yes' }));
  await call('start', { loopbackMode: 'system' });
  assert.equal(jobs.length, 0);
  await call('configure', { sayNotice: true, consentText: french });
  assert.equal(jobs.length, 0);
  await call('say-notice');
  await call('say-notice');
  assert.equal(jobs.length, 1);
  jobs[0].reject(Error('No audio'));
  assert.match((await call('status')).noticeError, /Copy/);
  await call('stop');
  await call('start', { loopbackMode: 'system' });
  assert.equal(jobs[1].text, french);
  await call('stop-notice');
  assert.ok(jobs[1].signal.aborted);
  assert.equal((await call('status')).speakingNotice, false);
  const { active: { id } } = await call('status');
  const path = join(audioDirectory, 'microphone-0.wav');
  writeFileSync(path, '');
  service.nativeEvent({ type: 'chunk', sessionId: id, source: 'microphone', index: 0, startMs: 0, endMs: 2000, path });
  for (let i = 0; i < 100 && !(await call('status')).active.processedChunks; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual((await call('read', { id })).transcript.map(item => item.text), ['Merci à tous.']);
} finally { await service.close(); rmSync(directory, { recursive: true, force: true }); }
const segment = (text, startMs = 0) => ({ text, startMs, endMs: startMs + 500 });
assert.deepEqual(withoutNotices([segment(french + ' Allons-y.')], [segment(french)]), [segment('Allons-y.')]);
const kept = [segment('I have a question'), segment(french, 9000)];
assert.deepEqual(withoutNotices([segment('Bonjour cet appel'), segment('est enregistré'), ...kept], [segment(french)]), kept);
console.log('Silent meeting notice, cancellation, language, fallback and transcript checks passed.');
