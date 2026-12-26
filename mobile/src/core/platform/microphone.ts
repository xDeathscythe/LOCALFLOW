import { AudioModule, requestRecordingPermissionsAsync, setAudioModeAsync, type AudioStream, type AudioStreamBuffer } from 'expo-audio';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import type { Platform } from './types';

const AWAKE = 'localflow-voice', GONE = 3500, SILENCE = 30_000;
// iOS delivers the raw microphone here, without the automatic gain other apps get, so quiet speech needs lifting.
const GAIN = process.env.EXPO_OS === 'ios' ? 3 : 1;

export const microphone: Platform['microphone'] = async (uri, { samples, lost }) => {
  const permission = await requestRecordingPermissionsAsync();
  if (!permission.granted) throw new Error(permission.canAskAgain ? 'LocalFlow needs the microphone to hear you.' : 'LocalFlow may not use the microphone. Turn it on in the phone’s settings.');
  // Works with the silent switch on. Music in other apps pauses while you talk and continues afterwards.
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, interruptionMode: 'doNotMix' });
  const stream: AudioStream = new AudioModule.AudioStream({ sampleRate: 16_000, channels: 1, encoding: 'int16' });
  let heard = Date.now(), delivered = heard, gain = GAIN, alive = false;
  const buffers = stream.addListener('audioStreamBuffer', ({ data, sampleRate }: AudioStreamBuffer) => {
    delivered = Date.now();
    const raw = new Int16Array(data), out = new Float32Array(raw.length);
    let peak = 0; for (const value of raw) peak = Math.max(peak, Math.abs(value));
    // Android goes on delivering, but only zeros, when it gives the microphone to somebody else.
    // Some phones do the same in a quiet room, so this takes much longer than a pause for thought.
    alive ||= peak > 0; if (peak || !alive) heard = Date.now();
    gain = Math.min(GAIN, gain * 1.1, 30_000 / (peak || 1));
    for (let i = 0; i < raw.length; i++) out[i] = raw[i] * gain / 32_768;
    samples(out, sampleRate);
  });
  let watch: ReturnType<typeof setInterval> | undefined;
  const stop = async (): Promise<void> => {
    clearInterval(watch); buffers.remove();
    try { stream.stop(); } finally { stream.release(); void deactivateKeepAwake(AWAKE); await setAudioModeAsync({ allowsRecording: false, interruptionMode: 'mixWithOthers' }); }
  };
  try {
    await stream.start();
    await stream.startFileRecordingAsync({ uri, format: 'wav' });
  } catch (error) {
    await stop().catch(() => undefined);
    throw new Error('The microphone did not start. Another app or a call may be using it.', { cause: error });
  }
  void activateKeepAwakeAsync(AWAKE);
  // A phone call or another recorder takes the microphone without telling: the samples just stop.
  watch = setInterval(() => { if (Date.now() - delivered > GONE || Date.now() - heard > SILENCE) { clearInterval(watch); lost(); } }, 500);
  return { uri, stop };
};
