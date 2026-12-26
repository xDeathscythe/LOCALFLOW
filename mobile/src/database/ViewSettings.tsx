import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { viewGrouping } from '~/host/notes/database-engine.mjs';
import type { DatabaseView, Grouping, Property, ViewType } from '~/src/lib/database';
import { editLayout, type DatabaseResult, resolveLayout } from '@/core';
import type { Pending } from '@/core/layouts';
import { ActionList } from '@/ui/ActionList';
import { Button, IconButton } from '@/ui/Button';
import { Press } from '@/ui/Press';
import { openSheet, useCloseSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { showError } from '@/ui/toast';
import { Filters } from './Filters';
import { manageProperties } from './ManageProperties';
import { choose, confirm, Field, Line, Order, Remove, Section, style, words } from './SettingsControls';

type Meta = DatabaseResult['database'];
const layouts: ViewType[] = ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'feed', 'chart', 'map', 'form', 'dashboard', 'custom'];
export const reading: Partial<Record<ViewType, string>> = {
  chart: 'Chart values only. Design the chart on your computer.',
  form: 'Read-only questions. Edit or submit the form on your computer.',
  dashboard: 'Read-only dashboard. Tap a widget to open its view.',
  map: 'Locations are listed here. Open the map on your computer.',
  custom: 'Read-only table. Open the custom view on your computer.',
};
function layout(view: DatabaseView, type: ViewType, properties: Property[]): DatabaseView {
  const next = { ...view, type };
  if (type === 'board' && !viewGrouping(view)) next.groupBy = properties.find(p => ['status', 'select'].includes(p.type))?.id;
  if (type === 'calendar' || type === 'timeline') next.dateProperty ??= properties.find(p => p.type === 'date')?.id;
  if (type === 'chart') next.chart ??= { type: 'number', y: { aggregation: 'count' } };
  if (type === 'form') next.form ??= { questions: properties.filter(p => !p.readonly && ['title', 'text', 'email', 'number', 'checkbox', 'select', 'multi_select', 'date'].includes(p.type)).map(p => ({ id: randomUUID(), property: p.id })) };
  if (type === 'dashboard') next.dashboard ??= { widgets: [] };
  return next;
}

export function settings(database: Meta, viewId: string, pick: (id: string) => void) {
  const holder = database.container ?? database, views = database.views as DatabaseView[];
  const current = views.find(v => v.id === viewId)!;
  const save = (views: DatabaseView[], next = viewId) =>
    editLayout({ id: holder.id, revision: holder.revision, views }).then(() => pick(next), showError);
  const edit = (view: DatabaseView, add = false) => openSheet(<ViewEditor initial={view} database={database}
    save={v => void save(add ? [...views, v] : views.map(item => item === current ? v : item), v.id)} />, { tall: true });
  openSheet(<ActionList title={current.name} actions={[
    !holder.locked && { icon: 'settings', label: 'Edit view', note: words(current.type), run: () => edit(current) },
    !holder.locked && { icon: 'plus', label: 'Add view', run: () => choose('Layout', layouts, type =>
      edit(layout({ id: randomUUID(), name: words(type), type, sourceId: current.sourceId }, type, database.properties as Property[]), true)) },
    !holder.locked && { icon: 'duplicate', label: 'Duplicate view', run: () => edit({ ...current, id: randomUUID(), name: current.name + ' copy', hidden: false }, true) },
    !holder.locked && views.length > 1 && { icon: 'list', label: 'Reorder views', run: () => openSheet(<Tabs items={views} save={v => void save(v)} />) },
    !database.locked && { icon: 'database', label: 'Manage properties', run: () => manageProperties(database, viewId) },
    !holder.locked && views.some(v => v !== current && !v.hidden) && { icon: 'trash', label: 'Delete view', danger: true, run: () =>
      confirm('Delete this view and its dashboard widgets?', 'Delete view', () => {
        const remaining = views.filter(v => v !== current).map(v => !v.dashboard ? v : { ...v, dashboard: { ...v.dashboard, widgets: v.dashboard.widgets.filter(w => w.viewId !== viewId) } });
        void save(remaining, remaining.find(v => !v.hidden)!.id);
      }) },
  ]} />);
}

