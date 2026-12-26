import type { Property } from '~/src/lib/database';
import { sortedOptions } from '~/host/notes/database-values.mjs';
import 'expo-sqlite/localStorage/install';
import { useRef, useState, useSyncExternalStore } from 'react';
import { createCellDrafts, matchesCell, sameCell } from './drafts';
import { Linking, type KeyboardTypeOptions, ScrollView, StyleSheet, View } from 'react-native';
import { type DatabaseProperty, patchRow } from '@/core';
import { ActionList } from '@/ui/ActionList';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { openSheet, useCloseSheet } from '@/ui/sheets';
import { Input, T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { showError } from '@/ui/toast';
import { MonthGrid } from './MonthGrid';
import { StatusDot } from './StatusDot';
import { canEdit, dateOf, dateText, isoDay, listOf, progressOf, propertyText, textOf } from './values';

const drafts = createCellDrafts(globalThis.localStorage);

export function UnfinishedCells({ id }: { id: string }) {
  const entries = useSyncExternalStore(drafts.subscribe, drafts.read, drafts.read);
  const entry = entries.find(item => item.databaseId === id);
  if (!entry) return null;
  return <Press style={{ paddingHorizontal: 16, paddingVertical: 8 }} onPress={() => openSheet(
    <View style={styles.box}>
      <T variant="heading">Unsaved edit to {entry.name}</T>
      <T selectable>{entry.text}</T>
      <T tone="soft">Open the cell to continue editing. If its value changed, you can copy your draft here.</T>
      <DiscardDraft discard={() => drafts.drop(entry)} />
    </View>
  )}><T tone="moss">Review unsaved edit to {entry.name}</T></Press>;
}

function DiscardDraft({ discard }: { discard(): void }) {
  const close = useCloseSheet();
  return <Button quiet label="Discard draft" onPress={() => { discard(); close(); }} />;
}

type Editing = { databaseId: string; rowId: string; property: DatabaseProperty; value: unknown };
/** Opens the right way to change this kind of value. A checkbox changes at once. */
export function editProperty(target: Editing) {
  const { property, value } = target;
  let previous = value, pending = Promise.resolve();
  const save = (next: unknown) => {
    pending = pending.then(async () => {
      await patchRow(target.databaseId, target.rowId, { [property.id]: next }, { [property.id]: previous });
      previous = next;
    }).catch(showError);
  };
  if (!canEdit(property) || (property.type === 'text' && value && typeof value === 'object')) return openSheet(<ReadOnly property={property} value={value} />);
  if (property.type === 'checkbox') return save(!value);
  if (property.type === 'select' || property.type === 'status') {
    const now = textOf(value);
    return openSheet(<ActionList title={property.name} actions={[...sortedOptions(property as Property).map(option => ({ label: option.name, checked: option.name === now, run: () => save(option.name) })), now !== '' && { icon: 'close' as const, label: 'Clear', run: () => save('') }]} />);
  }
  if (property.type === 'multi_select') return openSheet(<ManySheet property={property} value={listOf(value)} save={save} />);
  if (property.type === 'date') return openSheet(<DateSheet property={property} value={value} save={save} />);
  return openSheet(<TextSheet {...target} />);
}
type SheetProps = { property: DatabaseProperty; value: unknown; save(value: unknown): void };

const ReadOnly = ({ property, value }: { property: DatabaseProperty; value: unknown }) => (
  <View style={styles.box}><T variant="heading">{property.name}</T><T selectable>{propertyText(property, value) || 'Empty'}</T><T variant="small" tone="soft">This one can be changed on your computer.</T></View>
);

const KEYBOARDS: Record<string, KeyboardTypeOptions> = { number: 'numbers-and-punctuation', url: 'url', email: 'email-address', phone: 'phone-pad' };
const LINKS: Record<string, { label: string; to(value: string): string }> = {
  url: { label: 'Open link', to: value => /^https?:\/\//i.test(value) ? value : `https://${value}` }, email: { label: 'Write email', to: value => `mailto:${value}` }, phone: { label: 'Call', to: value => `tel:${value}` },
};
function TextSheet({ databaseId, rowId, property, value }: Editing) {
  const cell = { databaseId, rowId, propertyId: property.id };
  const [previous] = useState(() => drafts.read().find(item => sameCell(item, cell)));
  const entry = useRef(previous), conflict = previous && !matchesCell(previous, property.type, value);
  const start = value === null || value === undefined ? '' : typeof value === 'number' ? String(value) : textOf(value), [text, setText] = useState(previous?.text ?? start), close = useCloseSheet(), colors = useColors();
  const long = property.type === 'text' || property.type === 'title', number = Number(text.trim().replace(',', '.')), wrong = property.type === 'number' && text.trim() !== '' && !Number.isFinite(number), link = LINKS[property.type];
  if (conflict) return <View style={styles.box}>
    <T variant="heading">{property.name} changed</T>
    <T>Your draft was kept separately. Copy the text you need before discarding it.</T>
    <T selectable>{previous.text}</T><DiscardDraft discard={() => drafts.drop(previous)} />
  </View>;
  const change = (next: string) => {
    setText(next);
    try {
      if (next === start) { if (entry.current) drafts.drop(entry.current); entry.current = undefined; return; }
      const draft = { ...cell, name: property.name, type: property.type, before: value, text: next };
      drafts.keep(draft); entry.current = draft;
    } catch (error) { showError(error); }
  };
  const done = () => {
    if (wrong) return;
    close();
    const held = entry.current;
    if (text === start) { if (held) drafts.drop(held); return; }
    const next = property.type === 'number' ? text.trim() === '' ? null : number : text.trim();
    void patchRow(databaseId, rowId, { [property.id]: next }, { [property.id]: value }, { propertyId: property.id, type: property.type }).then(() => { if (held) drafts.drop(held); }).catch(showError);
  };
  return (
    <View style={styles.box}>
      <T variant="heading" accessibilityRole="header">{property.name}</T>
      {previous && <T tone="soft">Your unsaved edit is back. Tap Save to send it to your computer.</T>}
      <Input autoFocus value={text} onChangeText={change} multiline={long} keyboardType={KEYBOARDS[property.type]} autoCapitalize={long ? 'sentences' : 'none'} autoCorrect={long} onSubmitEditing={long ? undefined : done} returnKeyType="done"
        accessibilityLabel={property.name} style={[styles.input, long && styles.long, { backgroundColor: colors.raised }]} />
      {wrong && <T variant="small" tone="kaki" accessibilityRole="alert">Write a number, for example 12 or 4.5.</T>}
      <View style={styles.buttons}>
        {previous && <DiscardDraft discard={() => { if (entry.current) drafts.drop(entry.current); }} />}
        <Button label="Save" disabled={wrong} onPress={done} style={{ flex: 1 }} />
        {link && text.trim() !== '' && <Button quiet icon="open" label={link.label} onPress={() => void Linking.openURL(link.to(text.trim())).catch(showError)} />}
      </View>
    </View>
  );
}

function ManySheet({ property, value, save }: { property: DatabaseProperty; value: string[]; save(value: unknown): void }) {
  const [chosen, setChosen] = useState(value);
  const toggle = (name: string) => { const next = chosen.includes(name) ? chosen.filter(item => item !== name) : [...chosen, name]; setChosen(next); save(next); };
  return <ActionList title={property.name} actions={[...new Set([...sortedOptions(property as Property).map(option => option.name), ...value])].map(name => ({ label: name, checked: chosen.includes(name), keepOpen: true, run: () => toggle(name) }))} />;
}

function DateSheet({ property, value, save }: SheetProps) {
  const [date, setDate] = useState(() => dateOf(value)), [range, setRange] = useState(Boolean(date.end)), [month, setMonth] = useState((date.start || isoDay(new Date())).slice(0, 7)), close = useCloseSheet();
  // A second day after the first makes a range; anything else starts again.
  const pick = (day: string) => {
    const next = range && date.start && !date.end && day > date.start.slice(0, 10) ? { ...date, end: day } : { ...date, start: day + (date.start?.slice(10) ?? ''), end: null };
    setDate(next); save(next); if (!range) close();
  };
  const today = isoDay(new Date());
  return (
    <ScrollView bounces={false} style={{ flexGrow: 0 }}>
      <View style={[styles.box, { paddingBottom: 2, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }]}><T variant="heading" accessibilityRole="header">{property.name}</T><T variant="label" tone="soft">{dateText(date) || 'No date'}</T></View>
      <MonthGrid month={month} onMonth={setMonth} selected={date} onDay={pick} />
      <View style={[styles.buttons, { paddingHorizontal: 20, paddingVertical: 10, flexWrap: 'wrap' }]}>
        <Button quiet label="Today" onPress={() => { setMonth(today.slice(0, 7)); pick(today); }} />
        <Button quiet label={range ? 'One day' : 'Add an end'} onPress={() => { setRange(!range); if (range && date.end) { const next = { ...date, end: null }; setDate(next); save(next); } }} />
        {date.start && <Button quiet label="Clear" onPress={() => { close(); save(null); }} />}
      </View>
    </ScrollView>
  );
}

/** All properties of a row, one under the other. */
export function PropertyRows({ databaseId, rowId, properties, values }: { databaseId: string; rowId: string; properties: DatabaseProperty[]; values: Record<string, unknown> }) {
  return (
    <ScrollView bounces={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 8 }}>
      {properties.map(property => {
        const value = values[property.id], text = propertyText(property, value);
        return (
          <Press key={property.id} to={.985} style={styles.property} onPress={() => editProperty({ databaseId, rowId, property, value })} accessibilityLabel={`${property.name}, ${text || 'empty'}`}>
            <T tone="soft" variant="small" numberOfLines={1} style={styles.name}>{property.name}</T>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {property.type === 'status' && <StatusDot progress={progressOf(property, value)} size={18} />}
              {property.type === 'checkbox' ? <Icon name={value ? 'checkbox' : 'box'} tone={value ? 'moss' : 'faint'} /> : <T variant="label" tone={text ? 'ink' : 'faint'} numberOfLines={3} style={{ flexShrink: 1 }}>{text || 'Empty'}</T>}
            </View>
          </Press>
        );
      })}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  box: { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 12, gap: 13 },
  input: { minHeight: 52, borderRadius: 15, borderCurve: 'continuous', paddingHorizontal: 16 },
  long: { minHeight: 104, maxHeight: 240, paddingVertical: 14, textAlignVertical: 'top' },
  buttons: { flexDirection: 'row', gap: 9 },
  property: { minHeight: 50, paddingHorizontal: 24, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { width: 104 },
});
