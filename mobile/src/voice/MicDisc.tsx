import { StyleSheet, View } from 'react-native';
import { DOCK } from '@/ui/dock-space';
import { Icon } from '@/ui/Icon';
import { useColors } from '@/ui/theme';

/** The button that ends a recording. */
export function MicDisc() {
  const colors = useColors();
  return (
    <View style={[styles.disc, { backgroundColor: colors.ink, borderColor: colors.hairline }]}>
      <Icon name="stop" size={22} tone="ground" filled />
    </View>
  );
}
const styles = StyleSheet.create({ disc: { width: DOCK, height: DOCK, borderRadius: DOCK / 2, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' } });
