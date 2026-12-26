import { numberFormats, sortedOptions } from '~/host/notes/database-values.mjs';
import { randomUUID } from 'expo-crypto';
import type { DatabaseView, Property, PropertyOption, PropertyType } from '~/src/lib/database';
import { convertProperty, editLayout, type DatabaseResult } from '@/core';
import { ActionList } from '@/ui/ActionList';
import { NameSheet } from '@/ui/NameSheet';
import { openSheet } from '@/ui/sheets';
import { showError, showToast } from '@/ui/toast';
import { propertyIcon } from './PropertyValue';
import { choose, confirm, words } from './SettingsControls';

type Meta = DatabaseResult['database'];
const types: PropertyType[] = ['text', 'number', 'select', 'multi_select', 'status', 'checkbox', 'date', 'person', 'files', 'email', 'phone', 'url', 'place', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by', 'unique_id', 'verification'];
const colors = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
const ask = (title: string, value: string, done: (name: string) => void) => openSheet(<NameSheet title={title} value={value} action="Save" onDone={done} />);
const initial: PropertyOption[] = [{ name: 'Not started', group: 'todo', color: 'gray' }, { name: 'In progress', group: 'in_progress', color: 'blue' }, { name: 'Done', group: 'complete', color: 'green' }];

export function manageProperties(database: Meta, viewId: string) {
  const { id, revision } = database, properties = database.properties as Property[];
  const save = (properties: Property[], views?: DatabaseView[]) => {
    if (new Set(properties.map(p => p.name)).size < properties.length) return showToast('Choose a different property name.');
    void editLayout({ id, revision, properties, views }).catch(showError);
  };
  const add = () => choose('Property type', types, type => ask('Property name', '', name => {
    const property: Property = { id: randomUUID(), name, type, ...(type === 'status' && { options: initial, defaultValue: initial[0].name }) };
    const views = database.container ? undefined : (database.views as DatabaseView[]).map(v =>
      v.id === viewId && v.visible ? { ...v, visible: [...v.visible, property.id] } : v);
    save([...properties, property], views);
  }));
  function edit(p: Property) {
    const update = (patch: Partial<Property>) => save(properties.map(item => item === p ? { ...p, ...patch } : item));
    const options = p.options ?? [], choice = ['status', 'select', 'multi_select'].includes(p.type);
    const changeType = async (type: PropertyType) => {
      if (p.type === type) return;
      const request = { id, revision, property: p.id, type };
      try {
        const { lost } = await convertProperty({ ...request, preview: true });
        confirm(lost ? `${lost} values will be cleared. Change to ${words(type)}?` : `Convert this property to ${words(type)}?`,
          'Change type', () => void convertProperty(request).catch(showError));
      } catch (error) { showError(error); }
    };
    const unique = (name: string) => {
      if (!options.some(o => o.name === name)) return true;
      showToast('This option already exists.'); return false;
    };
    const option = (o: PropertyOption) => {
      const set = (patch: Partial<PropertyOption>) => update({ options: options.map(v => v === o ? { ...v, ...patch } : v) });
      openSheet(<ActionList title={o.name} actions={[
        { label: 'Rename option', run: () => ask('Option name', o.name, to => {
          if (unique(to)) void editLayout({ id, revision, renameOption: { property: p.id, from: o.name, to } }).catch(showError);
        }) },
        { label: 'Color', note: o.color, run: () => choose('Color', colors, color => set({ color }), o.color) },
        p.type === 'status' && { label: 'Status group', note: o.group && words(o.group), run: () => choose('Status group', ['todo', 'in_progress', 'complete'] as const, group => set({ group }), o.group) },
        { label: 'Description', run: () => ask('Option description', o.description ?? '', description => set({ description })) },
        { label: 'Delete option', danger: true, run: () => confirm('Remove this choice from the menu?', 'Delete option', () =>
          update({ options: options.filter(v => v !== o), ...(p.defaultValue === o.name && { defaultValue: undefined }) })) },
      ]} />);
    };
    openSheet(<ActionList title={p.name} actions={[
      { label: 'Rename property', icon: 'rename', run: () => ask('Property name', p.name, name => update({ name })) },
      p.type !== 'title' && { label: 'Change type', note: words(p.type), run: () => choose('Change type', types, changeType, p.type) },
      { label: 'Description', run: () => ask('Property description', p.description ?? '', description => update({ description })) },
      p.type === 'number' && { label: 'Number format', note: p.numberFormat, run: () => choose('Number format', numberFormats, numberFormat => update({ numberFormat }), p.numberFormat) },
      p.type === 'date' && { label: 'Date format', note: p.dateFormat, run: () => choose('Date format', ['full', 'short', 'mdy', 'dmy', 'ymd', 'relative'] as const, dateFormat => update({ dateFormat }), p.dateFormat) },
      choice && { label: 'Option order', note: words(p.optionSort ?? 'manual'), run: () => choose('Option order', ['manual', 'asc', 'desc'] as const, optionSort => update({ optionSort }), p.optionSort) },
      choice && { label: 'Add option', icon: 'plus', run: () => ask('Option name', '', name => {
        if (unique(name)) update({ options: [...options, { name, ...(p.type === 'status' && { group: 'todo' }) }] });
      }) },
      ...sortedOptions(p).map(o => ({ label: o.name, note: o.color && words(o.color), run: () => option(o) })),
      p.type !== 'title' && { label: 'Delete property', danger: true, icon: 'trash', run: () =>
        confirm('Delete this property from all views?', 'Delete property', () => save(properties.filter(item => item !== p))) },
    ]} />);
  }
  openSheet(<ActionList title="Manage properties" actions={[
    { label: 'Add property', icon: 'plus', run: add },
    ...properties.map(p => ({ label: p.name, note: words(p.type), icon: propertyIcon(p.type), run: () => edit(p) })),
  ]} />);
}
