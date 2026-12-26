export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const count = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
/** "just now", "5 minutes ago", "yesterday", "12 Nov", "12 Nov 2024". */
export function ago(value: string | number | undefined, now = Date.now()): string {
  if (!value) return '';
  const at = new Date(value), minutes = Math.floor((now - at.getTime()) / 60_000), today = new Date(now);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return count(minutes, 'minute');
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (at.getTime() >= midnight) return count(Math.floor(minutes / 60), 'hour');
  if (at.getTime() >= midnight - 86_400_000) return 'yesterday';
  return at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(at.getFullYear() !== today.getFullYear() && { year: 'numeric' }) });
}
/** "Today", "Yesterday" or a date, for grouping a list by day. */
export function dayName(value: number, now = Date.now()): string {
  const day = (time: number) => { const date = new Date(time); return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime(); }, days = Math.round((day(now) - day(value)) / 86_400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(value).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
export const hour = (value: number): string => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
