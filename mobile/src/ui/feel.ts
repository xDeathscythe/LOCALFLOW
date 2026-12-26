import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let on = true;
export const setHaptics = (value: boolean) => { on = value; };
/** One light tap: the microphone, a phrase that landed, a drop. Nothing else. */
export const feel = () => { if (on && Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined); };
