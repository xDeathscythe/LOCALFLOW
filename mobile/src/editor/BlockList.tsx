import { ScrollView, StyleSheet, View } from 'react-native';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { type BlockKind, findBlocks } from './blocks';
import { Glyph } from './glyphs';
import { Tool } from './Tool';

/** What can be added at the caret. Typing after "/" narrows it. */
export function BlockList({ query, onPick, onClose }: { query: string; onPick(kind: BlockKind): void; onClose(): void }) {
  const colors = useColors();
  return (
    <View style={{ maxHeight: 272 }}>
      <View style={styles.head}>
        <T variant="label" style={{ flexShrink: 1 }} numberOfLines={1}>{query || 'Add a block'}</T>
        <T variant="small" tone="soft" style={{ flex: 1 }} numberOfLines={1}>{query ? '' : 'Type to search'}</T>
        <Tool glyph="close" label="Close" onPress={onClose} />
      </View>
      <ScrollView keyboardShouldPersistTaps="always" contentContainerStyle={styles.grid} accessibilityRole="menu">
        {findBlocks(query).map(({ kind, label }) => (
          <Press key={kind} style={styles.item} onPress={() => onPick(kind)} accessibilityRole="menuitem" accessibilityLabel={label}>
            <View style={[styles.tile, { backgroundColor: colors.raised }]}><Glyph name={kind} size={19} /></View>
            <T variant="label" style={{ flex: 1 }} numberOfLines={1}>{label}</T>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 4, height: 48 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 10 },
  item: { width: '50%', height: 48, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 8 },
  tile: { width: 36, height: 36, borderRadius: 11, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});
