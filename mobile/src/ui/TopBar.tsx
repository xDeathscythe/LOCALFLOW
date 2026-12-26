import { ClosePane } from '@/tablet/pane';
import { router } from 'expo-router';
import { useContext, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton } from './Button';
import { T } from './Text';
import { useColors } from './theme';

export const TOP_BAR = 52;
/** Back, a small title, and what can be done here. */
export function TopBar({ title, quietTitle, note, line, children }: { title?: string; /** Keep the title for screen readers only; a large one is on the page. */ quietTitle?: boolean; note?: string; line?: boolean; children?: ReactNode }) {
  const colors = useColors(), close = useContext(ClosePane);
  return (
    <View style={[styles.bar, line && { borderBottomColor: colors.hairline }]}>
      <IconButton icon={close ? "close" : "back"} label={close ? "Close second page" : "Back"} tone="soft" size={22} onPress={close ?? (() => router.canGoBack() ? router.back() : router.replace('/'))} />
      <View style={{ flex: 1 }}>
        {!quietTitle && title ? <T variant="label" numberOfLines={1}>{title}</T> : null}
        {note ? <T variant="small" tone="soft" numberOfLines={1}>{note}</T> : null}
      </View>
      {children}
    </View>
  );
}
const styles = StyleSheet.create({ bar: { height: TOP_BAR, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'transparent' } });
