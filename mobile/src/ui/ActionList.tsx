import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from './Icon';
import { Press } from './Press';
import { useCloseSheet } from './sheets';
import { T } from './Text';

export type Action = { icon?: IconName; label: string; note?: string; danger?: boolean; checked?: boolean; keepOpen?: boolean; run(): void };
/** A sheet of things to do. Leave out what does not apply instead of greying it. */
export function ActionList({ title, head, actions }: { title?: string; head?: ReactNode; actions: (Action | false | undefined)[] }) {
  const close = useCloseSheet();
  return (
    <ScrollView style={{ flexGrow: 0 }} bounces={false} contentContainerStyle={{ paddingBottom: 6 }} keyboardShouldPersistTaps="handled">
      {title && <T variant="heading" accessibilityRole="header" numberOfLines={2} style={styles.title}>{title}</T>}
      {head}
      {actions.map(action => action && (
        <Press key={action.label} style={styles.row} accessibilityState={action.checked === undefined ? undefined : { selected: action.checked }} onPress={() => { if (!action.keepOpen) close(); action.run(); }}>
          {action.icon && <Icon name={action.icon} size={18} tone={action.danger ? 'kaki' : 'soft'} />}
          <T variant="label" tone={action.danger ? 'kaki' : 'ink'} style={{ flexShrink: 1 }}>{action.label}</T>
          {action.note && <T variant="small" tone="soft" numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>{action.note}</T>}
          {action.checked && <View style={styles.check}><Icon name="check" size={18} tone="ink" /></View>}
        </Press>
      ))}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  title: { paddingHorizontal: 24, paddingTop: 4, paddingBottom: 10 },
  row: { minHeight: 48, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', gap: 14 },
  check: { marginLeft: 'auto' },
});
