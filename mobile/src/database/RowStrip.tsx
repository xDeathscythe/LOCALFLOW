import { ScrollView, StyleSheet, View } from 'react-native';
import { useDatabase, useNode } from '@/core';
import { Icon } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { openSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { editProperty, PropertyRows } from './PropertySheet';
import { propertyIcon } from './PropertyValue';
import { StatusDot } from './StatusDot';
import { progressOf, propertyText, titleOf } from './values';

export const ROW_STRIP = 56;
/** The properties of a row above its page: touch one to change it, or open them all. */
export function RowStrip({ databaseId, pageId }: { databaseId: string; pageId: string }) {
  const locked = useNode(pageId)?.presentation?.locked;
  const { database, rows } = useDatabase(databaseId, { pageId }), row = rows.find(item => item.pageId === pageId || item.id === pageId), colors = useColors();
  const properties = database.properties.filter(property => property.type !== 'title').map(property => locked ? { ...property, readonly: true } : property);
  return (
    <View style={[styles.strip, { borderBottomColor: colors.hairline }]}>
      {row && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.values}>
        {properties.map(property => {
          const value = row.values[property.id], text = propertyText(property, value), plain = property.type !== 'status';
          return (
            <Press key={property.id} style={[styles.value, { backgroundColor: text ? colors.raised : 'transparent', borderColor: text ? 'transparent' : colors.hairline }]} onPress={() => editProperty({ databaseId, rowId: row.id, property, value })} accessibilityLabel={`${property.name}, ${text || 'empty'}`}>
              {plain ? <Icon name={propertyIcon(property.type)} size={15} tone={property.type === 'checkbox' && value ? 'moss' : 'soft'} /> : <StatusDot progress={progressOf(property, value)} size={15} />}
              <T variant="small" tone={text ? 'ink' : 'soft'} numberOfLines={1} style={{ maxWidth: 170 }}>{property.type === 'checkbox' ? property.name : text || property.name}</T>
            </Press>
          );
        })}
      </ScrollView>}
      {row && <Press style={[styles.all, { borderLeftColor: colors.hairline }]} accessibilityLabel="All properties" onPress={() => openSheet(<AllProperties databaseId={databaseId} pageId={pageId} />)}><Icon name="settings" size={19} tone="soft" /></Press>}
    </View>
  );
}

function AllProperties({ databaseId, pageId }: { databaseId: string; pageId: string }) {
  const locked = useNode(pageId)?.presentation?.locked;
  const { database, rows } = useDatabase(databaseId, { pageId }), row = rows.find(item => item.pageId === pageId || item.id === pageId);
  if (!row) return null;
  return <><T variant="heading" accessibilityRole="header" numberOfLines={2} style={{ paddingHorizontal: 24, paddingBottom: 8 }}>{titleOf(row, database.properties)}</T><PropertyRows databaseId={databaseId} rowId={row.id} properties={database.properties.filter(property => property.type !== 'title').map(property => locked ? { ...property, readonly: true } : property)} values={row.values} /></>;
}
const styles = StyleSheet.create({
  strip: { height: ROW_STRIP, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  values: { paddingHorizontal: 16, gap: 7, alignItems: 'center' },
  value: { height: 38, borderRadius: 12, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, paddingLeft: 10, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 7 },
  all: { width: 52, height: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: StyleSheet.hairlineWidth },
});
