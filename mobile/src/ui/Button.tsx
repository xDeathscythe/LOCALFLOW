import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './Icon';
import { Press, type PressProps } from './Press';
import { T, type Tone } from './Text';
import { useColors } from './theme';

/** Filled with ink when it is the main step, quiet otherwise. */
export function Button({ label, icon, quiet, danger, style, ...props }: PressProps & { label: string; icon?: IconName; quiet?: boolean; danger?: boolean; style?: StyleProp<ViewStyle> }) {
  const colors = useColors(), tone: Tone = danger ? 'kaki' : quiet ? 'ink' : 'ground';
  return (
    <Press {...props} style={[styles.button, { backgroundColor: quiet || danger ? colors.raised : colors.ink }, style]}>
      {icon && <Icon name={icon} size={17} tone={tone} />}
      <T variant="label" tone={tone} numberOfLines={1}>{label}</T>
    </Press>
  );
}
export function IconButton({ icon, label, tone = 'ink', filled, size = 20, ...props }: PressProps & { icon: IconName; label: string; tone?: Tone; filled?: boolean; size?: number }) {
  return <Press accessibilityLabel={label} hitSlop={2} {...props} style={[styles.icon, props.style]}><Icon name={icon} size={size} tone={tone} filled={filled} /></Press>;
}
const styles = StyleSheet.create({
  button: { minHeight: 46, paddingHorizontal: 18, borderRadius: 12, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
