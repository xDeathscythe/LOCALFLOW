import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPhraseSplitter, phraseToWav } from '../src/lib/phrases.mjs';

const rate = 16000;
let seed = 7; const noise = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 * 2 - 1; };
const speech = (seconds, gain = .2) => Float32Array.from({ length: seconds * rate }, (_, i) => gain * Math.sin(i * .09) * (.6 + .4 * Math.sin(i * .0025)));
const room = (seconds, gain = .002) => Float32Array.from({ length: seconds * rate }, () => gain * noise());
const run = (parts, chunk = 1111, options = {}) => {
  const phrases = [], levels = [], splitter = createPhraseSplitter({ sampleRate: rate, onPhrase: samples => phrases.push(samples), onLevel: level => levels.push(level), ...options });
  for (const part of parts) for (let i = 0; i < part.length; i += chunk) splitter.push(part.subarray(i, i + chunk));
  splitter.flush();
  return { phrases, levels };
};
const seconds = samples => samples.length / rate;

const three = run([room(1), speech(1.5), room(1.2), speech(.8), room(.3), speech(.9), room(1.4), speech(2)]);
assert.equal(three.phrases.length, 3, 'A pause ends a phrase, a breath does not');
assert(seconds(three.phrases[0]) > 1.7 && seconds(three.phrases[0]) < 2.4, `Silence around a phrase stays short: ${seconds(three.phrases[0])}`);
assert(three.levels.every(level => level >= 0 && level <= 1) && Math.max(...three.levels) > .5);
assert.equal(run([room(5)]).phrases.length, 0, 'An empty room is not a phrase');
assert.equal(run([room(2, .02), speech(1), room(1.5, .02), speech(1), room(1, .02)]).phrases.length, 2, 'A noisy room still has pauses');
assert.equal(run([room(1), speech(.06), room(2)]).phrases.length, 0, 'A click is not a phrase');
const long = run([room(1), speech(70)]).phrases;
assert(long.length >= 2 && long.every(phrase => seconds(phrase) <= 28.5), 'Talking without a pause is cut into pieces');
assert(Math.abs(long.reduce((sum, phrase) => sum + seconds(phrase), 0) - 70) < 1, 'Nothing is lost between the pieces');

const wav = new DataView(phraseToWav(speech(1), 48000));
assert.equal(wav.getUint32(24, true), 16000); assert.equal(wav.byteLength, 44 + Math.floor(rate / 3) * 2);
const file = readFileSync(new URL('./fixtures/dictation.wav', import.meta.url)), format = new DataView(file.buffer, file.byteOffset, file.byteLength);
const sourceRate = format.getUint32(24, true), channels = format.getUint16(22, true), start = file.indexOf('data') + 8;
const real = Float32Array.from({ length: Math.floor((file.length - start) / 2 / channels) }, (_, i) => format.getInt16(start + i * 2 * channels, true) / 32768);
const spoken = []; const splitter = createPhraseSplitter({ sampleRate: sourceRate, onPhrase: samples => spoken.push(samples.length / sourceRate) });
for (let i = 0; i < real.length; i += 2048) splitter.push(real.subarray(i, i + 2048)); splitter.flush();
assert(spoken.length >= 1, 'Real speech is found');
console.log('PHRASES_OK', spoken.map(value => value.toFixed(1)).join(' '), 'of', (real.length / sourceRate).toFixed(1), 's');
