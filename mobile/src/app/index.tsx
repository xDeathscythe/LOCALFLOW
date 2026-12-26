import { Bar } from '@/activity/Bar';
import { FlashList } from '@shopify/flash-list';
import { Redirect, router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLink, useSettings, useTree } from '@/core';
import { newPage } from '@/pages/actions';
import { HomeHead } from '@/pages/HomeHead';
import { TreeRow } from '@/pages/TreeRow';
import { treeRows } from '@/pages/tree-rows';
import { LinkLine } from '@/settings/LinkLine';
import { IconButton } from '@/ui/Button';
import { useEndSpace } from '@/ui/dock-space';
import { Glass } from '@/ui/Glass';
import { Notice } from '@/ui/Notice';
import { setPrefs, usePrefs } from '@/ui/prefs';
import { EDGE } from '@/ui/theme';

export default function Pages() {
  const { items, ready } = useTree(), link = useLink(), { favorites } = useSettings(), prefs = usePrefs();
  const space = useEndSpace();
  // The first level is open the first time, as on the computer.
  const expanded = useMemo(() => prefs.expanded ?? items.filter(item => item.children.length).map(item => item.id), [items, prefs.expanded]);
  useEffect(() => { if (!prefs.expanded && expanded.length) setPrefs({ expanded }); }, [expanded, prefs.expanded]);
  const rows = useMemo(() => treeRows(items, new Set(expanded)), [items, expanded]);
  if (!prefs.welcomed && link.phase === 'unpaired') return <Redirect href="/welcome" />;
  return (
    <Glass>
      <View style={styles.bar}>
        <LinkLine />
        <IconButton icon="plus" tone="soft" label="New page" onPress={() => void newPage()} />
      </View>
      <FlashList data={rows} keyExtractor={row => row.node.id} extraData={favorites} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: space }} ListHeaderComponent={<HomeHead />}
        ListEmptyComponent={ready ? <Notice title="No pages yet" text={link.phase === 'unpaired' ? 'Write one here, or connect your computer to bring over the pages you already have.' : 'Pages you write here or on your computer appear in this list.'} action={{ label: 'New page', run: () => void newPage() }} second={link.phase === 'unpaired' ? { label: 'Connect computer', run: () => router.push('/pair') } : undefined} /> : null}
        renderItem={({ item }) => <TreeRow node={item.node} depth={item.depth} open={item.open} favorites={favorites} />} />
      <Bar />
    </Glass>
  );
}
const styles = StyleSheet.create({
  bar: { minHeight: 50, paddingLeft: EDGE, paddingRight: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
