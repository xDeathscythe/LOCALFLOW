import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, useReducedMotion, FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dockBottom } from './dock-space';
import { Press } from './Press';
import { store } from './store';
import { T } from './Text';
import { useColors } from './theme';

type Toast = { key: number; text: string; action?: { label: string; run(): void } };
const toast = store<Toast | undefined>(undefined);
let next = 1;

/** Says what just happened, at the bottom of the screen, with one thing to do about it. */
export function showToast(text: string, action?: Toast['action']) { toast.set({ key: next++, text, action }); }
export const showError = (error: unknown) => showToast(error instanceof Error ? error.message : String(error));
const hide = (key: number) => { if (toast.get()?.key === key) toast.set(undefined); };

export function ToastHost() {
  const value = toast.useValue(), colors = useColors(), insets = useSafeAreaInsets(), still = useReducedMotion(), key = value?.key;
  useEffect(() => { if (key) { const timer = setTimeout(() => hide(key), 5200); return () => clearTimeout(timer); } }, [key]);
  return (
    <View style={[styles.host, { bottom: dockBottom(insets.bottom) + 6 }]}>
      {value && (
        <Animated.View key={value.key} entering={still ? FadeIn : FadeInDown.duration(220)} exiting={still ? FadeOut : FadeOutDown.duration(150)} accessibilityLiveRegion="polite" accessibilityRole="alert"
          style={[styles.toast, { backgroundColor: colors.raised, borderColor: colors.hairline }]}>
          <T variant="label" style={{ flexShrink: 1, paddingVertical: 13 }} numberOfLines={3}>{value.text}</T>
          {value.action && <Press style={styles.action} onPress={() => { value.action?.run(); hide(value.key); }}><T variant="label" tone="soft">{value.action.label}</T></Press>}
        </Animated.View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  host: { position: 'absolute', left: 16, right: 16, alignItems: 'center', pointerEvents: 'box-none' },
  toast: { maxWidth: 480, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 18, borderRadius: 14, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, gap: 16 },
  action: { minHeight: 46, justifyContent: 'center' },
});
