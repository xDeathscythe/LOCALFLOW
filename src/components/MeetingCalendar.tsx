import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { useAccount } from '../lib/use-account';

function until(time: number, now: number) {
  const minutes = Math.round((time - now) / 60_000);
  return minutes <= 0 ? 'now' : minutes < 60 ? `in ${minutes} min` : minutes < 24 * 60 ? `in ${Math.round(minutes / 60)} h` : '';
}
export function MeetingCalendar({ onAccount }: { onAccount: () => void }) {
  const { account, error } = useAccount();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  if (!account || !account.calendar.available && !account.user) return null;
  const events = account.calendar.enabled ? account.upcoming.filter(event => Date.parse(event.end.dateTime) > now).slice(0, 4) : [];
  const message = error || account.calendar.error || (!account.user || !account.calendar.enabled ? 'Connect Google Calendar and LocalFlow offers to record when a meeting begins.' : account.calendar.status === 'syncing' ? 'Updating your calendar…' : '');
  if (!events.length && !message) return null;
  return <section className="meetingUpcoming" aria-label="Upcoming meetings">
    {events.length ? <><h2>Upcoming</h2><ul>{events.map(event => { const start = Date.parse(event.start.dateTime); return <li key={`${event.calendarId}:${event.id}`} data-now={start <= now}><time dateTime={event.start.dateTime}>{new Date(start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time><strong dir="auto">{event.summary || 'Meeting'}</strong><small>{until(start, now)}</small></li>; })}</ul></>
      : <p><CalendarDays size={16} />{message}{!account.user || !account.calendar.enabled ? <button className="meetingButton" onClick={onAccount}>Connect</button> : null}</p>}
  </section>;
}
