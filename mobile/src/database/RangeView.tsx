import { FlashList } from '@shopify/flash-list';
import { View } from 'react-native';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import type { DatabaseRow } from '@/core';
import type { ViewProps } from './DatabaseScreen';
import { dateOf, propertyText, titleOf } from './values';

/** On a narrow screen, keep the place or date range alongside its page title. */
export function RangeView({ rows, properties, view, head, empty, open, space, more }: ViewProps) {
  const colors = useColors(), timeline = view?.type === 'timeline';
  const key = timeline ? view?.dateProperty : view?.map?.property;
  const property = properties.find(item => item.id === key) ?? properties.find(item => item.type === (timeline ? 'date' : 'place'));
  const range = (row: DatabaseRow) => {
    const value = property && row.values[property.id], date = dateOf(value);
    const end = typeof view?.endProperty === 'string' ? dateOf(row.values[view.endProperty]).start : undefined;
    return { ...date, end: end || date.end || date.start };
  };
  const days = timeline ? rows.flatMap(row => [range(row).start, range(row).end].map(value => Date.parse(value || '')).filter(Number.isFinite)) : [];
  const first = Math.min(...days), span = Math.max(86400000, Math.max(...days) - first);
  return <FlashList data={rows} keyExtractor={row => row.id} ListHeaderComponent={head} ListEmptyComponent={empty} onEndReached={more}
    contentContainerStyle={{ paddingBottom: space }} renderItem={({ item }) => {
      const date = range(item), start = Date.parse(date.start || ''), end = Date.parse(date.end || '');
      const label = property && propertyText(property, timeline ? date : item.values[property.id]);
      return <Press onPress={() => open(item)} style={{ paddingHorizontal: EDGE, paddingVertical: 12, gap: 6 }}>
        <T variant="label">{titleOf(item, properties)}</T>
        <T variant="small" tone="soft">{label || (timeline ? 'No date' : 'No location')}</T>
        {timeline && Number.isFinite(start) && Number.isFinite(end) && <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.raised }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.moss, marginLeft: `${Math.min(98, (start - first) / span * 100)}%`, width: `${Math.max(2, (end - start) / span * 100)}%` }} />
        </View>}
      </Press>;
    }} />;
}
