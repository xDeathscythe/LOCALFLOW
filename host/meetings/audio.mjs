import { closeSync, copyFileSync, fsyncSync, openSync, readFileSync, readSync, renameSync, rmSync, writeSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

/** Format and samples of a 16-bit PCM WAV, also with extra chunks before the data. */
export function readWav(path, header = false) {
  let bytes;
  if (header) { const handle = openSync(path, 'r'), head = Buffer.alloc(4096); try { bytes = head.subarray(0, readSync(handle, head)); } finally { closeSync(handle); } }
  else bytes = readFileSync(path);
  if (bytes.length < 12 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Not a WAV file.');
  let format, at = 12;
  while (at + 8 <= bytes.length) {
    const name = bytes.toString('ascii', at, at + 4), size = bytes.readUInt32LE(at + 4), body = at + 8;
    if (name === 'fmt ') format = { tag: bytes.readUInt16LE(body), channels: bytes.readUInt16LE(body + 2), rate: bytes.readUInt32LE(body + 4), bits: bytes.readUInt16LE(body + 14) };
    if (name === 'data') {
      if (!format || format.tag !== 1 || format.bits !== 16 || !format.channels || format.rate < 8000 || format.rate > 192000) throw new Error('Only 16-bit PCM WAV audio can be read.');
      const length = Math.floor(Math.min(size, header ? Infinity : bytes.length - body) / (2 * format.channels)) * 2 * format.channels;
      return { ...format, frames: length / 2 / format.channels, data: header ? null : bytes.subarray(body, body + length) };
    }
    at = body + size + (size % 2);
  }
  throw new Error('The WAV file has no audio data.');
}
export const wavDurationMs = path => { const { frames, rate } = readWav(path, true); return frames / rate * 1000; };

/** One channel at the given rate, by linear interpolation; enough for speech that is listened to again. */
function mono({ data, channels, rate, frames }, target) {
  const samples = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame++) { let sum = 0; for (let channel = 0; channel < channels; channel++) sum += data.readInt16LE((frame * channels + channel) * 2); samples[frame] = sum / channels / 32768; }
  if (rate === target) return samples;
  const length = Math.floor(frames * target / rate), result = new Float32Array(length), step = rate / target;
  for (let index = 0; index < length; index++) { const at = index * step, left = Math.floor(at), right = Math.min(frames - 1, left + 1), part = at - left; result[index] = samples[left] * (1 - part) + samples[right] * part; }
  return result;
}
const wavHeader = (rate, frames) => {
  const header = Buffer.alloc(44), size = frames * 2;
  header.write('RIFF', 0); header.writeUInt32LE(36 + size, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(size, 40);
  return header;
};

/** Both sides of a meeting in one mono WAV on the recording clock; pauses stay silent. Written in blocks, so a long meeting is never held in memory. */
export async function mixMeetingAudio(chunks, path, { rate = 24_000, blockSeconds = 10 } = {}) {
  const parts = chunks.filter(chunk => chunk.endMs > chunk.startMs).sort((a, b) => a.startMs - b.startMs);
  if (!parts.length) throw new Error('This meeting has no audio.');
  const total = Math.ceil(Math.max(...parts.map(chunk => chunk.endMs)) / 1000 * rate), block = blockSeconds * rate, temporary = `${path}.${randomUUID()}.tmp`;
  const handle = openSync(temporary, 'w', 0o600), cache = new Map();
  try {
    writeSync(handle, wavHeader(rate, total));
    for (let start = 0; start < total; start += block) {
      const length = Math.min(block, total - start), mixed = new Float32Array(length), from = start / rate * 1000, to = (start + length) / rate * 1000;
      for (const [chunk] of cache) if (chunk.endMs <= from) cache.delete(chunk);
      for (const chunk of parts) {
        if (chunk.startMs >= to || chunk.endMs <= from) continue;
        if (!cache.has(chunk)) cache.set(chunk, mono(readWav(chunk.path), rate));
        const samples = cache.get(chunk), offset = Math.round(chunk.startMs / 1000 * rate);
        for (let index = Math.max(0, offset - start); index < length; index++) { const at = start + index - offset; if (at >= samples.length) break; mixed[index] += samples[at]; }
      }
      const out = Buffer.alloc(length * 2);
      // Two loud sides at once are limited, not wrapped around.
      for (let index = 0; index < length; index++) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(mixed[index] * 32768))), index * 2);
      writeSync(handle, out);
      // Other work of the host goes on between blocks.
      await new Promise(resolve => setImmediate(resolve));
    }
    fsyncSync(handle);
  } catch (error) { closeSync(handle); rmSync(temporary, { force: true }); throw error; }
  closeSync(handle); renameSync(temporary, path);
  return { path, durationMs: total / rate * 1000, rate };
}

/** A copy that appears complete or not at all. */
export function copyWhole(source, path) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try { copyFileSync(source, temporary); renameSync(temporary, path); } catch (error) { rmSync(temporary, { force: true }); throw error; }
  return { path };
}