function Tabs({ items, save }: { items: DatabaseView[]; save(items: DatabaseView[]): void }) {
  const [views, set] = useState(items), close = useCloseSheet();
  return <ScrollView contentContainerStyle={style.content}><T variant="title">Reorder views</T>
    {views.map((item, at) => <View key={item.id} style={style.row}>
      <T style={{ flex: 1 }}>{item.name}{item.hidden ? ' · Hidden' : ''}</T>
      <Order list={views} at={at} label={item.name} change={set} />
    </View>)}
    <Button label="Save order" onPress={() => { close(); save(views); }} />
  </ScrollView>;
}

function ViewEditor({ initial, database, save }: { initial: DatabaseView; database: Meta; save(view: DatabaseView): void }) {
  const [view, set] = useState(initial), close = useCloseSheet(), properties = database.properties as Property[];
  const change = (patch: Partial<DatabaseView>) => set({ ...view, ...patch });
  const name = (id?: string) => properties.find(p => p.id === id)?.name ?? 'None';
  const ids = properties.map(p => p.id), order = [...new Set([...(view.order ?? []), ...ids])].filter(id => ids.includes(id));
  const visible = view.visible ?? ids, sorts = view.sorts ?? [], group = viewGrouping(view);
  const by = (title: string, items: Property[], pick: (id: string) => void, current?: string, clear = true) =>
    choose(title, [...(clear ? [''] : []), ...items.map(p => p.id)], pick, current, name);
  const groupType = properties.find(p => p.id === group?.property)?.type;
  const modes: NonNullable<Grouping['by']>[] = groupType === 'status' ? ['option', 'group'] : groupType === 'date' ?
    ['day', 'week', 'month', 'year', 'relative'] : groupType === 'text' || groupType === 'title' ? ['exact', 'letter'] : [];
  const templates = [{ id: '', name: 'Database default' }, { id: 'none', name: 'Blank page' }, ...(database.templates ?? [])];
  const dates = properties.filter(p => p.type === 'date');
  return <>
    <View style={[style.row, { paddingHorizontal: 14, gap: 10 }]}>
      <IconButton label="Cancel changes" icon="close" onPress={close} />
      <T variant="title" style={{ flex: 1 }}>View settings</T>
      <Button label="Save" disabled={!view.name.trim()} onPress={() => { close(); save({ ...view, name: view.name.trim() }); }} />
    </View>
    <ScrollView contentContainerStyle={style.content} keyboardShouldPersistTaps="handled">
      <Field label="View name" value={view.name} change={name => change({ name })} />
      <Line label="Layout" value={words(view.type)} run={() => choose('Layout', layouts, type => set(layout(view, type, properties)), view.type)} />
      {reading[view.type] && <T tone="soft">{reading[view.type]}</T>}
      {['timeline', 'calendar'].includes(view.type) && (dates.length ? <>
        <Line label="Start date" value={name(view.dateProperty)} run={() => by('Start date', dates, dateProperty => change({ dateProperty }), view.dateProperty, false)} />
        <Line label="End date" value={name(view.endProperty)} run={() => by('End date', dates, id => change({ endProperty: id || undefined }), view.endProperty)} />
      </> : <T tone="soft">Add a date in Manage properties.</T>)}
      {view.type === 'map' && <Line label="Location" value={name(view.map?.property)} run={() => by('Location', properties.filter(p => p.type === 'place'), id => change({ map: { ...view.map, property: id || undefined } }), view.map?.property)} />}
      {!!database.templates?.length && <Line label="New rows" value={templates.find(t => t.id === (view.defaultTemplate ?? ''))?.name ?? 'Database default'}
        run={() => choose('Default template', templates.map(t => t.id), id => change({ defaultTemplate: id || undefined }), view.defaultTemplate ?? '', id => templates.find(t => t.id === id)!.name)} />}
      <Section title="Filters">
        <Filters properties={properties} item={view.filter?.filters ? view.filter : { operator: 'and', filters: view.filter ? [view.filter] : [] }}
          change={filter => change({ filter: filter?.filters?.length ? filter : undefined })} />
      </Section>
      <Section title="Sort">
        {sorts.map((sort, at) => <View style={style.row} key={at}>
          <Line label={name(sort.property)} value={words(sort.direction)} run={() => change({ sorts: sorts.map(s => s !== sort ? s : { ...s, direction: s.direction === 'asc' ? 'desc' : 'asc' }) })} />
          <Order at={at} label={name(sort.property)} list={sorts} change={sorts => change({ sorts })} />
          <Remove label={'Remove sort by ' + name(sort.property)} run={() => change({ sorts: sorts.filter(s => s !== sort) })} />
        </View>)}
        {sorts.length < ids.length && <Line label="＋ Add sort" run={() => by('Sort by', properties.filter(p => !sorts.some(s => s.property === p.id)),
          property => change({ sorts: [...sorts, { property, direction: 'asc' }] }), undefined, false)} />}
      </Section>
      <Section title="Groups">
        <Line label="Group by" value={name(group?.property)} run={() => by('Group by', properties, property =>
          change({ groupBy: undefined, group: property ? { property } : undefined, subgroup: undefined }), group?.property)} />
        {group && <>
          {modes.length > 0 && <Line label="Group values by" value={words(group.by ?? (groupType === 'date' ? 'month' : modes[0]))}
            run={() => choose('Group values by', modes, by => change({ group: { ...group, by } }), group.by)} />}
          <Line label="Empty groups" value={group.hideEmpty ? 'Hidden' : 'Shown'} run={() => change({ group: { ...group, hideEmpty: !group.hideEmpty } })} />
          <Line label="Group order" value={words(group.sort || 'manual')} run={() => choose('Group order', ['manual', 'asc', 'desc'] as const, sort => change({ group: { ...group, sort } }), group.sort)} />
          <Line label="Subgroup" value={name(view.subgroup?.property)} run={() => by('Subgroup', properties.filter(p => p.id !== group.property), property => change({ subgroup: property ? { property } : undefined }), view.subgroup?.property)} />
        </>}
      </Section>
      <Section title="Visible properties">
        {order.map((id, at) => {
          const title = properties.find(p => p.id === id)?.type === 'title', on = title || visible.includes(id);
          return <View key={id} style={style.row}>
            <Press accessibilityRole="checkbox" accessibilityLabel={name(id)} accessibilityState={{ checked: on }} disabled={title} style={{ flex: 1, paddingVertical: 12 }}
              onPress={() => change({ visible: on ? visible.filter(v => v !== id) : [...visible, id] })}>
              <T tone={on ? 'ink' : 'soft'}>{on ? '✓  ' : '○  '}{name(id)}</T>
            </Press>
            <Order list={order} at={at} label={name(id)} change={order => change({ order })} />
          </View>;
        })}
      </Section>
    </ScrollView>
  </>;
}

export function PendingEdits({ item }: { item: Pending }) {
  return <Press onPress={() => openSheet(<Review item={item} />)}>
    <T tone={item.error ? 'kaki' : 'soft'}>{item.error ? 'Review unsent database changes' : `Pending database changes · ${item.edits.length}`}</T>
  </Press>;
}
function Review({ item }: { item: Pending }) {
  const close = useCloseSheet();
  return <ScrollView contentContainerStyle={style.content}>
    <T variant="title">Changes on this phone</T>
    <T>{item.error ?? 'Saved locally. Your computer will apply these changes when connected.'}</T>
    {item.error && <T>Compare with the current database before discarding. Select the text below to copy your changes.</T>}
    <Button label="Try again" onPress={() => { close(); resolveLayout(item.id, false); }} />
    {item.error && <Button danger label="Discard phone changes" onPress={() => confirm('Discard the saved copy on this phone?', 'Discard', () => { close(); resolveLayout(item.id, true); })} />}
    <T selectable variant="small">{JSON.stringify(item.edits, null, 2)}</T>
  </ScrollView>;
}
