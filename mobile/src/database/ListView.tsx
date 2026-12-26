import { FlashList } from '@shopify/flash-list';
import { StyleSheet, View } from 'react-native';
import type { DatabaseProperty, DatabaseRow } from '@/core';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import { PropertyValue } from './PropertyValue';
import { editProperty } from './PropertySheet';
import { StatusDot } from './StatusDot';
import type { ViewProps } from './DatabaseScreen';
import { groupedRows, progressOf, telling, propertyText, textOf, titleOf } from './values';

/** One calm line per row: how far it is, its name, and the few values that say most. */
export function ListView({ groups, databaseId, properties, view, rows, open, more, space, head, empty }: ViewProps) {
  const status = properties.find(property => property.type === 'status' && (!Array.isArray(view?.visible) || view.visible.includes(property.id))), rest = telling(properties, view);
  return (
    <FlashList data={groupedRows(rows, groups)} keyExtractor={item => item.key} onEndReached={more} onEndReachedThreshold={.6} contentContainerStyle={{ paddingBottom: space }} ListHeaderComponent={head} ListEmptyComponent={empty}
      renderItem={({ item }) => 'label' in item ? <T variant="heading" style={{ padding: 14 }}>{item.label}</T> :
        <Line databaseId={databaseId} row={item.row} properties={properties} status={status} rest={rest} preview={view?.type === 'feed'} onPress={() => open(item.row)} />} />
  );
}

function Line({ databaseId, row, properties, status, rest, preview, onPress }: { preview: boolean; databaseId: string; row: DatabaseRow; properties: DatabaseProperty[]; status?: DatabaseProperty; rest: DatabaseProperty[]; onPress(): void }) {
  const colors = useColors(), told = rest.filter(property => property !== status && propertyText(property, row.values[property.id])).slice(0, 3);
  return (
    <View style={[styles.line, { borderBottomColor: colors.hairline }]}>
      {status && (
        <Press style={styles.status} onPress={() => editProperty({ databaseId, rowId: row.id, property: status, value: row.values[status.id] })} accessibilityLabel={`${status.name}: ${textOf(row.values[status.id]) || 'empty'}`}>
          <StatusDot progress={progressOf(status, row.values[status.id])} />
        </Press>
      )}
      <Press to={.985} style={[styles.text, !status && { paddingLeft: EDGE }]} onPress={onPress}>
        <T variant="label" style={styles.name} numberOfLines={2}>{titleOf(row, properties)}</T>
        {preview && !!row.page?.preview && <T tone="soft" numberOfLines={6}>{row.page.preview}</T>}
        {told.length > 0 && <View style={styles.values}>{told.map(property => <PropertyValue key={property.id} property={property} value={row.values[property.id]} named />)}</View>}
      </Press>
    </View>
  );
}

export const EmptyRows = ({ searching }: { searching: boolean }) => <T tone="soft" style={{ padding: EDGE }}>{searching ? 'No row has these words.' : 'Nothing here yet. Add the first row with the plus above.'}</T>;
const styles = StyleSheet.create({
  line: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 62 },
  status: { width: 54, paddingLeft: 6, paddingTop: 15, alignItems: 'center' },
  text: { flex: 1, paddingRight: EDGE, paddingVertical: 13, gap: 6, justifyContent: 'center' },
  name: { fontSize: 16.5, lineHeight: 22 },
  values: { flexDirection: 'row', alignItems: 'center', gap: 12, overflow: 'hidden' },
});
