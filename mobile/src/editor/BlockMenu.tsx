import { ScrollView, StyleSheet, View } from 'react-native';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { blocks, toneColor, tones } from './blocks';
import type { Command, EditorState } from './contract';
import { Glyph } from './glyphs';
import { Tool } from './Tool';

const NAMES: Record<string, string> = { listItem: 'List item', taskItem: 'To-do', table: 'Table', columns: 'Columns', image: 'Image', databaseEmbed: 'Database', syncedBlock: 'Synced block', attachment: 'File', h4: 'Heading 4', h5: 'Heading 5', h6: 'Heading 6', ...Object.fromEntries(blocks.map(block => [block.kind, block.label])) };
const ACTIONS = [['duplicate', 'Duplicate'], ['copy', 'Copy'], ['up', 'Up'], ['down', 'Down'], ['delete', 'Delete']] as const;
/** Blocks made of text can become another kind of text. */
const TEXT = ['paragraph', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'listItem', 'taskItem', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'callout', 'codeBlock', 'details'];

/** Everything for the block that was picked up, without a second level. */
export function BlockMenu({ block, run }: { block: NonNullable<EditorState['block']>; run(command: Command): void }) {
  const colors = useColors(), name = NAMES[block.type] ?? 'Block';
  return (
    <View accessibilityRole="menu" accessibilityLabel={`${name} actions`} style={{ paddingBottom: 12 }}>
      <View style={styles.head}><T variant="label" style={{ flex: 1 }}>{name}</T><Tool glyph="close" label="Close" onPress={() => run({ do: 'release' })} /></View>
      <View style={styles.actions}>
        {ACTIONS.map(([action, label]) => (
          <Press key={action} style={styles.action} to={.94} disabled={(action === 'up' && !block.up) || (action === 'down' && !block.down)} onPress={() => run({ do: action })} accessibilityRole="menuitem" accessibilityLabel={action === 'up' || action === 'down' ? `Move ${action}` : label}>
            <Glyph name={action} /><T variant="small" numberOfLines={1} maxFontSizeMultiplier={1.1}>{label}</T>
          </Press>
        ))}
      </View>
      {TEXT.includes(block.type) && <Shelf label="Turn into">
        {blocks.filter(item => 'turn' in item).map(({ kind, label }) => <Tool key={kind} glyph={kind} label={`Turn into ${label}`} on={block.type === kind} onPress={() => run({ do: 'turn', kind })} />)}
      </Shelf>}
      {block.tone !== '' && <Shelf label="Colour">
        {tones.map(tone => (
          <Press key={tone} to={.9} style={styles.swatch} onPress={() => run({ do: 'tone', tone })} accessibilityRole="menuitem" accessibilityLabel={tone === 'default' ? 'No colour' : `Colour ${tone}`} accessibilityState={{ selected: block.tone === tone }}>
            <View style={[styles.ring, { borderColor: block.tone === tone ? colors.ink : 'transparent' }]}><View style={[styles.dot, { backgroundColor: toneColor[tone] }, tone === 'default' && { borderWidth: 1.75, borderColor: colors.faint }]} /></View>
          </Press>
        ))}
      </Shelf>}
    </View>
  );
}

const Shelf = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View style={styles.shelf}><T variant="small" tone="soft" style={styles.name} maxFontSizeMultiplier={1.1}>{label}</T>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 12 }} style={{ flex: 1 }}>{children}</ScrollView></View>
);
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 4, height: 46 },
  actions: { flexDirection: 'row', paddingHorizontal: 8, paddingBottom: 6 },
  action: { flex: 1, height: 58, alignItems: 'center', justifyContent: 'center', gap: 5 },
  shelf: { flexDirection: 'row', alignItems: 'center', height: 46 },
  name: { width: 86, paddingLeft: 18 },
  swatch: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 20, height: 20, borderRadius: 10 },
});
