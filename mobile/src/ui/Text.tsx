import { forwardRef } from 'react';
import { StyleSheet, Text, TextInput, type TextInputInstance, type TextInputProps, type TextProps, type TextStyle } from 'react-native';
import { type Colors, useColors } from './theme';

/** Letters may grow with the system setting this far before layouts stop holding. */
export const MAX_SCALE = 1.4;
export const type = StyleSheet.create({
  display: { fontFamily: 'Manrope', fontWeight: '600', fontSize: 24, lineHeight: 31, letterSpacing: -.5 },
  title: { fontFamily: 'Manrope', fontWeight: '600', fontSize: 20, lineHeight: 27, letterSpacing: -.4 },
  heading: { fontFamily: 'Manrope', fontWeight: '600', fontSize: 16.5, lineHeight: 23, letterSpacing: -.2 },
  body: { fontFamily: 'Manrope', fontWeight: '400', fontSize: 15.5, lineHeight: 23, letterSpacing: -.05 },
  label: { fontFamily: 'Manrope', fontWeight: '400', fontSize: 15, lineHeight: 20, letterSpacing: 0 },
  small: { fontFamily: 'Manrope', fontWeight: '400', fontSize: 13, lineHeight: 18, letterSpacing: 0 },
});
export type Variant = keyof typeof type;
export type Tone = 'ink' | 'soft' | 'faint' | 'moss' | 'kaki' | 'ground';

const direction = { writingDirection: 'auto' } as const, webDirection = { dir: 'auto' } as object;   // the second is the browser's name for the first
export type TProps = TextProps & { variant?: Variant; tone?: Tone };
/** Text whose direction follows its own first letter. */
export function T({ variant = 'body', tone = 'ink', style, ...props }: TProps) {
  const colors: Colors = useColors();
  return <Text {...webDirection} maxFontSizeMultiplier={MAX_SCALE} {...props} style={[type[variant], { color: colors[tone] }, direction, style]} />;
}

export const Input = forwardRef<TextInputInstance, TextInputProps & { variant?: Variant }>(function Input({ variant = 'body', style, ...props }, ref) {
  const colors = useColors(), { lineHeight, ...face } = type[variant] as TextStyle;
  return <TextInput ref={ref} maxFontSizeMultiplier={MAX_SCALE} placeholderTextColor={colors.faint} selectionColor={colors.soft} cursorColor={colors.ink} {...props}
    style={[face, props.multiline && { lineHeight }, { color: colors.ink, padding: 0, outlineWidth: 0 }, direction, style]} />;
});
