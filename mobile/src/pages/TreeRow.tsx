import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { NoteNode } from '@/core';
import { Icon } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { toggleExpanded } from '@/ui/prefs';
import { SwipeRow } from '@/ui/SwipeRow';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { openPage, openPageActions, removePage, toggleFavorite } from './actions';
import { KindIcon } from './PageIcon';

/** The sidebar's measures on the computer, a quarter larger for a finger: arrow, sign, name, and a step for every level. */
export const ROW = 42, SIDE = 8;
const STEP = 18, DEEPEST = 7;
type Props = { node: NoteNode; depth: number; open: boolean; favorites: string[] };

export const TreeRow = memo(function TreeRow({ node, depth, open, favorites }: Props) {
  const inside = node.children.length, start = Math.min(depth, DEEPEST) * STEP, folder = node.kind === 'folder', colors = useColors();
  return (
    <SwipeRow left={{ icon: 'star', label: favorites.includes(node.id) ? 'Remove' : 'Favourite', run: () => toggleFavorite(node.id, favorites) }} right={{ icon: 'trash', label: 'Delete', danger: true, run: () => void removePage(node) }}>
      <View style={styles.row}>
        {inside > 0
          ? <Press style={[styles.arrow, { width: ARROW + start, paddingLeft: start }]} onPress={() => toggleExpanded(node.id)} accessibilityLabel={`${open ? 'Hide' : 'Show'} ${inside} inside ${node.label}`} accessibilityState={{ expanded: open }}><Turn id={node.id} open={open} /></Press>
          : <View style={{ width: ARROW + start }} />}
        <Press to={.985} wash={colors.raised} style={styles.page} delayLongPress={320} onLongPress={() => openPageActions(node)} onPress={() => folder ? toggleExpanded(node.id) : openPage(node.id)}
          accessibilityActions={[{ name: 'longpress', label: 'More actions' }]} onAccessibilityAction={() => openPageActions(node)}>
          <KindIcon kind={node.kind} />
          <T variant="label" numberOfLines={1} style={styles.name}>{node.label || 'Untitled'}</T>
        </Press>
      </View>
    </SwipeRow>
  );
});

/** Turns when you tap it, never because the row was reused for another page. */
function Turn({ id, open }: { id: string; open: boolean }) {
  const angle = useSharedValue(open ? 90 : 0), shown = useSharedValue(id);
  useEffect(() => { const to = open ? 90 : 0; angle.set(shown.get() === id ? withTiming(to, { duration: 160 }) : to); shown.set(id); }, [angle, id, open, shown]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.get()}deg` }] }));
  return <Animated.View style={style}><Icon name="forward" size={14} tone="soft" width={2} /></Animated.View>;
}

const ARROW = 32;
const styles = StyleSheet.create({
  row: { height: ROW, marginHorizontal: SIDE, flexDirection: 'row', alignItems: 'center' },
  arrow: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  page: { flex: 1, height: ROW - 2, paddingHorizontal: 8, borderRadius: 9, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 10 },
  // The whole width: Android measures Arabic narrower than it draws it, and would cut the last word.
  name: { flex: 1 },
});
