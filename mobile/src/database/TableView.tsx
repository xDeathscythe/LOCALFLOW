import { useState } from 'react';
import { Movable, RowOrder } from './RowOrder';
import { FlashList } from '@shopify/flash-list';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, type SharedValue, useAnimatedStyle, useSharedValue, withDecay } from 'react-native-reanimated';
import { useNode, type DatabaseProperty, type DatabaseRow } from '@/core';
import { Icon } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import type { ViewProps } from './DatabaseScreen';
import { editProperty } from './PropertySheet';
import { propertyIcon, PropertyValue } from './PropertyValue';
import { groupedRows, shownIn, propertyText, titleOf } from './values';

const CELL = 132;
/** A table for a narrow screen: names stay put, the values under them slide sideways together. */
export function TableView({ revision, groups, databaseId, properties, view, rows, open, more, space, head, empty }: ViewProps) {
  const screen = useWindowDimensions(), [pane, resize] = useState(0);
  const order = { databaseId, revision: groups?.length ? undefined : revision, rows, view };
  const grip = screen.width >= 620 && order.revision && !(Array.isArray(view?.sorts) && view.sorts.length) ? 36 : 0;
  const cells = shownIn(properties, view), width = (pane || screen.width) - grip, colors = useColors(), x = useSharedValue(0), from = useSharedValue(0), end = Math.min(0, width - EDGE * 2 - cells.length * CELL);
  const data = groupedRows(rows, groups);
  const pan = usePanGesture({
    activeOffsetX: [-10, 10], failOffsetY: [-10, 10],
    onBegin: () => { 'worklet'; cancelAnimation(x); from.set(x.get()); },
    onUpdate: event => { 'worklet'; const to = from.get() + event.translationX; x.set(to > 0 ? to * .25 : to < end ? end + (to - end) * .25 : to); },
    onDeactivate: event => { 'worklet'; x.set(withDecay({ velocity: event.velocityX, clamp: [end, 0], rubberBandEffect: true, rubberBandFactor: .5 })); },
  });
  return (
    <GestureDetector gesture={pan}>
      <View style={{ flex: 1 }} onLayout={event => resize(event.nativeEvent.layout.width)}>
        <RowOrder {...order}>
        <FlashList data={[undefined, ...data]} keyExtractor={row => row?.key ?? 'names'} getItemType={row => !row ? 'names' : 'label' in row ? 'group' : 'row'} stickyHeaderIndices={[0]} onEndReached={more} onEndReachedThreshold={.6}
          contentContainerStyle={{ paddingBottom: space }} ListHeaderComponent={head} ListFooterComponent={rows.length ? null : empty as never}
          renderItem={({ item }) => item ? 'label' in item ? <T variant="heading" style={{ padding: 14 }}>{item.label}</T> :
            <Movable {...order} row={item.row} label={titleOf(item.row, properties)}>
              <Row databaseId={databaseId} row={item.row} cells={cells} properties={properties} x={x} onPress={() => open(item.row)} />
            </Movable> : (
            <View style={[styles.names, { paddingLeft: grip, backgroundColor: colors.ground, borderColor: colors.hairline }]}>
              <Slide x={x}>{cells.map(property => <View key={property.id} style={[styles.cell, styles.head]}><Icon name={propertyIcon(property.type)} size={14} tone="soft" /><T variant="small" tone="soft" numberOfLines={1} style={{ flexShrink: 1 }}>{property.name}</T></View>)}</Slide>
            </View>
          )} />
        </RowOrder>
      </View>
    </GestureDetector>
  );
}

function Slide({ x, children }: { x: SharedValue<number>; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return <Animated.View style={[styles.slide, style]}>{children}</Animated.View>;
}

function Row({ databaseId, row, cells, properties, x, onPress }: { databaseId: string; row: DatabaseRow; cells: DatabaseProperty[]; properties: DatabaseProperty[]; x: SharedValue<number>; onPress(): void }) {
  const colors = useColors(), locked = useNode(row.pageId ?? row.id)?.presentation?.locked;
  return (
    <View style={[styles.row, { borderBottomColor: colors.hairline }]}>
      <Press to={.985} style={styles.title} onPress={onPress}><T variant="label" style={{ fontSize: 16.5 }} numberOfLines={1}>{titleOf(row, properties)}</T></Press>
      <Slide x={x}>
        {cells.map(property => {
          const value = row.values[property.id];
          return <Press key={property.id} style={styles.cell} onPress={() => editProperty({ databaseId, rowId: row.id, property: locked ? { ...property, readonly: true } : property, value })} accessibilityLabel={`${property.name}: ${propertyText(property, value) || 'empty'}`}>
            {propertyText(property, value) ? <PropertyValue property={property} value={value} /> : <View style={[styles.none, { backgroundColor: colors.hairline }]} />}
          </Press>;
        })}
      </Slide>
    </View>
  );
}
const styles = StyleSheet.create({
  names: { height: 38, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  slide: { flexDirection: 'row', paddingHorizontal: EDGE },
  cell: { width: CELL, paddingRight: 14, minHeight: 34, justifyContent: 'center', alignItems: 'flex-start', overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 6 },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 9, overflow: 'hidden' },
  title: { paddingHorizontal: EDGE, paddingTop: 13, paddingBottom: 3 },
  none: { width: 14, height: 2, borderRadius: 1 },
});
