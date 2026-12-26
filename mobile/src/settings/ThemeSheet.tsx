import { Image } from 'expo-image';
import { ScrollView, StyleSheet, View } from 'react-native';
import { type Settings, setSettings, useSettings } from '@/core';
import { backdrops } from '@/ui/backdrops';
import { Icon } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';

const looks: [id: Settings['theme'], name: string][] = [['night', 'Dark'], ['day', 'Light'], ['system', 'Like the phone']];
/** The theme in a few words, for the settings. */
export const themeName = ({ theme, backdrop }: Settings) => `${looks.find(([id]) => id === theme)![1]}, ${backdrops[backdrop]?.name.toLowerCase() ?? 'plain'}`;

/** Dark or light, and the picture behind the menus. Pages stay black and white. */
export function ThemeSheet() {
  const { theme, backdrop } = useSettings(), colors = useColors();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 12 }}>
      <T variant="heading" accessibilityRole="header" style={styles.title}>Theme</T>
      <View style={[styles.looks, { backgroundColor: colors.raised }]}>
        {looks.map(([id, label]) => (
          <Press key={id} to={.97} style={[styles.look, theme === id && { backgroundColor: colors.ink }]} accessibilityState={{ selected: theme === id }} onPress={() => setSettings({ theme: id })}>
            <T variant="small" tone={theme === id ? 'ground' : 'ink'} numberOfLines={1}>{label}</T>
          </Press>
        ))}
      </View>
      <T variant="small" tone="soft" style={styles.note}>Behind the menus. Pages stay black and white.</T>
      <View style={styles.grid}>
        {[...Object.entries(backdrops), ['', undefined] as const].map(([id, value]) => (
          <Press key={id} to={.96} style={styles.tile} accessibilityLabel={value?.name ?? 'Plain'} accessibilityState={{ selected: backdrop === id }} onPress={() => setSettings({ backdrop: id })}>
            <View style={[styles.picture, { backgroundColor: colors.ground, borderColor: backdrop === id ? colors.ink : colors.hairline, borderWidth: backdrop === id ? 2 : StyleSheet.hairlineWidth }]}>
              {value && <Image source={value.picture} style={StyleSheet.absoluteFill} contentFit="cover" />}
              {backdrop === id && <View style={[styles.check, { backgroundColor: colors.ink }]}><Icon name="check" size={13} tone="ground" width={2.6} /></View>}
            </View>
            <T variant="small" tone={backdrop === id ? 'ink' : 'soft'} numberOfLines={1} style={{ textAlign: 'center' }}>{value?.name ?? 'Plain'}</T>
          </Press>
        ))}
      </View>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  title: { paddingHorizontal: 24, paddingTop: 4, paddingBottom: 12 },
  looks: { marginHorizontal: 20, padding: 3, borderRadius: 12, borderCurve: 'continuous', flexDirection: 'row' },
  look: { flex: 1, height: 38, paddingHorizontal: 6, borderRadius: 9, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  note: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14 },
  tile: { width: '33.333%', padding: 6, gap: 6 },
  picture: { aspectRatio: .62, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden' },
  check: { position: 'absolute', right: 11, top: 11, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
