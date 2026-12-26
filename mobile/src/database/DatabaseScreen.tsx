import type { ViewType } from '~/src/lib/database';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addRow, editLayout, patchRow, useLink, type DatabaseResult, type DatabaseProperty, type DatabaseRow, type DatabaseView, useDatabase, useNode } from '@/core';
import { openPage, openPageActions } from '@/pages/actions';
import { PageIcon } from '@/pages/PageIcon';
import { ActionList } from '@/ui/ActionList';
import { IconButton } from '@/ui/Button';
import { useEndSpace } from '@/ui/dock-space';
import { Notice } from '@/ui/Notice';
import { Press } from '@/ui/Press';
import { setPrefs, usePrefs } from '@/ui/prefs';
import { SearchField } from '@/ui/SearchField';
import { openSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import { showError, showToast } from '@/ui/toast';
import { TopBar } from '@/ui/TopBar';
import { ago } from '@/ui/time';
import { WordShapes } from '@/voice/WordShapes';
import { settings, reading, PendingEdits } from './ViewSettings';
import { BoardView } from './BoardView';
import { CalendarView } from './CalendarView';
import { GalleryView } from './GalleryView';
import { EmptyRows, ListView } from './ListView';
import { PropertyRows, UnfinishedCells } from './PropertySheet';
import { RangeView } from './RangeView';
import { TableView } from './TableView';
import { layoutOf, propertyText, textOf, titleOf } from './values';

export type ViewProps = { revision?: string; groups?: DatabaseResult['groups']; parentRow?: string; containerId?: string; databaseId: string; properties: DatabaseProperty[]; view?: DatabaseView; rows: DatabaseRow[]; open(row: DatabaseRow): void; more(): void; space: number; head: React.ReactElement; empty: React.ReactElement };
const VIEWS = { map: RangeView, timeline: RangeView, list: ListView, feed: ListView, board: BoardView, gallery: GalleryView, calendar: CalendarView, table: TableView };

export function DatabaseScreen({ id }: { id: string }) {
  const { views } = usePrefs(), [search, setSearch] = useState<string>(), node = useNode(id), insets = useSafeAreaInsets(), space = useEndSpace();
  const [archived, setArchived] = useState(false), [parents, setParents] = useState<DatabaseRow[]>([]);
  const data = useDatabase(id, { viewId: views[id], search: search?.trim() || undefined, archived, parentRow: parents.at(-1)?.id });
  const { database, rows, chart } = data, tabs = database.views.filter(item => !item.hidden);
  const view = database.views.find(item => item.id === data.viewId) ?? tabs[0];
  const { phase } = useLink(), source = database.id, owner = database.container ?? database;
  const readonly = archived || !!node?.presentation?.locked || !!reading[view?.type as ViewType];
  const properties = readonly ? database.properties.map(property => ({ ...property, readonly: true })) : database.properties;
  const View_ = archived ? TableView : VIEWS[layoutOf(view?.type)];
  const show = (row: DatabaseRow) => row.pageId && !readonly ? openPage(row.pageId)
    : openSheet(<><T variant="heading" style={{ paddingHorizontal: 24, paddingBottom: 8 }}>{titleOf(row, properties)}</T><PropertyRows databaseId={source} rowId={row.id} properties={properties} values={row.values} /></>);
  const open = (row: DatabaseRow) => row.children ? openSheet(<ActionList title={titleOf(row, properties)} actions={[
    { label: 'Open row', run: () => show(row) }, { label: `Sub-items (${row.children})`, run: () => setParents([...parents, row]) },
  ]} />) : show(row);
  const add = async (templateId?: string) => {
    try {
      if (phase !== 'online' || data.pending?.length) {
        await editLayout({ id: source, revision: database.revision, templateId: templateId ?? 'none' });
        showToast('Your computer will create the row when synced.'); return;
      }
      const pageId = await addRow(source, undefined, {}, templateId);
      openPage(pageId, { new: '1' });
    } catch (error) { showError(error); }
  };
  const chooseTemplate = () => {
    const templates = database.templates ?? [], defaultId = view?.defaultTemplate ?? database.defaultTemplate;
    if (!templates.length) return void add(defaultId);
    openSheet(<ActionList title="New row" actions={[{ id: 'none', name: 'Blank page' }, ...templates].map(template => ({
      label: template.name, note: template.id === defaultId ? 'Default' : undefined, run: () => void add(template.id),
    }))} />);
  };
  const pick = (viewId: string) => { setParents([]); setArchived(false); setPrefs({ views: { ...views, [id]: viewId } }); };
  const summary = !archived && (view?.type === 'dashboard' || view?.type === 'chart');
  const head = (
    <View>
      <View style={styles.title}>{node && <PageIcon node={node} size={29} />}<T variant="display" accessibilityRole="header" style={{ flex: 1 }}>{node?.label || 'Untitled'}</T></View>
      <UnfinishedCells id={source} />
      {data.cachedAt !== undefined && <T variant="small" tone="soft" style={{ paddingHorizontal: EDGE, paddingBottom: 6 }}>{`As it was ${ago(data.cachedAt)}. Your computer is not reachable.`}</T>}
      {search !== undefined && <SearchField autoFocus value={search} onChangeText={setSearch} placeholder={`Search in ${node?.label ?? 'this database'}`} style={{ marginHorizontal: 16, marginTop: 6 }} />}
      {tabs.length > 0 && <Tabs views={tabs} current={view?.id} onPick={pick} />}
      <View style={{ paddingHorizontal: EDGE, gap: 8, marginVertical: 8 }}>
        {data.pending?.map(item => <PendingEdits key={item.id} item={item} />)}
        {!archived && reading[view?.type as ViewType] && <T tone="soft">{reading[view.type as ViewType]}</T>}
        <Press onPress={() => { setParents([]); setArchived(!archived); }}><T variant="label" tone="soft">{archived ? '← Back to active rows' : 'Archived rows'}</T></Press>
        {!!parents.length && <Press onPress={() => setParents(parents.slice(0, -1))}><T variant="label">← {titleOf(parents.at(-1)!, properties)} · Sub-items</T></Press>}
        {data.conflicts?.map((entry, index) => <View key={index} style={{ gap: 6 }}>
          <T variant="label" tone="kaki">{entry.label} · Conflicting changes</T>
          {Object.keys(entry.mine).map(key => {
            const property = properties.find(p => p.id === key);
            const display = (value: unknown) => (property ? propertyText(property, value) : textOf(value)) || 'Empty';
            return <T selectable key={key}>{property?.name ?? key}{'\n'}Phone · {display(entry.mine[key])}{'\n'}Computer · {display(entry.theirs[key])}</T>;
          })}
          <View style={{ flexDirection: 'row', gap: 20 }}>
            <Press onPress={() => data.dismissConflict?.(entry)}><T variant="label">Keep computer</T></Press>
            {!archived && <Press onPress={() => void patchRow(source, entry.rowId, entry.mine, entry.theirs).then(() => data.dismissConflict?.(entry), showError)}><T variant="label">Use phone</T></Press>}
          </View>
        </View>)}
        {!archived && view?.type === 'chart' && chart && <>
          <T variant="heading">{view.name}{chart.total != null ? ' · ' + textOf(chart.total) : ''}</T>
          {chart.points.map((point, index) => <T key={index}>{point.label} · {textOf(point.value)} {point.series?.map(s => s.label + ' ' + textOf(s.value)).join(', ')}</T>)}
        </>}
        {!archived && view?.type === 'dashboard' && !view.dashboard?.widgets.length && <T tone="soft">Add widgets on your computer.</T>}
        {!archived && view?.type === 'dashboard' && view.dashboard?.widgets.map((widget, index) => <Press key={index} onPress={() => pick(widget.viewId)}>
          <T variant="label">{widget.title || database.views.find(item => item.id === widget.viewId)?.name || 'View'} ›</T>
        </Press>)}
        {!archived && view?.type === 'form' && <><T variant="heading">{view.form?.title || view.name}</T><T>{view.form?.description}</T>
          {view.form?.questions?.map((question, i) => <T key={i}>{question.title || properties.find(p => p.id === question.property)?.name}{question.required ? ' *' : ''}</T>)}</>}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <TopBar title={node?.label} quietTitle>
        <IconButton icon={search === undefined ? 'search' : 'close'} label={search === undefined ? 'Search rows' : 'Close search'} onPress={() => setSearch(search === undefined ? '' : undefined)} />
        {!archived && view && !node?.presentation?.locked && !(owner.locked && database.locked) && owner.id === (node?.id ?? id) &&
          <IconButton icon="settings" label="View options" onPress={() => settings(database, view.id, pick)} />}
        {!readonly && <IconButton icon="plus" label="Add a row" size={25} onPress={chooseTemplate} />}
        {node && <IconButton icon="more" label="More actions" onPress={() => openPageActions(node, true)} />}
      </TopBar>
      {data.error && !rows.length ? <View>{head}<Notice icon="computer" title="This database is not here yet" text={data.error} action={{ label: 'Try again', run: data.refresh }} /></View>
        : data.loading && !rows.length ? <View>{head}<View style={{ padding: EDGE, gap: 14 }}>{[1, 2, 3, 4].map(n => <WordShapes key={n} id={`${id}${n}`} height={16} />)}</View></View>
        : summary ? <ScrollView contentContainerStyle={{ paddingBottom: space }}>{head}</ScrollView>
        : <View_ revision={readonly ? undefined : database.revision} key={view?.id} databaseId={source} containerId={id} parentRow={parents.at(-1)?.id} groups={data.groups} properties={properties} view={view} rows={rows} open={open} more={data.more} space={space} head={head} empty={archived ? <T style={{ padding: EDGE }}>No archived rows.</T> : <EmptyRows searching={Boolean(search)} />} {...{ search }} />}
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
  tab: { minHeight: 46, paddingHorizontal: 8, justifyContent: 'center' },
  under: { position: 'absolute', left: 8, right: 8, bottom: 0, height: 1 },
});
