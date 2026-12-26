import { groupValue, viewGrouping } from '~/host/notes/database-engine.mjs';
import type { Property, DatabaseView } from '~/src/lib/database';
import { Movable, RowOrder } from './RowOrder';
import { FlashList } from '@shopify/flash-list';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeOut, measure, scrollTo, type SharedValue, useAnimatedRef, useAnimatedStyle, useFrameCallback, useScrollOffset, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { type DatabaseProperty, type DatabaseRow, editLayout } from '@/core';
import { ActionList } from '@/ui/ActionList';
import { feel } from '@/ui/feel';
import { Press } from '@/ui/Press';
import { openSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import { showError } from '@/ui/toast';
import type { ViewProps } from './DatabaseScreen';
import { PropertyValue } from './PropertyValue';
import { StatusDot } from './StatusDot';
import { progressOf, telling, propertyText, textOf, titleOf } from './values';

const GAP = 10, PAD = 12, TURN = 620;
type Column = { key?: string; count?: number; name: string; rows: DatabaseRow[] };
type Drag = { x: SharedValue<number>; y: SharedValue<number>; dx: SharedValue<number>; dy: SharedValue<number>; on: SharedValue<boolean> };

/** Columns to swipe between. Hold a card to lift it; carry it to the edge to turn to the next column. */
export function BoardView({ revision, databaseId, properties, view, rows, groups, more, open, space, head }: ViewProps) {
  const [pane, resize] = useState(0), screen = useWindowDimensions(), width = pane || screen.width, wide = Math.min(width * .8, 340), pitch = wide + GAP, colors = useColors();
  const group = properties.find(property => property.id === (view?.group?.property ?? view?.groupBy)) ?? properties.find(property => property.type === 'status' || property.type === 'select');
  const columns = useMemo<Column[]>(() => {
    if (!group) return [];
    if (groups?.length) {
      const byId = new Map(rows.map(row => [row.id, row]));
      return groups.filter(column => !column.hidden).map(column => ({
        key: column.key, name: column.label, count: column.count, rows: (column.rowIds ?? []).flatMap(id => byId.get(id) ?? []),
      }));
    }
    const names = [...new Set([...(group.options ?? []).map(option => option.name), ...rows.map(row => textOf(row.values[group.id]))])], none = names.includes('') || rows.some(row => !textOf(row.values[group.id]));
    return [...names.filter(Boolean), ...(none ? [''] : [])].map(name => ({ name, rows: rows.filter(row => textOf(row.values[group.id]) === name) }));
  }, [group, groups, rows]);
  const told = telling(properties, view).filter(property => property.id !== group?.id);

  const [lifted, setLifted] = useState<DatabaseRow>(), board = useAnimatedRef<Animated.View>(), scroller = useAnimatedRef<Animated.ScrollView>(), offset = useScrollOffset(scroller);
  const drag: Drag = { x: useSharedValue(0), y: useSharedValue(0), dx: useSharedValue(0), dy: useSharedValue(0), on: useSharedValue(false) };
  const target = useSharedValue(-1), turned = useSharedValue(0);
  const count = columns.length, furthest = Math.max(0, PAD * 2 + count * pitch - GAP - width);

  // Runs only while a card is in the air: a finger resting at the edge sends no events of its own.
  const { setActive } = useFrameCallback(({ timestamp }) => {
    'worklet';
    if (!drag.on.get()) return;
    const x = drag.x.get() - (measure(board)?.pageX ?? 0);
    target.set(Math.max(0, Math.min(count - 1, Math.floor((offset.get() + x - PAD) / pitch))));
    const way = x > width - 46 ? 1 : x < 46 ? -1 : 0;
    if (!way) turned.set(timestamp - TURN * .55);
    else if (timestamp - turned.get() > TURN) { turned.set(timestamp); scrollTo(scroller, Math.max(0, Math.min(furthest, (Math.round(offset.get() / pitch) + way) * pitch)), 0, true); }
  }, false);
  useEffect(() => { setActive(Boolean(lifted)); }, [lifted, setActive]);

  const put = (row: DatabaseRow, name: string) => {
    if (!revision || !group || group.readonly || !['select', 'status', 'checkbox'].includes(group.type)) return;
    const column = columns.find(c => c.name === name);
    const value = groupValue(group as Property, viewGrouping(view as DatabaseView) ?? {}, column?.key ?? name);
    if (value !== undefined && value !== row.values[group.id]) void editLayout({ id: databaseId, revision, rows: [{ id: row.id, values: { [group.id]: value } }] }).catch(showError);
  };
  const drop = (row: DatabaseRow, at: number, moved: boolean) => {
    setLifted(undefined);
    if (moved && columns[at]) { feel(); put(row, columns[at].name); }
    // Held and let go in place: the same choice as a list, which also works without dragging.
    else if (!moved) openSheet(<ActionList title={`Move ${titleOf(row, properties)} to`} actions={columns.map(column => ({ label: column.name || `No ${group?.name}`, checked: textOf(row.values[group!.id]) === column.name, run: () => put(row, column.name) }))} />);
  };
  const ghost = useAnimatedStyle(() => ({ transform: [{ translateX: drag.x.get() - drag.dx.get() }, { translateY: drag.y.get() - drag.dy.get() }, { rotate: '1.4deg' }, { scale: 1.02 }] }));

  if (!group) return <View>{head}<T tone="soft" style={{ padding: EDGE }}>A board needs a status or a choice to group by. Add one in Manage properties.</T></View>;
  return (
    <View style={{ flex: 1 }}>
      {head}
      <Animated.View onLayout={event => resize(event.nativeEvent.layout.width)} ref={board} style={{ flex: 1 }} collapsable={false}>
        <Animated.ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={pitch} scrollEnabled={!lifted} contentContainerStyle={{ paddingHorizontal: PAD, gap: GAP }}>
          {columns.map((column, at) => (
            <Pile key={column.key ?? column.name} at={at} target={target} width={wide}>
              <View style={styles.head}>
                {group.type === 'status' && <StatusDot progress={progressOf(group, column.name)} size={17} />}
                <T variant="label" style={{ flexShrink: 1 }} numberOfLines={1}>{column.name || `No ${group.name}`}</T><T variant="label" tone="soft" style={styles.count}>{column.count ?? column.rows.length}</T>
              </View>
              <RowOrder databaseId={databaseId} revision={revision} rows={column.rows} view={view}>
              <FlashList onEndReached={more} data={column.rows} keyExtractor={row => row.id} extraData={lifted} contentContainerStyle={{ paddingBottom: space, paddingHorizontal: 6 }} showsVerticalScrollIndicator={false}
                ListEmptyComponent={<T variant="small" tone="soft" style={{ padding: 10 }}>Empty</T>}
                renderItem={({ item }) => (
                  <Movable row={item} label={titleOf(item, properties)} databaseId={databaseId} revision={revision} rows={column.rows}>
                  <Lift drag={drag} board={board} target={target} onLift={() => { feel(); setLifted(item); }} onDrop={(to, moved) => drop(item, to, moved)}>
                    <Press onPress={() => open(item)} style={lifted?.id === item.id && { opacity: .3 }} accessibilityActions={columns.map(({ name }) => ({ name, label: `Move to ${name || 'none'}` }))} onAccessibilityAction={event => put(item, event.nativeEvent.actionName)}>
                      <Card row={item} properties={properties} told={told} />
                    </Press>
                  </Lift>
                  </Movable>
                )} />
              </RowOrder>
            </Pile>
          ))}
        </Animated.ScrollView>
        {lifted && <Animated.View exiting={FadeOut.duration(110)} style={[styles.ghost, { width: wide - 12 }, ghost]}><Card row={lifted} properties={properties} told={told} raised={colors.raised} /></Animated.View>}
      </Animated.View>
    </View>
  );
}

function Pile({ at, target, width, children }: { at: number; target: SharedValue<number>; width: number; children: React.ReactNode }) {
  const colors = useColors(), over = useAnimatedStyle(() => ({ borderColor: target.get() === at ? colors.soft : 'transparent' }));
  return <Animated.View style={[styles.pile, { width }, over]}>{children}</Animated.View>;
}

function Lift({ drag, board, target, onLift, onDrop, children }: { drag: Drag; board: ReturnType<typeof useAnimatedRef<Animated.View>>; target: SharedValue<number>; onLift(): void; onDrop(to: number, moved: boolean): void; children: React.ReactNode }) {
  const far = useSharedValue(0);
  const pan = usePanGesture({
    activateAfterLongPress: 260, maxPointers: 1,
    onActivate: event => {
      'worklet';
      const box = measure(board); if (!box) return;
      drag.dx.set(event.x + box.pageX); drag.dy.set(event.y + box.pageY); drag.x.set(event.absoluteX); drag.y.set(event.absoluteY); drag.on.set(true); far.set(0);
      scheduleOnRN(onLift);
    },
    onUpdate: event => { 'worklet'; drag.x.set(event.absoluteX); drag.y.set(event.absoluteY); far.set(Math.max(far.get(), Math.hypot(event.translationX, event.translationY))); },
    onFinalize: () => { 'worklet'; if (!drag.on.get()) return; const to = target.get(); target.set(-1); drag.on.set(false); scheduleOnRN(onDrop, to, far.get() > 12); },
  });
  return <GestureDetector gesture={pan}><View>{children}</View></GestureDetector>;
}

function Card({ row, properties, told, raised }: { row: DatabaseRow; properties: DatabaseProperty[]; told: DatabaseProperty[]; raised?: string }) {
  const colors = useColors(), values = told.filter(property => propertyText(property, row.values[property.id])).slice(0, 3);
  return (
    <View style={[styles.card, { backgroundColor: raised ?? colors.stone, borderColor: colors.hairline }]}>
      <T variant="label" style={{ fontSize: 16, lineHeight: 21.5 }} numberOfLines={4}>{titleOf(row, properties)}</T>
      {values.length > 0 && <View style={styles.values}>{values.map(property => <PropertyValue key={property.id} property={property} value={row.values[property.id]} named />)}</View>}
    </View>
  );
}
const styles = StyleSheet.create({
  pile: { borderWidth: 1.5, borderRadius: 20, borderCurve: 'continuous', flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, height: 46 },
  count: { fontVariant: ['tabular-nums'] },
  card: { borderRadius: 16, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10, marginBottom: 8 },
  values: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 11, rowGap: 7 },
  ghost: { position: 'absolute', left: 0, top: 0, pointerEvents: 'none', boxShadow: '0 14px 34px rgba(0,0,0,.32)', borderRadius: 16 },
});
