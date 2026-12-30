import { useEffect, useState } from 'react';
import { CalendarDays, Video } from 'lucide-react';
import { useAccount } from '../lib/use-account';
import type { MeetingRun } from '../lib/meetings';

type Linked = { hangoutLink?: string; conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] } };
const https = (value?: string) => { try { return value && new URL(value).protocol === 'https:' ? value : ''; } catch { return ''; } };
/** The link that joins the call, as host/meetings/calendar-events.mjs reads it. */
const joinLink = (event: Linked) => https(event.hangoutLink) || https(event.conferenceData?.entryPoints?.find(entry => entry.entryPointType === 'video')?.uri);
function until(time: number, now: number) {
  const minutes = Math.round((time - now) / 60_000);
  return minutes <= 0 ? 'now' : minutes < 60 ? `in ${minutes} min` : minutes < 24 * 60 ? `in ${Math.round(minutes / 60)} h` : '';
}
export function MeetingCalendar({ onAccount, run, busy }: { onAccount: () => void; run: MeetingRun; busy: boolean }) {
  const { account, error } = useAccount();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  if (!account || !account.calendar.available && !account.user) return null;
  const events = account.calendar.enabled ? account.upcoming.filter(event => Date.parse(event.end.dateTime) > now).slice(0, 4) : [];
  const failed = error || account.calendar.error;
  const message = failed ? 'Calendar sync failed. You can still start a meeting here.' : (!account.user || !account.calendar.enabled ? 'Connect Google Calendar and LocalFlow offers to record when a meeting begins.' : account.calendar.status === 'syncing' ? 'Updating your calendar…' : '');
  if (!events.length && !message) return null;
  // Joining opens the call and asks whether to transcribe it; nothing is recorded before the answer.
  const join = async (eventId: string) => { const result = await run<{ url: string }>('join', { eventId }); if (result?.url) await window.localflow.openUrl(result.url); };
  return <section className="meetingUpcoming" aria-label="Upcoming meetings">
    {events.length ? <><h2>Upcoming</h2><ul>{events.map(event => { const start = Date.parse(event.start.dateTime), link = joinLink(event as Linked), soon = start - now < 15 * 60_000; return <li key={`${event.calendarId}:${event.id}`} data-now={start <= now}><time dateTime={event.start.dateTime}>{new Date(start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time><strong dir="auto">{event.summary || 'Meeting'}</strong><small>{until(start, now)}</small>
      {link && <button className={soon ? 'meetingPrimary meetingJoin' : 'meetingButton meetingJoin'} disabled={busy} aria-label={`Join ${event.summary || 'the meeting'}`} title="Open the call; LocalFlow asks whether to transcribe it" onClick={() => void join(`${event.calendarId || 'primary'}:${event.id}`)}><Video size={14} />Join</button>}</li>; })}</ul></>
      : <div className="calendarMessage"><CalendarDays size={16} /><div>{message}{failed && <details><summary>Technical details</summary>{failed}</details>}</div>{(failed || !account.user || !account.calendar.enabled) && <button className="meetingButton" onClick={onAccount}>{failed ? 'Check connection' : 'Connect'}</button>}</div>}
  </section>;
}
