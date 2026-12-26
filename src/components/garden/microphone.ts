import { createPhraseSplitter, phraseToWav } from '../../lib/phrases.mjs';

// The audio thread only hands samples over; finding the pauses happens on the page.
const TAP = `registerProcessor('phrase-tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(2048); this.filled = 0; }
  process([input]) {
    const samples = input[0];
    if (samples) for (const value of samples) { this.buffer[this.filled++] = value; if (this.filled === this.buffer.length) { this.port.postMessage(this.buffer.slice()); this.filled = 0; } }
    return true;
  }
});`;

/** Opens the microphone and hands over one WAV file per pause. */
export async function openPhraseMicrophone({ onLevel, onPhrase }: { onLevel(level: number): void; onPhrase(wav: ArrayBuffer): void }): Promise<{ stop(): Promise<void> }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const context = new AudioContext(), address = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
  const close = async (): Promise<void> => { stream.getTracks().forEach(track => track.stop()); if (context.state !== 'closed') await context.close(); };
  try {
    await context.audioWorklet.addModule(address); await context.resume();
    const tap = new AudioWorkletNode(context, 'phrase-tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    const splitter = createPhraseSplitter({ sampleRate: context.sampleRate, onLevel, onPhrase: samples => onPhrase(phraseToWav(samples, context.sampleRate)) });
    tap.port.onmessage = ({ data }: MessageEvent<Float32Array>) => splitter.push(data);
    context.createMediaStreamSource(stream).connect(tap);
    let stopped = false;
    return { async stop() {
      if (stopped) return; stopped = true;
      // The last word is often still on its way when the key is let go.
      await new Promise(resolve => setTimeout(resolve, 250));
      tap.port.onmessage = null; splitter.flush(); await close();
    } };
  } catch (error) { await close(); throw error; }
  finally { URL.revokeObjectURL(address); }
}
