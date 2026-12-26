import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { type NoteNode, useRecent, useTree } from '@/core';
import { Icon } from '@/ui/Icon';
import { matches } from '@/ui/marks';
import { Press } from '@/ui/Press';
import { SearchField } from '@/ui/SearchField';
import { useCloseSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { KindIcon } from './PageIcon';
import { flatPages } from './tree-rows';

type Choice = { node: NoteNode; path: string };
/** Finds one page. `first` puts a page on top; `without` leaves out a branch; `top` offers the first level itself. */
export function PagePicker({ title, first, without, top, notesOnly, databasesOnly, onPick }: { title: string; first?: string; without?: string; top?: string; notesOnly?: boolean; databasesOnly?: boolean; onPick(node?: NoteNode): void }) {
  const { items } = useTree(), recent = useRecent(8), [query, setQuery] = useState(''), close = useCloseSheet();
  const all = useMemo(() => flatPages(items, without).filter(({ node }) => databasesOnly ? node.kind === 'database' : !notesOnly || node.kind === 'note'), [items, without, notesOnly, databasesOnly]);
  const choices = useMemo<Choice[]>(() => {
    if (query.trim()) return all.filter(({ node }) => matches(node.label, query)).slice(0, 80);
    const ids = [first, ...recent.map(node => node.id)].filter(id => id !== undefined), known = new Map(all.map(choice => [choice.node.id, choice]));
    const near = [...new Set(ids)].flatMap(id => known.get(id) ?? []), used = new Set(near.map(choice => choice.node.id));
    return [...near, ...all.filter(choice => !used.has(choice.node.id))];
  }, [all, first, query, recent]);
  const pick = (node?: NoteNode) => { close(); onPick(node); };
  return (
    <View style={{ flex: 1 }}>
      <T variant="heading" accessibilityRole="header" style={{ paddingHorizontal: 20, paddingBottom: 12 }}>{title}</T>
      <SearchField value={query} onChangeText={setQuery} placeholder="Find a page" style={{ marginHorizontal: 16 }} />
      <FlashList data={choices} keyExtractor={choice => choice.node.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: 8 }}
        ListHeaderComponent={top && !query ? <Press style={styles.row} onPress={() => pick()}><Icon name="list" tone="soft" /><T variant="label">{top}</T></Press> : null}
        ListEmptyComponent={<T tone="soft" style={{ padding: 20 }}>No page has these words in its name.</T>}
        renderItem={({ item: { node, path } }) => (
          <Press style={styles.row} onPress={() => pick(node)}>
            <KindIcon kind={node.kind} />
            <View style={{ flex: 1 }}><T variant="label" numberOfLines={1}>{node.label || 'Untitled'}</T>{path !== '' && <T variant="small" tone="soft" numberOfLines={1}>{path}</T>}</View>
          </Press>
        )} />
    </View>
  );
}
const styles = StyleSheet.create({ row: { minHeight: 46, paddingHorizontal: 20, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 14 } });
