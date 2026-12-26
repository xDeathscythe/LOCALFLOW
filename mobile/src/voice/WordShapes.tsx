import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useColors } from '@/ui/theme';

/** Words that are still being written down: small stones where they will be. */
export function WordShapes({ id, height = 22, lines = 1 }: { id: string; height?: number; lines?: number }) {
  const colors = useColors(), still = useReducedMotion(), breath = useSharedValue(.5);
  useEffect(() => { if (!still) breath.set(withRepeat(withTiming(1, { duration: 1100 }), -1, true)); }, [breath, still]);
  const style = useAnimatedStyle(() => ({ opacity: breath.get() }));
  // The same phrase always gets the same shapes.
  let seed = 7; for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) % 9973;
  const widths = Array.from({ length: 4 * lines }, () => { seed = (seed * 197 + 61) % 9973; return height * (1.5 + (seed % 100) / 100 * 3.1); });
  return (
    <Animated.View style={[styles.row, { gap: height * .36 }, style]} accessible accessibilityLabel="Writing this down">
      {widths.map((width, i) => <View key={i} style={{ width, height, borderRadius: height * .5, backgroundColor: colors.faint, opacity: .5 }} />)}
    </Animated.View>
  );
}
const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 7 } });
