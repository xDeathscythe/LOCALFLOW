import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { moveNode, useNode, useTree } from '@/core';
import { DatabaseScreen } from '@/database/DatabaseScreen';
import { newPage, openPage, openPageActions } from '@/pages/actions';
import { FolderScreen } from '@/pages/FolderScreen';
import { NoteScreen } from '@/pages/NoteScreen';
import { treeRows } from '@/pages/tree-rows';
import { IconButton } from '@/ui/Button';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { showError } from '@/ui/toast';
import { DragArea, Draggable, type Position } from './Drag';
import { ClosePane } from './pane';

function Page({ id, fresh }: { id: string; fresh?: boolean }) {
  const node = useNode(id);
  if (node?.kind === 'database') return <DatabaseScreen id={id} />;
  if (node?.kind === 'folder') return <FolderScreen node={node} />;
  return <NoteScreen key={id} id={id} fresh={fresh} />;
}

export function Workspace({ id, fresh }: { id: string; fresh?: boolean }) {
  const { width } = useWindowDimensions(), insets = useSafeAreaInsets(), colors = useColors();
  const [other, set] = useState<string>(), room = width - insets.left - insets.right;
  const second = useNode(other ?? ''), split = second && second.id !== id && room >= 660;
  const sidebar = room >= (split ? 960 : 620);
  return <View style={{ flex: 1, flexDirection: 'row', paddingLeft: insets.left, paddingRight: insets.right }}>
    {sidebar && <Sidebar current={id} beside={room >= 660 ? set : undefined} />}
    <View key="primary" style={styles.pane}><Page id={id} fresh={fresh} /></View>
    {split && <View key={second.id} style={[styles.pane, { borderLeftWidth: 1, borderColor: colors.hairline }]}>
      <ClosePane.Provider value={() => set(undefined)}><Page id={second.id} /></ClosePane.Provider>
    </View>}
  </View>;
}

function Sidebar({ current, beside }: { current: string; beside?: (id: string) => void }) {
  const { items } = useTree(), insets = useSafeAreaInsets(), colors = useColors();
  const [folded, set] = useState(new Set<string>());
  const rows = useMemo(() => {
    const expanded = new Set(items.filter(n => n.kind !== 'database' && !folded.has(n.id)).map(n => n.id));
    for (const key of folded) if (key.startsWith('+')) expanded.add(key.slice(1));
    return treeRows(items, expanded);
  }, [items, folded]);
  const toggle = (key: string) => { const next = new Set(folded); if (!next.delete(key)) next.add(key); set(next); };
  const move = (id: string, target: { id: string; position: Position }) => {
    const node = rows.find(r => r.node.id === target.id)?.node;
    if (!node) return;
    const siblings = node.parentId ? rows.find(r => r.node.id === node.parentId)?.node.children : items;
    const after = siblings?.[siblings.indexOf(node) + 1]?.id;
    if (target.position === 'inside') {
      if (node.kind === 'database') return showError(new Error('Move database rows in the table.'));
      void moveNode(id, node.id).catch(showError);
    } else if (!(target.position === 'after' && after === id)) void moveNode(id, node.parentId, target.position === 'after' ? after : node.id).catch(showError);
  };
  return <View style={{ width: 248, backgroundColor: colors.stone, paddingTop: insets.top, borderRightWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline }}>
    <View style={[styles.row, { paddingLeft: 16 }]}>
      <T variant="title" accessibilityRole="header" style={{ flex: 1 }}>Pages</T>
      <IconButton label="Search pages" icon="search" onPress={() => router.push('/search')} />
      <IconButton label="New page" icon="plus" onPress={() => void newPage()} />
    </View>
    <DragArea move={move} nesting>
      <FlashList data={rows} keyExtractor={r => r.node.id} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
        renderItem={({ item: { node, depth, open } }) => <Draggable id={node.id} label={node.label} disabled={node.presentation?.locked} menu={() => openPageActions(node)}>
          <View style={[styles.row, { marginLeft: Math.min(depth, 3) * 9, backgroundColor: current === node.id ? colors.raised : undefined, borderRadius: 10 }]}>
            {node.children.length > 0 && node.kind !== 'database' && <Press accessibilityLabel={(open ? 'Collapse ' : 'Expand ') + node.label}
              style={styles.toggle} onPress={() => toggle((depth ? '+' : '') + node.id)}><T tone="soft">{open ? '⌄' : '›'}</T></Press>}
            <Press style={{ flex: 1, paddingVertical: 12, paddingLeft: 5 }} accessibilityState={{ selected: current === node.id }}
              onPress={() => { if (current !== node.id) openPage(node.id); }} onLongPress={() => openPageActions(node)}>
              <T variant="label" numberOfLines={2}>{node.label || 'Untitled'}</T>
            </Press>
            {beside && node.id !== current && <IconButton icon="board" tone="soft" size={17} label={'Open beside · ' + node.label} onPress={() => beside(node.id)} />}
          </View>
        </Draggable>} />
    </DragArea>
  </View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  pane: { flex: 1, minWidth: 0, overflow: 'hidden' },
  toggle: { width: 32, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
