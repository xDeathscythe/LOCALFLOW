import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { type DatabaseProperty, useDatabase } from '@/core';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import type { ViewProps } from './DatabaseScreen';
import { MonthGrid } from './MonthGrid';
import { StatusDot } from './StatusDot';
import { covers, dateOf, isoDay, progressOf, titleOf } from './values';

/** A month with small stones under the busy days, and the chosen day's rows below it. */
export function CalendarView({ databaseId, containerId, parentRow, properties, view, open, space, head, search, rows: cached }: ViewProps & { search?: string }) {
  const colors = useColors(), today = isoDay(new Date()), [month, setMonth] = useState(today.slice(0, 7)), [day, setDay] = useState(today);
  const result = useDatabase(containerId ?? databaseId, { viewId: view?.id, month, search, parentRow }), date: DatabaseProperty | undefined = properties.find(property => property.id === view?.dateProperty) ?? properties.find(property => property.type === 'date'), status = properties.find(property => property.type === 'status');
  const rows = result.database.revision ? result.rows : cached;
  if (!date) return <ScrollView>{head}<T tone="soft" style={{ padding: EDGE }}>A calendar needs a date property. Add one in Manage properties.</T></ScrollView>;
  const on = (at: string) => rows.filter(row => {
    const range = dateOf(row.values[date.id]);
    const end = typeof view?.endProperty === 'string' && dateOf(row.values[view.endProperty]).start;
    return covers(end ? { ...range, end } : range, at);
  }), list = on(day);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: space }}>
      {head}
      <MonthGrid month={month} onMonth={setMonth} selected={{ start: day }} marked={at => on(at).length} onDay={at => { setDay(at); setMonth(at.slice(0, 7)); }} />
      <View style={[styles.day, { borderColor: colors.hairline }]}>
        <T variant="heading">{new Date(`${day}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</T>
        {list.length ? list.map(row => (
          <Press to={.985} key={row.id} style={styles.row} onPress={() => open(row)}>
            {status && <StatusDot progress={progressOf(status, row.values[status.id])} />}<T variant="label" numberOfLines={2} style={{ flex: 1 }}>{titleOf(row, properties)}</T>
          </Press>
        )) : <T tone="soft" style={{ paddingVertical: 10 }}>Nothing on this day.</T>}
      </View>
    </ScrollView>
  );
}
const styles = StyleSheet.create({ day: { marginTop: 8, paddingTop: 18, paddingHorizontal: EDGE, borderTopWidth: StyleSheet.hairlineWidth }, row: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 13 } });
