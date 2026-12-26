import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type SearchHit, useNode, useSearch } from '@/core';
import { openPage } from '@/pages/actions';
import { KindIcon } from '@/pages/PageIcon';
import { Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { marks } from '@/ui/marks';
import { Press } from '@/ui/Press';
import { setPrefs, usePrefs } from '@/ui/prefs';
import { SearchField } from '@/ui/SearchField';
import { T } from '@/ui/Text';
import { EDGE } from '@/ui/theme';

export default function Search() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(typeof q === 'string' ? q : ''), { hits, searching } = useSearch(query), { searches } = usePrefs(), insets = useSafeAreaInsets(), words = query.trim();
  const keep = () => { if (words) setPrefs({ searches: [words, ...searches.filter(value => value !== words)].slice(0, 8) }); };
  const open = (hit: SearchHit) => { keep(); openPage(hit.id); };
  return (
    <Glass>
      <View style={styles.top}>
        <SearchField autoFocus value={query} onChangeText={setQuery} onSubmitEditing={keep} placeholder="Search pages" style={{ flex: 1 }} />
        <Press style={styles.cancel} onPress={() => router.back()}><T variant="label" tone="soft">Cancel</T></Press>
      </View>
      <FlashList data={hits} keyExtractor={hit => hit.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 8 }}
        ListEmptyComponent={words
          ? <T tone="soft" style={styles.none}>{searching ? 'Asking your computer' : `No page contains “${words}”. Try fewer or shorter words.`}</T>
          : searches.length ? <View>
              <View style={styles.head}><T variant="small" tone="soft">Recent searches</T><Press onPress={() => setPrefs({ searches: [] })} hitSlop={14}><T variant="small" tone="soft" style={{ textDecorationLine: 'underline' }}>Clear</T></Press></View>
              {searches.map(value => <Press key={value} style={styles.past} onPress={() => setQuery(value)}><Icon name="clock" size={17} tone="soft" /><T variant="label" numberOfLines={1} style={{ flex: 1 }}>{value}</T></Press>)}
            </View>
          : <T tone="soft" style={styles.none}>Searches names and text, also when your computer is off.</T>}
        renderItem={({ item }) => <Hit hit={item} query={query} onPress={() => open(item)} />} />
    </Glass>
  );
}

function Hit({ hit, query, onPress }: { hit: SearchHit; query: string; onPress(): void }) {
  const node = useNode(hit.id) ?? hit;
  return (
    <Press to={.985} style={styles.hit} onPress={onPress}>
      <KindIcon kind={node.kind} />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="label" numberOfLines={1}>{hit.label || 'Untitled'}</T>
        {hit.quote !== '' && <T variant="small" tone="soft" numberOfLines={2} style={{ lineHeight: 19 }}>{marks(hit.quote, query).map((part, i) => part.hit ? <T key={i} variant="small" style={styles.found}>{part.text}</T> : part.text)}</T>}
        {hit.path !== '' && <T variant="small" tone="soft" numberOfLines={1} style={{ opacity: .85 }}>{hit.path}</T>}
      </View>
    </Press>
  );
}
const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingTop: 6 },
  cancel: { height: 42, paddingHorizontal: 16, justifyContent: 'center' },
  none: { padding: EDGE, paddingTop: 22 },
  head: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: EDGE, paddingTop: 14, paddingBottom: 6 },
  past: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: EDGE },
  hit: { flexDirection: 'row', gap: 14, paddingHorizontal: EDGE, paddingVertical: 12 },
  found: { lineHeight: 19, fontWeight: '600' },
});
