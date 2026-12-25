// The next calendar events for the menu of the menu bar or tray icon (src-tauri/src/shell.rs).
// Labels carry the weekday, so they stay right across midnight: "Thu 14:00 · Review".
function trayEvents(events = [], now = Date.now(), locale = undefined) {
  if (!Array.isArray(events)) return [];
  const time = new Intl.DateTimeFormat(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return events.flatMap(event => {
    const startMs = Date.parse(event?.start?.dateTime), endMs = Date.parse(event?.end?.dateTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= now || event.status === 'cancelled') return [];
    const title = String(event.summary || 'Scheduled meeting').replace(/\s+/g, ' ').trim().slice(0, 60);
    const video = event.hangoutLink || event.conferenceData?.entryPoints?.find(point => point?.entryPointType === 'video')?.uri;
    const url = [video, event.htmlLink].find(link => typeof link === 'string' && link.startsWith('https://')) || '';
    return [{ startMs, label: `${startMs <= now ? 'Now' : time.format(startMs)} · ${title}`, url, endMs }];
  }).sort((a, b) => a.startMs - b.startMs).slice(0, 6).map(({ startMs, ...event }) => event);
}
module.exports = { trayEvents };
