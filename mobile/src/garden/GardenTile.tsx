import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Rect } from 'react-native-svg';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { themes, useTheme } from '@/ui/theme';
import { ago } from '@/ui/time';
import type { GardenSummary } from '~/src/garden/types';

const HEIGHT = 148, REACH = 72, ROUND = 30, GAP = 5;
/** The garden seen from above: its own stones and the rings around them, joined where they meet. */
export function GardenTile({ garden, onPress, onLongPress }: { garden: GardenSummary; onPress(): void; onLongPress(): void }) {
  const { name } = useTheme(), colors = themes[name], [width, setWidth] = useState(0), { shape } = garden;
  const left = Math.min(...shape.map(([x,, w]) => x - w / 2)), right = Math.max(...shape.map(([x,, w]) => x + w / 2)), top = Math.min(...shape.map(([, y,, h]) => y - h / 2)), bottom = Math.max(...shape.map(([, y,, h]) => y + h / 2));
  const scale = shape.length ? Math.min(.42, (width - 28) / (right - left + REACH), (HEIGHT - 28) / (bottom - top + REACH)) : .4, mid = [(left + right) / 2, (top + bottom) / 2], rings = Math.max(3, Math.round(REACH * scale / GAP));
  // Every stone grown by the same amount, filled at once: that is what joins the rings.
  const grown = (out: number, fill: string) => <G key={`${out}`} fill={fill}>{shape.map(([x, y, w, h], i) => (
    <Rect key={i} x={width / 2 + (x - mid[0] - w / 2) * scale - out} y={HEIGHT / 2 + (y - mid[1] - h / 2) * scale - out} width={w * scale + out * 2} height={h * scale + out * 2} rx={Math.min(ROUND, w / 2, h / 2) * scale + out} />))}</G>;
  return (
    <Press onPress={onPress} onLongPress={onLongPress} accessibilityLabel={`${garden.title || 'Untitled garden'}, ${garden.count} thoughts`}>
      <View style={[styles.sand, { backgroundColor: colors.ground, borderColor: colors.hairline }]} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 && <Svg width={width} height={HEIGHT}>
          {Array.from({ length: rings }, (_, i) => (rings - i) * GAP).flatMap(out => [grown(out, colors.raised), grown(out - 1, colors.ground)])}{grown(0, colors.faint)}
        </Svg>}
      </View>
      <View style={styles.words}><T variant="label" numberOfLines={1}>{garden.title || 'Untitled garden'}</T><T variant="small" tone="soft">{`${garden.count === 1 ? '1 thought' : `${garden.count} thoughts`}, changed ${ago(garden.updatedAt)}`}</T></View>
    </Press>
  );
}
const styles = StyleSheet.create({ sand: { height: HEIGHT, borderRadius: 14, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' }, words: { paddingTop: 9, paddingBottom: 24 } });
