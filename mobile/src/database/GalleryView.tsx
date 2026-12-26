import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { assetFile, type DatabaseProperty, type DatabaseRow, useNode } from '@/core';
import { PageIcon } from '@/pages/PageIcon';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import type { ViewProps } from './DatabaseScreen';
import { PropertyValue } from './PropertyValue';
import { telling, propertyText, titleOf } from './values';

/** Two columns of cards with the page's cover, when it has one. */
export function GalleryView({ properties, view, rows, open, more, space, head, empty }: ViewProps) {
  return (
    <FlashList data={rows} numColumns={2} masonry keyExtractor={row => row.id} onEndReached={more} contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: space }} ListHeaderComponent={head && <View style={{ marginHorizontal: -10, paddingBottom: 8 }}>{head}</View>} ListEmptyComponent={empty}
      renderItem={({ item }) => <Card row={item} properties={properties} told={telling(properties, view).concat(view?.visible || view?.order ? [] : properties.filter(property => property.type === 'status')).filter(property => propertyText(property, item.values[property.id])).slice(0, 3)} onPress={() => open(item)} />} />
  );
}

function Card({ row, properties, told, onPress }: { row: DatabaseRow; properties: DatabaseProperty[]; told: DatabaseProperty[]; onPress(): void }) {
  const colors = useColors(), node = useNode(row.pageId ?? ''), cover = node?.presentation?.cover, [file, setFile] = useState<{ cover: string; uri: string }>();
  useEffect(() => { let current = true; if (cover && row.pageId) assetFile(row.pageId, cover).then(uri => { if (current) setFile({ cover, uri }); }, () => undefined); return () => { current = false; }; }, [cover, row.pageId]);
  return (
    <Press style={[styles.card, { backgroundColor: colors.stone, borderColor: colors.hairline }]} onPress={onPress}>
      {cover && <Image source={file?.cover === cover ? file.uri : undefined} style={[styles.cover, { backgroundColor: colors.raised }]} contentFit="cover" contentPosition={{ top: `${node?.presentation?.coverPosition ?? 50}%`, left: '50%' }} />}
      <View style={styles.text}>
        {node?.presentation?.iconText && <PageIcon node={node} size={22} />}
        <T variant="label" style={{ fontSize: 16.5, lineHeight: 22 }} numberOfLines={4}>{titleOf(row, properties)}</T>
        {told.map(property => <View key={property.id} style={{ alignItems: 'flex-start' }}><PropertyValue property={property} value={row.values[property.id]} named /></View>)}
      </View>
    </Press>
  );
}
const styles = StyleSheet.create({ card: { margin: 5, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' }, cover: { width: '100%', aspectRatio: 1.5 }, text: { padding: 15, paddingBottom: 16, gap: 7, minHeight: 96 } });
