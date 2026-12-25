// Free times between the entries of the calendar, written as text to paste into a message. Everything stays local.
export type BusyEntry = { start: string; end: string | null; allDay?: boolean; declined?: boolean; kind?: string };
export type FreeDay = { day: string; slots: [number, number][] };

const parse = (value: string) => value.length === 10 ? new Date(`${value}T00:00`) : new Date(value);
const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Free stretches of at least `minutes` inside the working hours of each day from `from` to `to` (date keys). */
export function freeTimes(entries: BusyEntry[], { from, to, hours = [9, 17], minutes = 30, weekends = false, now = Date.now() }: { from: string; to: string; hours?: [number, number]; minutes?: number; weekends?: boolean; now?: number }): FreeDay[] {
  const busy = entries.filter(entry => entry.start.length > 10 && !entry.allDay && !entry.declined && entry.kind !== 'reminder').map(entry => { const start = parse(entry.start).getTime(); return [start, entry.end && entry.end.length > 10 ? parse(entry.end).getTime() : start + 3_600_000] as [number, number]; }).filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0]);
  const days: FreeDay[] = [], last = parse(to);
  for (let date = parse(from); date <= last; date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)) {
    if (!weekends && [0, 6].includes(date.getDay())) continue;
    const open = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours[0]).getTime(), close = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours[1]).getTime();
    let cursor = Math.max(open, Math.ceil(now / 900_000) * 900_000); const slots: [number, number][] = [];
    for (const [start, end] of busy) { if (end <= cursor || start >= close) continue; if (start - cursor >= minutes * 60_000) slots.push([cursor, start]); cursor = Math.max(cursor, end); if (cursor >= close) break; }
    if (close - cursor >= minutes * 60_000) slots.push([cursor, close]);
    if (slots.length) days.push({ day: key(date), slots: slots.map(([start, end]) => [Math.round((start - open) / 60_000) + hours[0] * 60, Math.round((end - open) / 60_000) + hours[0] * 60]) });
  }
  return days;
}

/** "Mon 28 Dec: 09:00–10:30, 14:00–17:00" per line, in the given time zone label. */
export function freeText(days: FreeDay[], { hour12, zone }: { hour12?: boolean; zone?: string } = {}) {
  const time = (day: string, minute: number) => new Date(new Date(`${day}T00:00`).getTime() + minute * 60_000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...(hour12 === undefined ? {} : { hour12 }) });
  const lines = days.map(({ day, slots }) => `${new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${slots.map(([start, end]) => `${time(day, start)}–${time(day, end)}`).join(', ')}`);
  return lines.length ? `${lines.join('\n')}${zone ? `\n(${zone})` : ''}` : '';
}
