import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { Press } from '@/ui/Press';
import { useColors } from '@/ui/theme';
import { Glyph, type GlyphName } from './glyphs';

/** One 44 point button in the tray. */
export function Tool({ glyph, label, on, disabled, onPress, children }: { glyph?: GlyphName; label: string; on?: boolean; disabled?: boolean; onPress(): void; children?: ReactNode }) {
  const colors = useColors();
  return (
    <Press to={.9} style={[styles.tool, on && { backgroundColor: colors.raised }]} disabled={disabled} onPress={onPress} accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled: !!disabled }}>
      {glyph ? <Glyph name={glyph} color={on ? colors.ink : colors.soft} /> : children}
    </Press>
  );
}
const styles = StyleSheet.create({ tool: { minWidth: 44, height: 44, borderRadius: 13, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' } });
