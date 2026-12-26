import { getCalendars } from 'expo-localization';
import { StyleSheet, View } from 'react-native';
import { IconButton } from '@/ui/Button';
import { Press } from '@/ui/Press';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { covers, type DateValue, isoDay, monthDays, stepMonth } from './values';

const FIRST = (getCalendars()[0]?.firstWeekday ?? 2) - 1;   // 1 is Sunday
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 7 + FIRST + i).toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2));

/** One month. `marked` puts up to three small stones under a day. */
export function MonthGrid({ month, onMonth, selected, marked, onDay }: { month: string; onMonth(month: string): void; selected?: DateValue; marked?: (day: string) => number; onDay(day: string): void }) {
  const colors = useColors(), today = isoDay(new Date()), days = monthDays(month, FIRST), [y, m] = month.split('-').map(Number);
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <T variant="heading" accessibilityRole="header" style={{ flex: 1, paddingLeft: 8 }}>{new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</T>
        <IconButton icon="back" label="Previous month" onPress={() => onMonth(stepMonth(month, -1))} /><IconButton icon="forward" label="Next month" onPress={() => onMonth(stepMonth(month, 1))} />
      </View>
      <View style={styles.week}>{WEEKDAYS.map(name => <T key={name} variant="small" tone="soft" style={styles.name}>{name}</T>)}</View>
      {Array.from({ length: days.length / 7 }, (_, w) => (
        <View key={w} style={styles.week}>
          {days.slice(w * 7, w * 7 + 7).map(day => {
            const on = selected ? covers(selected, day) : false, inside = day.startsWith(month), count = marked?.(day) ?? 0;
            return (
              <Press key={day} style={styles.day} onPress={() => onDay(day)} accessibilityLabel={`${new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}${count ? `, ${count}` : ''}`} accessibilityState={{ selected: on }}>
                <View style={[styles.disc, on && { backgroundColor: colors.ink }, !on && day === today && { borderWidth: 1.5, borderColor: colors.moss }]}>
                  <T variant="label" tone={on ? 'ground' : 'ink'} style={[styles.number, !inside && !on && { opacity: .34 }]}>{Number(day.slice(8))}</T>
                </View>
                <View style={styles.stones}>{Array.from({ length: Math.min(count, 3) }, (_, i) => <View key={i} style={[styles.stone, { backgroundColor: inside ? colors.soft : colors.faint }]} />)}</View>
              </Press>
            );
          })}
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  box: { paddingHorizontal: 12 },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  week: { flexDirection: 'row' },
  name: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  day: { flex: 1, height: 52, alignItems: 'center', paddingTop: 2 },
  disc: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  number: { fontVariant: ['tabular-nums'] },
  stones: { flexDirection: 'row', gap: 3, height: 5, marginTop: 1 },
  stone: { width: 5, height: 5, borderRadius: 3 },
});
