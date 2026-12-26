import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useLink, useSync } from '@/core';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { linkWords } from './link-words';

/** The computer's state in words. Opens the settings. */
export function LinkLine() {
  const link = useLink(), sync = useSync(), colors = useColors(), online = link.phase === 'online';
  return (
    <Press style={styles.line} onPress={() => router.push('/computer')} accessibilityHint="Opens the settings">
      <View style={[styles.dot, online ? { backgroundColor: colors.moss } : { borderColor: colors.faint, borderWidth: 1 }]} />
      <T variant="small" tone="soft" numberOfLines={1} style={{ flexShrink: 1 }}>{linkWords(link, sync)}</T>
    </Press>
  );
}
const styles = StyleSheet.create({ line: { flexShrink: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9 }, dot: { width: 6, height: 6, borderRadius: 3 } });
