import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { useCloseSheet } from './sheets';
import { T } from './Text';

type Action = { label: string; run(): void };
/** Something the person needs to know, and the next step. Used in sheets and as a whole empty screen. */
export function Notice({ icon, title, text, action, second, children }: { icon?: IconName; title: string; text: string; action?: Action; second?: Action; children?: React.ReactNode }) {
  const close = useCloseSheet(), run = (value: Action) => () => { close(); value.run(); };
  return (
    <View style={styles.box}>
      {icon && <Icon name={icon} size={26} tone="soft" />}
      <T variant="heading" accessibilityRole="header" style={{ marginTop: icon ? 14 : 0 }}>{title}</T>
      <T tone="soft" style={{ marginTop: 6 }}>{text}</T>
      {children}
      {(action || second) && <View style={styles.actions}>{action && <Button label={action.label} onPress={run(action)} />}{second && <Button label={second.label} quiet onPress={run(second)} />}</View>}
    </View>
  );
}
const styles = StyleSheet.create({ box: { paddingHorizontal: 24, paddingTop: 14, paddingBottom: 16 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 } });
