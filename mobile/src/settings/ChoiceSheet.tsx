import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Icon } from '@/ui/Icon';
import { matches } from '@/ui/marks';
import { Press } from '@/ui/Press';
import { SearchField } from '@/ui/SearchField';
import { useCloseSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';

/** Picks one of many. */
export function ChoiceSheet({ title, choices, value, name, onPick }: { title: string; choices: string[]; value: string; name(id: string): string; onPick(id: string): void }) {
  const [query, setQuery] = useState(''), close = useCloseSheet();
  return (
    <View style={{ flex: 1 }}>
      <T variant="heading" accessibilityRole="header" style={{ paddingHorizontal: 20, paddingBottom: 12 }}>{title}</T>
      <SearchField value={query} onChangeText={setQuery} placeholder="Find" style={{ marginHorizontal: 16 }} />
      <FlatList data={choices.filter(id => matches(`${name(id)} ${id}`, query))} keyExtractor={id => id || 'default'} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: 8 }}
        renderItem={({ item }) => <Press style={styles.row} accessibilityState={{ selected: item === value }} onPress={() => { close(); onPick(item); }}><T variant="label" style={{ flex: 1 }}>{name(item)}</T>{item === value && <Icon name="check" tone="moss" width={2.4} />}</Press>} />
    </View>
  );
}
const styles = StyleSheet.create({ row: { minHeight: 50, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center' } });
