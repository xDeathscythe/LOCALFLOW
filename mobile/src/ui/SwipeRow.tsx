import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Icon, type IconName } from './Icon';
import { T } from './Text';
import { springs } from './theme';

export type SwipeAction = { icon: IconName; label: string; danger?: boolean; run(): void };
const ARMED = 84;

/** Pull a row past the mark and let go. Nothing stays open, so rows can be reused while scrolling. */
export function SwipeRow({ left, right, children }: { left?: SwipeAction; right?: SwipeAction; children: ReactNode }) {
  const x = useSharedValue(0);
  const pan = usePanGesture({
    activeOffsetX: [-16, 16], failOffsetY: [-10, 10], enabled: Boolean(left || right),
    onUpdate: event => {
      'worklet';
      const to = event.translationX, free = to > 0 ? Boolean(left) : Boolean(right), past = Math.abs(to) - ARMED;
      x.set(!free ? 0 : past > 0 ? Math.sign(to) * (ARMED + past * .3) : to);
    },
    onDeactivate: event => {
      'worklet';
      const at = x.get(); x.set(withSpring(0, springs.settle));
      if (event.canceled) return;
      if (at >= ARMED && left) scheduleOnRN(left.run);
      if (at <= -ARMED && right) scheduleOnRN(right.run);
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View>
      {left && <Side action={left} x={x} from="left" />}
      {right && <Side action={right} x={x} from="right" />}
      <GestureDetector gesture={pan}><Animated.View style={slide}>{children}</Animated.View></GestureDetector>
    </View>
  );
}

function Side({ action, x, from }: { action: SwipeAction; x: SharedValue<number>; from: 'left' | 'right' }) {
  const seen = useAnimatedStyle(() => {
    const pulled = from === 'left' ? x.get() : -x.get();
    return { opacity: Math.max(0, Math.min(1, pulled / 44)), transform: [{ scale: pulled >= ARMED ? 1 : .86 }] };
  });
  return (
    <Animated.View style={[styles.side, { [from]: 20 }, seen]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name={action.icon} size={20} tone={action.danger ? 'kaki' : 'soft'} /><T variant="small" tone={action.danger ? 'kaki' : 'soft'}>{action.label}</T>
    </Animated.View>
  );
}
const styles = StyleSheet.create({ side: { position: 'absolute', top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 1 } });
