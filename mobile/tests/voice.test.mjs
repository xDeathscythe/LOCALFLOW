import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHost, sleep, speech, until } from './host.mjs';

const host = await createHost(), { sent } = host.speech, phone = host.phone('voice');
let steps = 0; const step = name => { steps++; process.stdout.write(`  ${name}\n`); }, voice = () => phone.store.voice.get(), files = phone.platform.files;
try {
  await phone.start(); await phone.pair(await host.code()); await phone.settled();
  let levels = [], fills = []; phone.onLevel(level => levels.push(level)); phone.store.voice.subscribe(() => fills.push(voice().phrases.map(phrase => phrase.state).join()));

  step('phrases are transcribed while talking continues');
  await phone.startVoice(); assert.equal(voice().phase, 'listening');
  await phone.frames.say(speech(2)); await until(() => voice().phrases[0]?.state === 'done', 'first phrase');
  assert.equal(voice().phase, 'listening'); assert.match(voice().text, /^Phrase of 2 seconds\.$/);
  await phone.frames.say(speech(4)); await phone.frames.say(speech(1, 0));
  let recording = await phone.stopVoice();
  assert.equal(recording.state, 'done'); assert.match(recording.text, /^Phrase of 2 seconds\. Phrase of [45] seconds\. Phrase of 1 seconds\.$/);
  assert.equal(sent.length, 3, 'the whole recording is not sent again'); assert.equal(recording.seconds, 9); assert.equal(recording.audio, undefined);
  assert.equal(voice().phase, 'idle'); assert.ok(levels.some(level => level > .4) && levels.at(-1) === 0); assert.ok(fills.includes('done,sending'));
  assert.equal(phone.store.recordings.get()[0].id, recording.id);

  step('cleanup needs the whole recording once');
  phone.setSettings({ cleanup: 'medium', language: 'sr' }); sent.length = 0;
  await phone.startVoice({ keepAudio: true }); await phone.frames.say(speech(2)); recording = await phone.stopVoice();
  assert.match(recording.text, /^Clean: /); assert.deepEqual(sent.map(({ options }) => options.cleanup), [false, true]); assert.ok(sent.every(({ options }) => options.language === 'sr')); assert.ok(files.exists(recording.audio));
  await phone.removeRecording(recording.id); assert.equal(files.exists(recording.audio), false);
  phone.setSettings({ cleanup: 'none', language: '' });

  step('the connection drops while talking and returns');
  sent.length = 0; await phone.startVoice(); await phone.frames.say(speech(1)); await until(() => voice().phrases[0]?.state === 'done', 'first phrase');
  phone.cut(); await phone.frames.say(speech(2)); await until(() => voice().phrases[1]?.state === 'waiting', 'waiting phrase');
  phone.plug(); await until(() => voice().phrases[1].state === 'done', 'phrase after reconnecting'); assert.equal((await phone.stopVoice()).state, 'done');

  step('an offline recording waits and is transcribed later, also after a restart');
  phone.cut(); await until(() => phone.store.link.get().phase === 'offline', 'offline');
  await phone.startVoice(); await phone.frames.say(speech(3)); const began = Date.now(); recording = await phone.stopVoice();
  assert.equal(recording.state, 'waiting'); assert.ok(Date.now() - began < 1500); assert.ok(recording.audio); assert.equal(voice().phase, 'idle');
  await phone.startVoice(); await phone.frames.say(speech(2)); // The app dies here, in the middle of a sentence.
  writeFileSync(join(host.directory, 'phones', 'voice', 'files', `${phone.store.voice.get().phrases[0].id.replace(/-p1$/, '')}.wav`), Buffer.alloc(44 + 64000));
  await phone.quit();
  const again = host.phone('voice'); await again.start(); await until(() => again.store.recordings.get().slice(0, 2).every(item => item.state === 'done'), 'waiting recordings');
  assert.deepEqual(again.store.recordings.get().slice(0, 2).map(item => item.text), ['Phrase of 2 seconds.', 'Phrase of 4 seconds.']);

  step('another app takes the microphone');
  await again.startVoice(); await again.frames.say(speech(2)); again.frames.lose(); await until(() => again.store.voice.get().phase === 'idle', 'ended by itself');
  assert.match(again.store.voice.get().error, /saved in Recordings/); assert.match((await again.stopVoice()).text, /2 seconds/);

  step('silence, refusals and cancelling');
  { const started = again.startVoice(); assert.equal((await again.stopVoice()).state, 'failed', 'stopped before the microphone opened'); await started; assert.equal(again.store.voice.get().phase, 'idle'); }
  await again.startVoice(); await again.frames.say(new Float32Array(16000)); recording = await again.stopVoice(); assert.equal(recording.state, 'done', 'quiet speech is sent whole');
  const { microphone } = again.platform; again.platform.microphone = async () => { throw new Error('LocalFlow may not use the microphone.'); };
  await assert.rejects(again.startVoice(), /may not use/); assert.deepEqual([again.store.voice.get().phase, again.store.voice.get().error], ['idle', 'LocalFlow may not use the microphone.']); again.platform.microphone = microphone;
  const count = again.store.recordings.get().length; await again.startVoice(); await again.frames.say(speech(1)); await again.cancelVoice(); await assert.rejects(again.stopVoice(), /Nothing is being recorded/); assert.equal(again.store.recordings.get().length, count);

  step('shared files, large ones in parts, failures and retries');
  const shared = join(host.directory, 'Voice 12.OGG'); writeFileSync(shared, Buffer.alloc(7_000_000, 1)); sent.length = 0;
  let calls = 0; again.net.lose = url => url.endsWith('/call') && [3, 6].includes(++calls);
  recording = await again.importAudio({ uri: pathToFileURL(shared).href, name: 'Voice 12.OGG', mime: 'audio/ogg' }); assert.equal(recording.title, 'Voice 12');
  for (let i = 0; i < 40 && again.store.recordings.get()[0].state !== 'done'; i++) { await sleep(250); if (again.store.recordings.get()[0].state === 'failed') throw new Error(again.store.recordings.get()[0].error); }
  assert.equal(again.store.recordings.get()[0].state, 'done'); assert.deepEqual(sent.map(({ size }) => size).filter(size => size > 1_000_000), [7_000_000]); again.net.lose = undefined;
  host.speech.fail = 'The model could not start.'; recording = await again.importAudio({ uri: pathToFileURL(shared).href });
  await until(() => again.store.recordings.get()[0].state === 'failed', 'failure'); assert.equal(again.store.recordings.get()[0].error, 'The model could not start.'); assert.ok(again.store.recordings.get()[0].audio);
  host.speech.fail = null; await again.retryRecording(recording.id); await until(() => again.store.recordings.get()[0].state === 'done', 'retry');
  console.log(`voice: ${steps} scenarios`);
} finally { await host.close(); }
process.exit(0);
