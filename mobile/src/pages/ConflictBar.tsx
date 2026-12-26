import { ScrollView, StyleSheet, View } from 'react-native';
import { type Page, resolveConflict } from '@/core';
import { Button } from '@/ui/Button';
import { Press } from '@/ui/Press';
import { openSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { ago } from '@/ui/time';
import { showError } from '@/ui/toast';

/** The page changed here and on the computer. Nothing is lost until one of these is chosen. */
export function ConflictBar({ page, conflict }: { page: Page; conflict: NonNullable<Page['conflict']> }) {
  const colors = useColors(), keep = (which: 'mine' | 'theirs' | 'both') => () => void resolveConflict(page.id, which).catch(showError);
  const read = () => openSheet(<ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 24, paddingTop: 4, gap: 12 }}><T variant="title">{conflict.label}</T><T selectable>{conflict.content || 'This version is empty.'}</T></ScrollView>, { tall: true });
  return (
    <View style={[styles.bar, { backgroundColor: colors.stone, borderColor: colors.hairline }]} accessibilityRole="alert">
      <T variant="label">This page also changed on your computer{conflict.updatedAt ? `, ${ago(conflict.updatedAt)}` : ''}</T>
      <Press onPress={read} hitSlop={10} style={{ alignSelf: 'flex-start' }}><T variant="small" tone="soft" style={{ textDecorationLine: 'underline' }}>Read the computer’s version</T></Press>
      <View style={styles.choices}><Button label="Keep mine" onPress={keep('mine')} style={styles.choice} /><Button quiet label="Keep computer’s" onPress={keep('theirs')} style={styles.choice} /><Button quiet label="Keep both" onPress={keep('both')} style={styles.choice} /></View>
    </View>
  );
}
const styles = StyleSheet.create({
  bar: { marginHorizontal: 12, marginTop: 4, marginBottom: 8, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 7 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 6 },
  choice: { flexGrow: 1, paddingHorizontal: 12, minHeight: 44 },
});
