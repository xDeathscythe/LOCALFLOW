import { FlashList } from '@shopify/flash-list';
import { useMemo } from 'react';
import { type NoteNode, useSettings } from '@/core';
import { IconButton } from '@/ui/Button';
import { useEndSpace } from '@/ui/dock-space';
import { Glass } from '@/ui/Glass';
import { Notice } from '@/ui/Notice';
import { usePrefs } from '@/ui/prefs';
import { T } from '@/ui/Text';
import { EDGE } from '@/ui/theme';
import { TopBar } from '@/ui/TopBar';
import { newPage, openPageActions } from './actions';
import { TreeRow } from './TreeRow';
import { treeRows } from './tree-rows';

export function FolderScreen({ node }: { node: NoteNode }) {
  const space = useEndSpace(), { favorites } = useSettings(), { expanded } = usePrefs(), rows = useMemo(() => treeRows(node.children, new Set(expanded)), [expanded, node.children]);
  return (
    <Glass>
      <TopBar title={node.label} quietTitle><IconButton icon="plus" tone="soft" label="New page here" onPress={() => void newPage(node.id)} /><IconButton icon="more" tone="soft" label="More actions" onPress={() => openPageActions(node, true)} /></TopBar>
      <FlashList data={rows} keyExtractor={row => row.node.id} extraData={favorites} contentContainerStyle={{ paddingBottom: space }}
        ListHeaderComponent={<T variant="display" accessibilityRole="header" style={{ paddingHorizontal: EDGE, paddingBottom: 12 }}>{node.label || 'Untitled'}</T>}
        ListEmptyComponent={<Notice title="Nothing in this folder" text="Pages you add here are listed on this screen." action={{ label: 'New page', run: () => void newPage(node.id) }} />}
        renderItem={({ item }) => <TreeRow node={item.node} depth={item.depth} open={item.open} favorites={favorites} />} />
    </Glass>
  );
}
