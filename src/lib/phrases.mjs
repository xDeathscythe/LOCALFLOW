// Turns live microphone samples into phrases: one per pause. Works on loudness alone, in any language.
const FRAME = .02, PREROLL = .24, TAIL = .3, MIN_SPEECH = .16, MAX_PHRASE = 28;

/**
 * push() takes mono samples between -1 and 1. onPhrase gets the samples of one finished phrase,
 * with a little silence on both sides so no word is clipped.
 */
export function createPhraseSplitter({ sampleRate, pause = .75, onPhrase, onLevel = () => {} }) {
  const size = Math.round(sampleRate * FRAME), keep = Math.ceil(PREROLL / FRAME);
  let rest = new Float32Array(0), frames = [], floor = .004, voiced = 0, quiet = 0, talking = false;

  const join = list => { const out = new Float32Array(list.length * size); list.forEach((frame, i) => out.set(frame, i * size)); return out; };
  const loudness = frame => { let sum = 0; for (const value of frame) sum += value * value; return Math.sqrt(sum / frame.length); };
  const finish = () => {
    // Trailing silence beyond a short tail only slows the model down.
    const end = frames.length - Math.max(0, quiet - Math.ceil(TAIL / FRAME));
    if (talking && voiced * FRAME >= MIN_SPEECH) onPhrase(join(frames.slice(0, end)));
    frames = frames.slice(-keep); voiced = 0; quiet = 0; talking = false;
  };
  const cutLong = () => {
    // Nobody paused: cut at the quietest moment of the last few seconds instead of inside a word.
    const from = frames.length - Math.round(4 / FRAME);
    let at = frames.length - 1, lowest = Infinity;
    for (let i = from; i < frames.length - 5; i++) { const value = loudness(join(frames.slice(i, i + 5))); if (value < lowest) { lowest = value; at = i + 2; } }
    const later = frames.slice(at);
    onPhrase(join(frames.slice(0, at)));
    frames = later; voiced = later.length; quiet = 0;
  };
  const take = frame => {
    const level = loudness(frame);
    // The floor follows the room: quickly down, slowly up, and hardly at all during speech.
    floor = Math.max(.0008, level < floor ? floor * .8 + level * .2 : floor * (talking ? .9995 : .985) + level * (talking ? .0005 : .015));
    const loud = level > Math.max(.006, floor * (talking ? 2.2 : 3));
    onLevel(Math.min(1, Math.max(0, (20 * Math.log10(level + 1e-6) + 58) / 46)));
    frames.push(frame);
    if (loud) { voiced++; quiet = 0; talking = true; } else quiet++;
    if (!talking) { if (frames.length > keep) frames.shift(); return; }
    // A click or a cough shorter than a syllable is not a phrase.
    if (quiet * FRAME >= pause) finish();
    else if (frames.length * FRAME >= MAX_PHRASE) cutLong();
  };
  return {
    push(samples) {
      let data = samples;
      if (rest.length) { data = new Float32Array(rest.length + samples.length); data.set(rest); data.set(samples, rest.length); }
      let at = 0;
      for (; at + size <= data.length; at += size) take(data.slice(at, at + size));
      rest = data.slice(at);
    },
    /** Ends the last phrase without waiting for a pause. */
    flush() { finish(); rest = new Float32Array(0); frames = []; },
  };
}

/** A mono 16-bit WAV file at 16 kHz, which is what the speech models read. */
export function phraseToWav(samples, sampleRate) {
  const rate = 16000, step = sampleRate / rate, length = Math.floor(samples.length / step), view = new DataView(new ArrayBuffer(44 + length * 2));
  const text = (at, value) => [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + length * 2, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    // Averaging the samples each output value covers keeps high frequencies from folding into speech.
    const from = Math.floor(i * step), to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0; for (let j = from; j < to; j++) sum += samples[j];
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sum / (to - from))) * 32767, true);
  }
  return view.buffer;
}
