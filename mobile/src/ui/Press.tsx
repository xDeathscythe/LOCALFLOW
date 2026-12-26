import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export type PressProps = Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode; /** Scale while the finger is down. */ to?: number; /** Fills with this colour while the finger is down. */ wash?: string };

/** A pressable that gives a little under the finger. */
export function Press({ style, to = .97, wash, onPressIn, onPressOut, ...props }: PressProps) {
  const down = useSharedValue(0), still = useReducedMotion();
  const give = useAnimatedStyle(() => ({ transform: [{ scale: still ? 1 : 1 - down.get() * (1 - to) }], opacity: 1 - down.get() * .18, ...(wash && { backgroundColor: interpolateColor(down.get(), [0, 1], ['rgba(128,134,150,0)', wash]) }) }));
  return <AnimatedPressable accessibilityRole="button" {...props} style={[style, give, props.disabled && { opacity: .4 }]}
    onPressIn={event => { down.set(withTiming(1, { duration: 90 })); onPressIn?.(event); }}
    onPressOut={event => { down.set(withTiming(0, { duration: 190 })); onPressOut?.(event); }} />;
}
