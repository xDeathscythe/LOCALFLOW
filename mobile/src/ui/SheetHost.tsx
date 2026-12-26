import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { CloseSheet, dropSheet, type SheetEntry, useSheets } from './sheets';
import { springs, useColors } from './theme';

export const SheetHost = () => useSheets().map(entry => <Sheet key={entry.key} entry={entry} />);

function Sheet({ entry }: { entry: SheetEntry }) {
  const colors = useColors(), insets = useSafeAreaInsets(), { height } = useWindowDimensions(), still = useReducedMotion();
  const y = useSharedValue(height), shown = useSharedValue(0), tall = useSharedValue(height), [closing, setClosing] = useState(false);
  const keyboard = useReanimatedKeyboardAnimation(), placed = useRef(false);

  const gone = useCallback(() => dropSheet(entry.key), [entry.key]);
  const close = useCallback((velocity = 0) => {
    setClosing(true); shown.set(withTiming(0, { duration: 180 }));
    y.set(withSpring(tall.get() + 40, { ...springs.settle, velocity, overshootClamping: true }, () => { scheduleOnRN(gone); })); // also when a turned screen or a finger cuts the motion short
  }, [gone, shown, tall, y]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    if (Platform.OS === 'web') document.addEventListener('keydown', escape);
    return () => { back.remove(); if (Platform.OS === 'web') document.removeEventListener('keydown', escape); };
  }, [close]);

  const pan = usePanGesture({
    activeOffsetY: [-12, 8], failOffsetX: [-24, 24],
    onUpdate: event => { 'worklet'; y.set(event.translationY > 0 ? event.translationY : event.translationY / 6); shown.set(1 - Math.max(0, event.translationY) / tall.get()); },
    onDeactivate: event => {
      'worklet';
      if (event.velocityY > 700 || event.translationY > tall.get() * .35) scheduleOnRN(close, event.velocityY);
      else { y.set(withSpring(0, springs.open)); shown.set(withTiming(1, { duration: 160 })); }
    },
  });
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: still ? 0 : y.get() }], opacity: still ? shown.get() : 1 }));
  const veil = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const room = useAnimatedStyle(() => ({ paddingBottom: -keyboard.height.get() }));
  const base = useAnimatedStyle(() => ({ height: Math.max(0, (Math.max(insets.bottom, 14)) * (1 - keyboard.progress.get())) }));

  return (
    <View style={[StyleSheet.absoluteFill, { pointerEvents: closing ? 'none' : 'auto' }]} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.veil }, veil]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close" accessibilityRole="button" onPress={() => close()} />
      </Animated.View>
      <Animated.View style={[styles.room, { paddingTop: insets.top + 14 }, room]}>
        <Animated.View style={[styles.sheet, { backgroundColor: colors.stone, borderColor: colors.hairline }, entry.tall && { flex: 1 }, place]}
          onLayout={event => {
            const first = !placed.current; placed.current = true; tall.set(event.nativeEvent.layout.height);
            if (first) { y.set(event.nativeEvent.layout.height); y.set(withSpring(0, springs.open)); shown.set(withTiming(1, { duration: 200 })); }
          }}>
          <GestureDetector gesture={pan}>
            <View style={styles.grab} accessible={false}><View style={[styles.bar, { backgroundColor: colors.faint }]} /></View>
          </GestureDetector>
          <CloseSheet.Provider value={close}>{entry.node}</CloseSheet.Provider>
          <Animated.View style={base} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, justifyContent: 'flex-end', pointerEvents: 'box-none' },
  sheet: { width: '100%', maxWidth: 620, alignSelf: 'center', flexShrink: 1, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderCurve: 'continuous', borderTopWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  grab: { height: 26, alignItems: 'center', justifyContent: 'center' },
  bar: { width: 32, height: 3, borderRadius: 2, opacity: .45 },
});
