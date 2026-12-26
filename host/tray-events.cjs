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
    const at = time.format(startMs);
    return [{ startMs, label: `${startMs <= now ? 'Now' : at} · ${title}`, url, endMs, title, at, video: typeof video === 'string' && video.startsWith('https://') ? video : '' }];
  }).sort((a, b) => a.startMs - b.startMs).slice(0, 6);
}
/** The call to join with the shortcut: the one running now (the latest that started), else the next one today. */
function callToJoin(events = [], now = Date.now()) {
  const calls = trayEvents(events, now).filter(event => event.video), running = calls.filter(event => event.startMs <= now).at(-1);
  return running || calls.find(event => event.startMs - now <= 12 * 3_600_000) || null;
}
module.exports = { trayEvents, callToJoin };
