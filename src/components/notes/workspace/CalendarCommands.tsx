// The commands of the calendar in the search (Mod+K inside the calendar): a date in words, a new event, the views
// and the calendars to show or hide.
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Eye, EyeOff, LayoutGrid } from 'lucide-react';
import type { CalendarSettings } from '../../../lib/features-workspace';
import { parseDateWords, showDay, showTime, type Own } from '../../../lib/dates';
import { foldText } from '../blocks/pages';
import type { PaletteCommand } from './Palette';

type View = NonNullable<CalendarSettings['view']>;
export type CalendarCommandContext = {
  day: string; today: string; view: View; span: number; own: Own;
  /** Calendars that can be shown or hidden: databases, reminders and Google calendars. */
  calendars: { id: string; label: string; hidden: boolean; toggle: () => void }[];
  goTo: (day: string) => void; setView: (patch: Partial<CalendarSettings>) => void; move: (by: number) => void;
  /** A new entry with this title at this day (and time); without a title the form opens. */
  add: (slot: { day: string; time?: string }, title: string) => void;
};

/** The words of the query that are a date, and the words before them: "lunch with Ana friday 1pm". */
function dateAtEnd(words: string[], now: Date): { title: string; start: string } | null {
  for (let at = 0; at < words.length; at++) { const value = parseDateWords(words.slice(at).join(' '), now); if (value?.start) return { title: words.slice(0, at).join(' '), start: value.start }; }
  return null;
}

export function calendarCommands(query: string, context: CalendarCommandContext, now = new Date()): PaletteCommand[] {
  const text = query.trim(), words = text.split(/\s+/).filter(Boolean), found = dateAtEnd(words, now), when = (start: string) => `${showDay(start, { length: 'long', weekday: 'short' })}${start.length > 10 ? `, ${showTime(start, context.own)}` : ''}`;
  const dynamic: PaletteCommand[] = [], last: PaletteCommand[] = [];
  if (found && !found.title) dynamic.push({ id: 'calendar-go', label: `Go to ${showDay(found.start, { length: 'long', weekday: 'long' })}`, icon: <CalendarDays size={16}/>, run: () => context.goTo(found.start.slice(0, 10)) });
  if (found?.title) dynamic.push({ id: 'calendar-new-at', label: `New event “${found.title}” · ${when(found.start)}`, icon: <CalendarPlus size={16}/>, run: () => context.add({ day: found.start.slice(0, 10), time: found.start.slice(11, 16) || undefined }, found.title) });
  else if (text && !found && !/^(new|event|new event)$/i.test(text)) last.push({ id: 'calendar-new-titled', label: `New event “${text.replace(/^new event /i, '')}” · ${showDay(context.day, { length: 'long', weekday: 'short' })}`, icon: <CalendarPlus size={16}/>, run: () => context.add({ day: context.day }, text.replace(/^new event /i, '')) });
  const views: [View, string, string, Partial<CalendarSettings>][] = [['month', 'Month view', 'M', { view: 'month' }], ['week', 'Week view', 'W', { view: 'week' }], ['days', `${context.span} days view`, '2–9', { view: 'days' }], ['day', 'Day view', 'D', { view: 'day' }], ['agenda', 'Agenda view', 'A', { view: 'agenda' }]];
  const fixed: (PaletteCommand & { always?: boolean })[] = [
    { id: 'calendar-today', label: 'Go to today', words: 'now date', keys: 'T', icon: <CalendarDays size={16}/>, run: () => context.goTo(context.today), always: true },
    { id: 'calendar-new', label: 'New event…', words: 'create add entry', icon: <CalendarPlus size={16}/>, run: () => context.add({ day: context.day }, ''), always: true },
    ...views.filter(([id]) => id !== context.view).map(([id, label, keys, patch]) => ({ id: `calendar-view-${id}`, label, words: 'change view show', keys, icon: <LayoutGrid size={16}/>, run: () => context.setView(patch), always: true })),
    { id: 'calendar-earlier', label: 'Earlier', words: 'previous back', keys: '←', icon: <ChevronLeft size={16}/>, run: () => context.move(-1) },
    { id: 'calendar-later', label: 'Later', words: 'next forward', keys: '→', icon: <ChevronRight size={16}/>, run: () => context.move(1) },
    ...context.calendars.map(calendar => ({ id: `calendar-toggle-${calendar.id}`, label: `${calendar.hidden ? 'Show' : 'Hide'} ${calendar.label}`, words: 'calendar toggle visible', icon: calendar.hidden ? <Eye size={16}/> : <EyeOff size={16}/>, run: calendar.toggle, always: context.calendars.length <= 4 })),
  ];
  const folded = words.map(foldText), matching = folded.length ? fixed.filter(command => folded.every(word => foldText(`${command.label} ${command.words || ''}`).includes(word))) : fixed.filter(command => command.always);
  return [...dynamic, ...matching.map(({ always: _, ...command }) => command), ...last].slice(0, 12);
}
