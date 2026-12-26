import type { ErrorBoundaryProps } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { T } from './Text';
import { useColors } from './theme';

/** Shown when a screen fails while drawing. The pages themselves are safe in storage. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const colors = useColors();
  return (
    <View style={[styles.box, { backgroundColor: colors.ground }]}>
      <T variant="title">This screen could not be opened</T>
      <T tone="soft">Your pages are safe. Try once more; if it happens again, close LocalFlow and open it.</T>
      <T variant="small" tone="soft" selectable>{error.message}</T>
      <Button label="Try again" onPress={() => void retry()} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
    </View>
  );
}
const styles = StyleSheet.create({ box: { flex: 1, justifyContent: 'center', padding: 28, gap: 12 } });
