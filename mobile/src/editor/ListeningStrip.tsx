import { useKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { onLevel, useVoice } from '@/core';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { clock } from '@/ui/time';

const Line = Animated.createAnimatedComponent(Path), POINTS = 44, WIDTH = 200, HEIGHT = 32;

/** What the toolbar becomes while the microphone is open. */
export function ListeningStrip({ onStop }: { onStop(): void }) {
  useKeepAwake();
  const { phase, seconds } = useVoice(), colors = useColors(), levels = useSharedValue<number[]>(Array(POINTS).fill(0)), listening = phase === 'listening';
  useEffect(() => onLevel(level => { levels.set([...levels.get().slice(1), level]); }), [levels]);
  // The last second and a half of loudness, drawn as one line that swings around its middle.
  const wave = useAnimatedProps(() => {
    const step = WIDTH / (POINTS - 1); let d = '';
    levels.get().forEach((level, i) => { const y = HEIGHT / 2 + (i % 2 ? 1 : -1) * Math.min(1, level) * (HEIGHT / 2 - 2) * Math.min(1, i / 6, (POINTS - 1 - i) / 2 + .4); d += `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${y.toFixed(1)}`; });
    return { d };
  });
  return (
    <View style={styles.row}>
      <T variant="label" style={styles.time} accessibilityRole="timer" accessibilityLabel={`Listening, ${seconds} seconds`} maxFontSizeMultiplier={1.15}>{clock(seconds)}</T>
      <View style={{ flex: 1 }}>
        <Svg width="100%" height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Line animatedProps={wave} stroke={colors.kaki} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={listening ? 1 : .35} />
        </Svg>
      </View>
      <Press style={[styles.stop, { backgroundColor: colors.kaki }]} disabled={!listening} onPress={onStop} accessibilityLabel="Stop dictation">
        <T variant="label" tone="ground" maxFontSizeMultiplier={1.15}>{phase === 'finishing' ? 'Finishing' : 'Stop'}</T>
      </Press>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', height: 48, gap: 12, paddingLeft: 16, paddingRight: 5 },
  time: { fontVariant: ['tabular-nums'], minWidth: 38 },
  stop: { height: 38, borderRadius: 13, borderCurve: 'continuous', paddingHorizontal: 17, justifyContent: 'center' },
});
