import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { IconButton } from '@/ui/Button';

/** Plays a recording that is still on the phone. */
export function PlayButton({ audio }: { audio: string }) {
  const player = useAudioPlayer(audio), { playing, didJustFinish } = useAudioPlayerStatus(player);
  const toggle = async () => {
    if (playing) { player.pause(); return; }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    if (didJustFinish || player.currentTime >= player.duration) await player.seekTo(0);
    player.play();
  };
  return <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} size={20} filled onPress={() => void toggle()} />;
}
