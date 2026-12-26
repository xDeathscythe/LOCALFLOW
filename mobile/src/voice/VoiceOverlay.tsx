import { useKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { onLevel, useLink, useVoice } from '@/core';
import { DOCK, dockBottom } from '@/ui/dock-space';
import { feel } from '@/ui/feel';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { clock } from '@/ui/time';
import { MicDisc } from './MicDisc';
import { dropVoice, finishVoice, leaveVoice, lostVoice, useStoneVoice } from './session';
import { WordShapes } from './WordShapes';

/** Mounted only while there is something to show, so an idle app pays nothing for it. */
export function VoiceOverlay() {
  const voice = useStoneVoice(), active = voice !== false, [mounted, setMounted] = useState(false), gone = useCallback(() => setMounted(false), []);
  if (active && !mounted) setMounted(true);
  return mounted ? <VoiceScreen active={active} held={voice === 'held'} onGone={gone} /> : null;
}

function VoiceScreen({ active, held, onGone }: { active: boolean; held: boolean; onGone(): void }) {
  useKeepAwake();
  const voice = useVoice(), link = useLink(), colors = useColors(), insets = useSafeAreaInsets(), { height } = useWindowDimensions(), still = useReducedMotion();
  const listening = voice.phase === 'listening', scroll = useRef<ScrollViewInstance>(null);
  const button = dockBottom(insets.bottom), shown = useSharedValue(0), loud = useSharedValue(0);

  useEffect(() => { shown.set(withTiming(active ? 1 : 0, { duration: 180 }, finished => { 'worklet'; if (finished && !active) scheduleOnRN(onGone); })); }, [active, onGone, shown]);
  useEffect(() => { if (!listening) { loud.set(withTiming(0)); return; } return onLevel(level => loud.set(withTiming(level, { duration: 110 }))); }, [listening, loud]);
  useEffect(() => { const back = BackHandler.addEventListener('hardwareBackPress', () => { if (!active) return false; (voice.phase === 'finishing' ? leaveVoice : dropVoice)(); return true; }); return () => back.remove(); }, [active, voice.phase]);

  const phase = useRef(voice.phase);
  useEffect(() => { if (active && voice.phase === 'idle' && phase.current !== 'idle') lostVoice(voice.error); phase.current = voice.phase; }, [active, voice.error, voice.phase]);

  const finished = voice.phrases.filter(phrase => phrase.state === 'done').length, before = useRef(0);
  useEffect(() => { if (finished > before.current) feel(); before.current = finished; }, [finished]);

  const screen = useAnimatedStyle(() => ({ opacity: shown.get() })), halo = useAnimatedStyle(() => ({ transform: [{ scale: 1 + loud.get() * .9 }] }));
  const finish = () => { if (listening) void finishVoice(); }, ending = voice.phase === 'finishing', leave = ending ? leaveVoice : dropVoice;
  const offline = link.phase !== 'online', last = voice.phrases.length - 1;

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.ground }, screen, { pointerEvents: active ? 'auto' : 'none' }]} accessibilityViewIsModal>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <T variant="label" style={styles.time} accessibilityRole="timer" accessibilityLabel={`Recording, ${voice.seconds} seconds`}>{clock(voice.seconds)}</T>
        <T variant="small" tone="soft" numberOfLines={1} style={{ flexShrink: 1 }}>{ending ? 'Writing down the last words' : offline ? 'Saved on this phone' : `Written down by ${link.computer ?? 'your computer'}`}</T>
      </View>
      <ScrollView ref={scroll} style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={styles.phrases} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: !still })}>
        {!voice.phrases.length && <T variant="title" tone="soft" style={styles.hint}>{offline
          ? 'Your computer is not reachable. This recording is saved, and the text appears when the computer is back.'
          : voice.phase === 'starting' ? 'Opening the microphone' : 'Talk. The text appears each time you pause.'}</T>}
        {voice.phrases.map((phrase, i) => (
          <Animated.View key={phrase.id} entering={FadeIn.duration(200)}>
            {phrase.text !== undefined
              ? <Animated.View entering={FadeIn.duration(240)}><T style={styles.phrase} tone={i >= last - 1 ? 'ink' : 'soft'}>{phrase.text}</T></Animated.View>
              : phrase.state === 'sending' ? <WordShapes id={phrase.id} /> : <T variant="body" tone="soft">{phrase.state === 'waiting' ? 'Saved, waiting for your computer' : 'This part could not be written down. It is saved and can be tried again.'}</T>}
          </Animated.View>
        ))}
        {voice.error && <T tone="kaki" accessibilityRole="alert">{voice.error}</T>}
      </ScrollView>
      <View style={[styles.bar, { marginBottom: button }]}>
        {held ? <T variant="label" tone="soft" style={styles.release}>Let go to finish</T> : <Press style={styles.side} onPress={leave}><T variant="label" tone="soft">{ending ? 'Close' : 'Cancel'}</T></Press>}
        <View>
          <Animated.View style={[styles.halo, { backgroundColor: colors.raised }, halo]} />
          <Press to={.94} hitSlop={10} onPress={finish} accessibilityLabel="Finish recording"><MicDisc /></Press>
        </View>
        {held || ending ? !held && <View style={styles.side} /> : <Press style={styles.side} onPress={finish}><T variant="label" tone="soft">Finish</T></Press>}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 24, paddingBottom: 8, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 16 },
  time: { fontVariant: ['tabular-nums'] },
  phrases: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 24, gap: 10, paddingVertical: 12, maxWidth: 680, width: '100%', alignSelf: 'center' },
  phrase: { fontSize: 20, lineHeight: 29 },
  hint: { fontWeight: '400', lineHeight: 29 },
  bar: { height: DOCK, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  side: { flex: 1, height: DOCK, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: DOCK, height: DOCK, borderRadius: DOCK / 2 },
  release: { position: 'absolute', bottom: DOCK + 30 },
});
