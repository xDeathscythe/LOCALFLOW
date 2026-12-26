import { StyleSheet, View } from 'react-native';
import { ActionList } from '@/ui/ActionList';
import { IconButton } from '@/ui/Button';
import { Press } from '@/ui/Press';
import { openSheet } from '@/ui/sheets';
import { Input, T } from '@/ui/Text';
import { useColors } from '@/ui/theme';

const labels: Record<string, string> = { gt: 'Greater than', lt: 'Less than', gte: 'At least', lte: 'At most', asc: 'Ascending', desc: 'Descending', url: 'URL', unique_id: 'ID' };
export const words = (name: string) => labels[name] ?? name.charAt(0).toUpperCase() + name.slice(1).replaceAll('_', ' ');
export const choose = <T extends string,>(title: string, items: readonly T[], change: (value: T) => void, current?: string, label: (id: T) => string = words) =>
  openSheet(<ActionList title={title} actions={items.map(value => ({ label: label(value), checked: value === current, run: () => change(value) }))} />);
export const confirm = (title: string, label: string, run: () => void) =>
  openSheet(<ActionList title={title} actions={[{ label, danger: true, run }, { label: 'Cancel', run() {} }]} />);

export function Field({ label, value, change, placeholder }: { label: string; value: string; change(value: string): void; placeholder?: string }) {
  const colors = useColors();
  return <Input accessibilityLabel={label} placeholder={placeholder || label} value={value} onChangeText={change}
    style={{ backgroundColor: colors.raised, minHeight: 46, borderRadius: 12, paddingHorizontal: 14 }} />;
}
export function Line({ label, value, run, danger }: { label: string; value?: string; run(): void; danger?: boolean }) {
  return <Press onPress={run} style={style.line}>
    <T variant="label" tone={danger ? 'kaki' : 'ink'} style={{ flexShrink: 1 }}>{label}</T>
    {value != null && <T tone="soft" variant="label" style={{ flexShrink: 1, textAlign: 'right' }}>{value}  ›</T>}
  </Press>;
}
export function Section({ title, children }: React.PropsWithChildren<{ title: string }>) {
  const colors = useColors();
  return <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, paddingTop: 16, gap: 4 }}>
    <T variant="heading" accessibilityRole="header">{title}</T>{children}
  </View>;
}
export function Order<T>({ list, at, label, change }: { list: T[]; at: number; label: string; change(list: T[]): void }) {
  const move = (by: number) => {
    const next = [...list]; next.splice(at, 1); next.splice(at + by, 0, list[at]); change(next);
  };
  return <View style={style.row}>{[-1, 1].map(by => <Press key={by} style={{ minWidth: 42, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    disabled={!list[at + by]} accessibilityLabel={`Move ${label} ${by < 0 ? 'up' : 'down'}`} onPress={() => move(by)}>
    <T variant="heading">{by < 0 ? '↑' : '↓'}</T>
  </Press>)}</View>;
}
export const Remove = ({ label, run }: { label: string; run(): void }) => <IconButton icon="close" tone="soft" label={label} onPress={run} />;
export const style = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  line: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 46, justifyContent: 'space-between', flexGrow: 1, flexShrink: 1 },
  content: { paddingHorizontal: 22, paddingVertical: 16, gap: 16 },
});
