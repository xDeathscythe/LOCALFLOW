import { StyleSheet, View } from 'react-native';
import type { DatabaseProperty } from '@/core';
import { Icon, type IconName } from '@/ui/Icon';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { StatusDot } from './StatusDot';
import { listOf, progressOf, propertyText } from './values';

export const propertyIcon = (type: string): IconName => ({
  title: 'text', text: 'text', number: 'number', select: 'list', multi_select: 'tags', status: 'status', date: 'calendar', checkbox: 'checkbox', url: 'link', email: 'email', phone: 'phone',
  person: 'person', files: 'file', relation: 'open', formula: 'formula', rollup: 'formula', button: 'play',
} as Record<string, IconName>)[type] ?? 'text';

export const Chip = ({ children }: { children: string }) => {
  const colors = useColors();
  return <View style={[styles.chip, { backgroundColor: colors.raised }]}><T variant="small" numberOfLines={1} style={styles.word}>{children}</T></View>;
};

/** One value the way it is easiest to read. Draws nothing when it is empty. */
export function PropertyValue({ property, value, named, lines = 1 }: { property: DatabaseProperty; value: unknown; /** Show the name of a checkbox. */ named?: boolean; lines?: number }) {
  const text = propertyText(property, value);
  if (!text) return null;
  if (property.type === 'status') return <View style={styles.pair}><StatusDot progress={progressOf(property, value)} size={15} /><T variant="small" numberOfLines={1}>{text}</T></View>;
  if (property.type === 'checkbox' && value === true) return <View style={styles.pair}><Icon name="check" size={15} tone="moss" width={2.6} />{named && <T variant="small" numberOfLines={1}>{property.name}</T>}</View>;
  if (property.type === 'select') return <Chip>{text}</Chip>;
  if (property.type === 'multi_select') return <View style={styles.chips}>{listOf(value).map(name => <Chip key={name}>{name}</Chip>)}</View>;
  return <T variant="small" tone="soft" numberOfLines={lines} style={property.type === 'number' && styles.number}>{text}</T>;
}
const styles = StyleSheet.create({
  chip: { borderRadius: 7, borderCurve: 'continuous', paddingHorizontal: 8, paddingVertical: 2.5, maxWidth: 190 },
  word: { fontSize: 13, lineHeight: 17.5 },
  chips: { flexDirection: 'row', gap: 5, flexShrink: 1, overflow: 'hidden' },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  number: { fontVariant: ['tabular-nums'] },
});
