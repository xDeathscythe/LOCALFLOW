import { FlashList } from '@shopify/flash-list';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { restoreNode, useTrash } from '@/core';
import { openPage } from '@/pages/actions';
import { KindIcon } from '@/pages/PageIcon';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { T } from '@/ui/Text';
import { EDGE } from '@/ui/theme';
import { ago } from '@/ui/time';
import { showError, showToast } from '@/ui/toast';
import { TopBar } from '@/ui/TopBar';

export default function Trash() {
  const items = useTrash(), insets = useSafeAreaInsets();
  const restore = async (id: string, label: string) => { try { await restoreNode(id); showToast(`${label || 'Untitled'} is back`, { label: 'Open', run: () => openPage(id) }); } catch (error) { showError(error); } };
  return (
    <Glass>
      <TopBar title="Recently deleted" quietTitle />
      <FlashList data={items} keyExtractor={item => item.id} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={<T variant="display" accessibilityRole="header" style={styles.title}>Recently deleted</T>} ListEmptyComponent={<T tone="soft" style={{ paddingHorizontal: EDGE }}>Nothing here. Pages you delete can be brought back from this list.</T>}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <KindIcon kind={item.kind} /><View style={{ flex: 1 }}><T variant="label" numberOfLines={1}>{item.label || 'Untitled'}</T><T variant="small" tone="soft">{`Deleted ${ago(item.deletedAt)}`}</T></View>
            <Button quiet label="Restore" onPress={() => void restore(item.id, item.label)} />
          </View>
        )} />
    </Glass>
  );
}
const styles = StyleSheet.create({ title: { paddingHorizontal: EDGE, paddingTop: 4, paddingBottom: 14 }, row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: EDGE, minHeight: 66 } });
