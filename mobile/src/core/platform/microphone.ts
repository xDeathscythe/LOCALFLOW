import { File, Paths } from 'expo-file-system';
import { AudioModule, AudioQuality, IOSOutputFormat, type AudioRecorder, requestNotificationPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, setIsAudioActiveAsync, type AudioStream, type AudioStreamBuffer } from 'expo-audio';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import type { Platform } from './types';

// The native module exposes both shared object constructors at runtime.
const nativeAudio = AudioModule;
const AWAKE = 'localflow-voice', GONE = 3500, SILENCE = 30_000;
// iOS delivers the raw microphone here, without the automatic gain other apps get, so quiet speech needs lifting.
const GAIN = process.env.EXPO_OS === 'ios' ? 3 : 1;

async function allowMicrophone() {
  const permission = await requestRecordingPermissionsAsync();
  if (!permission.granted) throw new Error(permission.canAskAgain ? 'LocalFlow needs the microphone to hear you.' : 'LocalFlow may not use the microphone. Turn it on in the phone’s settings.');
}
export const microphone: Platform['microphone'] = async (uri, { samples, lost }) => {
  await allowMicrophone();
  // Works with the silent switch on. Music in other apps pauses while you talk and continues afterwards.
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, interruptionMode: 'doNotMix' });
  const stream: AudioStream = new nativeAudio.AudioStream({ sampleRate: 16_000, channels: 1, encoding: 'int16' });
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

// AudioRecorder owns the Android foreground service and the iOS audio session.
// Both formats can be read before stop, even if the process never gets to close the file.
const ios = process.env.EXPO_OS === 'ios', format = ios ? 'caf' : 'aac';
export const room: Platform['room'] = {
  format,
  uri: id => new File(Paths.document, ios ? 'ExpoAudio' : 'Audio', id + '.' + format).uri,
  async start(fileName) {
    await allowMicrophone();
    if (!ios) await requestNotificationPermissionsAsync().catch(() => undefined);
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, allowsBackgroundRecording: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
    const reset = () => setAudioModeAsync({ allowsRecording: false, allowsBackgroundRecording: false, shouldPlayInBackground: false, interruptionMode: 'mixWithOthers' });
    let recorder: AudioRecorder | undefined;
    try {
      // The direct constructor takes the platform fields at the top level.
      const options = {
        directory: 'document' as const, fileName, extension: '.' + format, sampleRate: 16000, numberOfChannels: 1, bitRate: 64000,
        ...(ios ? { outputFormat: IOSOutputFormat.LINEARPCM, audioQuality: AudioQuality.HIGH, linearPCMBitDepth: 16, linearPCMIsFloat: false, linearPCMIsBigEndian: false }
          : { outputFormat: 'aac_adts', audioEncoder: 'aac' }),
      };
      const own = new nativeAudio.AudioRecorder(options);
      recorder = own;
      await own.prepareToRecordAsync();
      own.record();
      return {
        reactivate: () => setIsAudioActiveAsync(true),
        pause: () => own.pause(),
        resume() {
          // A failed native start can leave Expo in "recording" while AVAudioRecorder is idle.
          if (ios && own.getStatus().isRecording && !own.isRecording) own.pause();
          own.record();
        },
        status() {
          const { canRecord, durationMillis } = own.getStatus();
          return { canRecord, seconds: Math.floor(durationMillis / 1000), recording: own.isRecording };
        },
        async stop() {
          try { await own.stop(); } finally { own.release(); await reset(); }
        },
      };
    } catch (error) {
      recorder?.release(); await reset();
      throw new Error('The microphone did not start. Check whether another app is using it.', { cause: error });
    }
  },
};
