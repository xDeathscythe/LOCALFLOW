import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { type SharedValue, useAnimatedProps, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { beginVoice, finishVoice, holdVoice } from '@/voice/session';
import { offerMeeting } from '@/voice/RoomMeetings';
import { StoneButton } from '@/voice/StoneButton';
import { notch, setNotchLook } from '../../modules/localflow-keyboard';
import { ON_ACTIVE, signs, useNotchLook } from './notch-look';
import { MARGIN, MIDDLE, outline, RAIL, REST, SCALE, SLOT, STEP } from './notch-shape';
import { Press } from './Press';
import { springs } from './spring';
import { useMotion } from './use-motion';

const HIDDEN = ['/inbox', '/chats', '/chat', '/welcome', '/pair', '/search', '/computer', '/share', '/trash'], AWAKE = 3500, Surface = Animated.createAnimatedComponent(Path);
const isHidden = (path: string) => HIDDEN.includes(path) || (path.startsWith('/garden/') && path !== '/garden/');
const width = (RAIL.depth + MARGIN) * SCALE, height = 2 * MIDDLE * SCALE;
/** Where it starts below the status bar: high at the edge as on the computer, under the buttons of a page. */
const BELOW = 38;

/** The notch from the computer: a thin line at the edge that opens under the finger. Niwa's garden, the microphone and the recordings. */
export function SideNotch() {
  const path = usePathname(), keyboard = useReanimatedKeyboardAnimation(), look = useNotchLook(), [place, setPlace] = useState(notch), high = useSafeAreaInsets().top + BELOW + height / 2;
  // It was dragged over another app, or its side was chosen in the settings.
  useEffect(() => { const look = () => setPlace(before => { const now = notch(); return now.side === before.side && now.y === before.y ? before : now; }); look(); const change = AppState.addEventListener('change', next => { if (next === 'active') look(); }); return () => change.remove(); }, [path]);
  // The one over other apps wears the same theme and hangs at the same height.
  useEffect(() => setNotchLook(look.surface, look.ink, high), [high, look.ink, look.surface]);
  const left = place.side === 'left', away = useAnimatedStyle(() => ({ transform: [{ translateX: keyboard.progress.get() * (left ? -80 : 80) }] }));
  return isHidden(path) ? null
    : <Animated.View style={[styles.place, left ? { left: 0 } : { right: 0 }, { top: (place.y ?? high) - height / 2 }, away]}><Notch left={left} look={look} at={path.startsWith('/garden') ? 0 : path === '/recordings' ? 2 : 1} /></Animated.View>;
}

type Part = 'depth' | 'height' | 'seen' | 'chosen';
/** It shows itself once, when the app opens. */
let greeted = false;

function Notch({ left, look, at }: { left: boolean; look: ReturnType<typeof useNotchLook>; at: number }) {
  const [open, setOpen] = useState(!greeted), [chosen, choose] = useState<number>(), timer = useRef<ReturnType<typeof setTimeout>>(undefined), holding = useRef<Promise<boolean>>(undefined);
  const wake = useCallback((slot?: number) => { setOpen(true); choose(slot); clearTimeout(timer.current); timer.current = setTimeout(() => { setOpen(false); choose(undefined); }, AWAKE); }, []);
  useEffect(() => { greeted = true; timer.current = setTimeout(() => setOpen(false), AWAKE); return () => clearTimeout(timer.current); }, []);

  const selected = chosen ?? at, edge = left ? { left: 0 } : { right: 0 }, inner = left ? { left: (RAIL.depth - SLOT) / 2 * SCALE } : { right: (RAIL.depth - SLOT) / 2 * SCALE };
  const [motion, move] = useMotion<Part>(() => ({ ...REST, seen: 0, chosen: at }));
  useEffect(() => { const to = open ? RAIL : REST, spring = open ? springs.grow : springs.shrink; move({ depth: [to.depth, spring], height: [to.height, spring], seen: open ? [1, springs.reveal] : [0, null] }); }, [move, open]);
  useEffect(() => move({ chosen: [selected, springs.select] }), [move, selected]);
  const surface = useAnimatedProps(() => { const { depth, height } = motion.get(); return { d: outline(depth, height) }; });
  // What stands on it keeps its place, and is seen only as far as the surface has grown.
  const body = useAnimatedStyle(() => { const { depth, height, seen } = motion.get(); return { width: depth * SCALE, height: height * SCALE, top: (MIDDLE - height / 2) * SCALE, opacity: seen }; });
  const still = useAnimatedStyle(() => ({ top: (motion.get().height - RAIL.height) / 2 * SCALE }));
  const accent = useAnimatedStyle(() => ({ transform: [{ translateY: (RAIL.height / 2 + (motion.get().chosen - 1) * STEP - SLOT / 2) * SCALE }] }));
  const handle = useAnimatedStyle(() => ({ opacity: .55 * Math.max(0, 1 - (motion.get().depth - REST.depth) / 7) }));
  const go = (index: number, to: '/garden' | '/recordings') => { wake(index); if (at !== index) router.push(to); };

  return (
    <View style={styles.box}>
      <View style={styles.drawing} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={width} height={height} viewBox={`0 0 ${RAIL.depth + MARGIN} ${2 * MIDDLE}`} style={left && { transform: [{ scaleX: -1 }] }}><Surface animatedProps={surface} fill={look.surface} stroke={look.line} /></Svg>
        <Animated.View style={[styles.handle, edge, left ? { borderTopRightRadius: 3, borderBottomRightRadius: 3 } : { borderTopLeftRadius: 3, borderBottomLeftRadius: 3 }, { backgroundColor: look.ink }, handle]} />
        <Animated.View style={[styles.body, edge, body]}>
          <Animated.View style={[styles.rail, edge, still]}>
            <Animated.View style={[styles.slot, inner, { backgroundColor: look.active }, accent]} />
            {[signs.agent, signs.microphone, signs.recordings].map((sign, index) => <Sign key={index} {...sign} index={index} motion={motion} ink={look.ink} style={inner} />)}
          </Animated.View>
        </Animated.View>
      </View>
      {open ? <View style={[styles.reach, edge]}>
        <Press to={1} style={styles.touch} accessibilityLabel="Niwa's garden" accessibilityState={{ selected: at === 0 }} onPress={() => go(0, '/garden')} />
        <StoneButton style={styles.touch} onTouch={() => wake(1)}>{null}</StoneButton>
        <Press to={1} style={styles.touch} accessibilityLabel="Recordings" accessibilityHint="Hold to record a meeting" onLongPress={() => offerMeeting()} accessibilityState={{ selected: at === 2 }} onPress={() => go(2, '/recordings')} />
      </View> : <Press to={1} style={[styles.cover, edge]} accessibilityLabel="Open the notch" accessibilityHint="Hold to talk" onPress={() => wake()} delayLongPress={320}
        onLongPress={() => { wake(1); holding.current = beginVoice(); holdVoice(); }} onPressOut={() => { const started = holding.current; holding.current = undefined; void started?.then(ok => { if (ok) void finishVoice(); }); }} />}
    </View>
  );
}

/** Each sign takes the chosen colour as far as the green square covers it. */
function Sign({ solid, line, index, motion, ink, style }: { solid: string; line?: string; index: number; motion: SharedValue<Record<Part, number>>; ink: string; style: object }) {
  const covered = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(motion.get().chosen - index)) }));
  const drawing = (color: string) => <Svg width={19 * SCALE} height={19 * SCALE} viewBox="0 0 24 24"><Path d={solid} fill={color} fillRule="evenodd" />{line && <Path d={line} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />}</Svg>;
  return <View style={[styles.slot, style, { top: (RAIL.height / 2 + (index - 1) * STEP - SLOT / 2) * SCALE }]}>{drawing(ink)}<Animated.View style={[styles.over, covered]}>{drawing(ON_ACTIVE)}</Animated.View></View>;
}

const styles = StyleSheet.create({
  // Around the drawing the page stays in reach.
  place: { position: 'absolute', pointerEvents: 'box-none' },
  box: { width, height, pointerEvents: 'box-none' },
  drawing: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  body: { position: 'absolute', overflow: 'hidden' },
  rail: { position: 'absolute', width: RAIL.depth * SCALE, height: RAIL.height * SCALE },
  slot: { position: 'absolute', width: SLOT * SCALE, height: SLOT * SCALE, borderRadius: 11 * SCALE, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  over: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  handle: { position: 'absolute', top: (MIDDLE - 19) * SCALE, width: 2 * SCALE, height: 38 * SCALE },
  // The buttons are narrower than a fingertip, so they reach into the page.
  reach: { position: 'absolute', top: (MIDDLE - 1.5 * STEP) * SCALE, width: RAIL.depth * SCALE + 8 },
  touch: { height: STEP * SCALE },
  cover: { position: 'absolute', top: (MIDDLE - 42) * SCALE, height: 84 * SCALE, width: 30 },
});
