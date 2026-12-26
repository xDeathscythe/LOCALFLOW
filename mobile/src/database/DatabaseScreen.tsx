import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addRow, type DatabaseProperty, type DatabaseRow, type DatabaseView, useDatabase, useNode } from '@/core';
import { openPage, openPageActions } from '@/pages/actions';
import { PageIcon } from '@/pages/PageIcon';
import { IconButton } from '@/ui/Button';
import { useEndSpace } from '@/ui/dock-space';
import { Notice } from '@/ui/Notice';
import { Press } from '@/ui/Press';
import { setPrefs, usePrefs } from '@/ui/prefs';
import { SearchField } from '@/ui/SearchField';
import { openSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import { showError } from '@/ui/toast';
import { TopBar } from '@/ui/TopBar';
import { ago } from '@/ui/time';
import { WordShapes } from '@/voice/WordShapes';
import { BoardView } from './BoardView';
import { CalendarView } from './CalendarView';
import { GalleryView } from './GalleryView';
import { EmptyRows, ListView } from './ListView';
import { PropertyRows, UnfinishedCells } from './PropertySheet';
import { TableView } from './TableView';
import { titleOf } from './values';

export type ViewProps = { databaseId: string; properties: DatabaseProperty[]; view?: DatabaseView; rows: DatabaseRow[]; open(row: DatabaseRow): void; more(): void; space: number; head: React.ReactElement; empty: React.ReactElement };
const VIEWS = { board: BoardView, gallery: GalleryView, calendar: CalendarView, table: TableView } as Record<string, typeof ListView | undefined>;

export function DatabaseScreen({ id }: { id: string }) {
  const { views } = usePrefs(), [search, setSearch] = useState<string>(), node = useNode(id), insets = useSafeAreaInsets(), space = useEndSpace();
  const data = useDatabase(id, { viewId: views[id], search: search?.trim() || undefined }), { database, rows } = data, view = database.views.find(item => item.id === (data.viewId ?? views[id])) ?? database.views[0];
  const View_ = VIEWS[view?.type ?? ''] ?? ListView;
  const open = (row: DatabaseRow) => row.pageId ? openPage(row.pageId)
    : openSheet(<><T variant="heading" style={{ paddingHorizontal: 24, paddingBottom: 8 }}>{titleOf(row, database.properties)}</T><PropertyRows databaseId={id} rowId={row.id} properties={database.properties} values={row.values} /></>);
  const add = async () => { try { const pageId = await addRow(id); openPage(pageId, { new: '1' }); } catch (error) { showError(error); } };

  const head = (
    <View>
      <View style={styles.title}>{node && <PageIcon node={node} size={29} />}<T variant="display" accessibilityRole="header" style={{ flex: 1 }}>{node?.label || 'Untitled'}</T></View>
      <UnfinishedCells id={id} />
      {data.cachedAt !== undefined && <T variant="small" tone="soft" style={{ paddingHorizontal: EDGE, paddingBottom: 6 }}>{`As it was ${ago(data.cachedAt)}. Your computer is not reachable.`}</T>}
      {search !== undefined && <SearchField autoFocus value={search} onChangeText={setSearch} placeholder={`Search in ${node?.label ?? 'this database'}`} style={{ marginHorizontal: 16, marginTop: 6 }} />}
      {database.views.length > 1 && <Tabs views={database.views} current={view?.id} onPick={viewId => setPrefs({ views: { ...views, [id]: viewId } })} />}
    </View>
  );
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <TopBar title={node?.label} quietTitle>
        <IconButton icon={search === undefined ? 'search' : 'close'} label={search === undefined ? 'Search rows' : 'Close search'} onPress={() => setSearch(search === undefined ? '' : undefined)} />
        <IconButton icon="plus" label="Add a row" size={25} onPress={() => void add()} />
        {node && <IconButton icon="more" label="More actions" onPress={() => openPageActions(node, true)} />}
      </TopBar>
      {data.error && !rows.length ? <View>{head}<Notice icon="computer" title="This database is not here yet" text={data.error} action={{ label: 'Try again', run: data.refresh }} /></View>
        : data.loading && !rows.length ? <View>{head}<View style={{ padding: EDGE, gap: 14 }}>{[1, 2, 3, 4].map(n => <WordShapes key={n} id={`${id}${n}`} height={16} />)}</View></View>
        : <View_ key={view?.id} databaseId={id} properties={database.properties} view={view} rows={rows} open={open} more={data.more} space={space} head={head} empty={<EmptyRows searching={Boolean(search)} />} {...{ search }} />}
    </View>
  );
}

function Tabs({ views, current, onPick }: { views: DatabaseView[]; current?: string; onPick(id: string): void }) {
  const colors = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.tabs, { borderBottomColor: colors.hairline }]} contentContainerStyle={{ paddingHorizontal: EDGE - 6, gap: 6 }} accessibilityRole="tablist">
      {views.map(view => {
        const on = view.id === current;
        return <Press key={view.id} style={styles.tab} onPress={() => onPick(view.id)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
          <T variant="label" tone={on ? 'ink' : 'soft'}>{view.name}</T><View style={[styles.under, { backgroundColor: on ? colors.ink : 'transparent' }]} />
        </Press>;
      })}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: EDGE, paddingTop: 4, paddingBottom: 8 },
  tabs: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth, marginTop: 2 },
  tab: { height: 46, paddingHorizontal: 8, justifyContent: 'center' },
  under: { position: 'absolute', left: 8, right: 8, bottom: 0, height: 1 },
});
