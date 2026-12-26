// Calendar labels are content. Only structured event fields decide whether to offer a meeting.
const https = value => { try { const url = new URL(String(value || '')); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; } };
/** The link that joins the call: the Meet link of the event or the video entry of its conference. */
export const joinLink = event => https(event.hangoutLink) || https(event.conferenceData?.entryPoints?.find(entry => entry.entryPointType === 'video')?.uri);
const person = value => String(value.displayName || value.email || '').trim().slice(0, 80);

export function meetingCalendarEvents(events = []) {
  return events.flatMap(event => {
    const startMs = Date.parse(event.start?.dateTime), endMs = Date.parse(event.end?.dateTime);
    const attendees = Array.isArray(event.attendees) ? event.attendees : [];
    if (!event.id || event.status === 'cancelled' || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || attendees.some(person => person.self && person.responseStatus === 'declined')) return [];
    const conferenceId = event.conferenceData?.conferenceId;
    if (!conferenceId && !event.hangoutLink && !attendees.some(person => !person.self && !person.resource && person.responseStatus !== 'declined')) return [];
    const others = [...new Set(attendees.filter(item => !item.self && !item.resource && item.responseStatus !== 'declined').map(person).filter(Boolean))].slice(0, 50);
    return [{ id:`${event.calendarId || 'primary'}:${event.id}`, calendarId:event.calendarId, title:event.summary || '', startMs, endMs, conferenceId,
      ...(others.length ? { attendees:others } : {}), ...(joinLink(event) ? { joinUrl:joinLink(event) } : {}), ...(event.recurringEventId ? { seriesId:`${event.calendarId || 'primary'}:${event.recurringEventId}` } : {}) }];
  });
}
