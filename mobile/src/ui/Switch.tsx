import { Pressable, StyleSheet } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useDerivedValue, withSpring } from 'react-native-reanimated';
import { springs, useColors } from './theme';

export function Switch({ value, label, onChange }: { value: boolean; label: string; onChange(value: boolean): void }) {
  const colors = useColors(), at = useDerivedValue(() => withSpring(value ? 1 : 0, springs.settle));
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(at.get(), [0, 1], [colors.raised, colors.ink]) })), stone = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() * 18 }] }));
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} hitSlop={10} onPress={() => onChange(!value)}>
      <Animated.View style={[styles.track, { borderColor: colors.hairline }, track]}><Animated.View style={[styles.stone, { backgroundColor: value ? colors.ground : colors.soft }, stone]} /></Animated.View>
    </Pressable>
  );
}
const styles = StyleSheet.create({ track: { width: 44, height: 26, borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' }, stone: { width: 20, height: 20, borderRadius: 10, marginLeft: 3 } });
