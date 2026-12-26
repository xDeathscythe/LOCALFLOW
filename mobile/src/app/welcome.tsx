import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/ui/Button';
import { setPrefs } from '@/ui/prefs';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/** First launch: the mark, one sentence, two ways in. */
export default function Welcome() {
  const insets = useSafeAreaInsets(), colors = useColors();
  const leave = (to?: '/pair') => { setPrefs({ welcomed: true }); router.replace('/'); if (to) router.push(to); };
  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + 22 }]}>
      <View style={styles.middle}><Image source={require('../../assets/splash-mark.png')} style={styles.mark} contentFit="contain" tintColor={colors.ink} accessible={false} /></View>
      <T variant="display" accessibilityRole="header">Talk, and your own computer writes it down</T>
      <T tone="soft" style={{ marginTop: 8 }}>Your pages come along, and work without a connection too.</T>
      <Button label="Connect your computer" onPress={() => leave('/pair')} style={{ marginTop: 28 }} />
      <Button quiet label="Start without a computer" onPress={() => leave()} style={{ marginTop: 10 }} />
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24 },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 76, height: 76 },
});
