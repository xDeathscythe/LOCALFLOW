import { useEffect, useState } from 'react';
import type { PageAnalytics } from '../../../lib/features-tabs';
import { errorText } from './data';
import '../tabs.css';

const spans = [7, 30, 90, 365] as const;
/** How often the page was opened per day, and by whom, on this computer. */
export function PageViews({ id }: { id: string }) {
  const [days, setDays] = useState<number>(30), [value, setValue] = useState<PageAnalytics | null>(null), [error, setError] = useState(''), [hover, setHover] = useState(-1);
  useEffect(() => { let live = true; void window.localflow.notesCall('pageAnalytics', { id, days }).then(result => { if (live) setValue(result); }).catch(failure => { if (live) setError(errorText(failure)); }); return () => { live = false; }; }, [id, days]);
  if (error) return <p role="alert">{error}</p>; if (!value) return null;
  const top = Math.max(1, ...value.days.map(entry => entry.count)), shown = hover >= 0 ? value.days[hover] : null, label = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return <section className="notePageViews" aria-label="Page views">
    <header><h4>Views</h4><select aria-label="Period" value={days} onChange={event => setDays(Number(event.target.value))}>{spans.map(span => <option key={span} value={span}>{span === 365 ? 'Last year' : `Last ${span} days`}</option>)}</select></header>
    <p className="notePageViewsSum"><strong>{value.inRange.toLocaleString()}</strong> {value.inRange === 1 ? 'view' : 'views'} on {value.activeDays} {value.activeDays === 1 ? 'day' : 'days'}{shown ? <span> · {label(shown.day)}: {shown.count}</span> : null}</p>
    <div className="notePageViewsChart" role="img" aria-label={`Views per day: ${value.days.filter(entry => entry.count).map(entry => `${label(entry.day)} ${entry.count}`).join(', ') || 'none'}`} onPointerLeave={() => setHover(-1)}>
      {value.days.map((entry, at) => <span key={entry.day} data-empty={!entry.count || undefined} data-hover={at === hover || undefined} style={{ height: `${Math.max(entry.count ? 8 : 2, entry.count / top * 100)}%` }} onPointerEnter={() => setHover(at)}/>)}</div>
    <div className="notePageViewsAxis"><span>{label(value.days[0].day)}</span><span>Today</span></div>
    {value.viewers.length > 0 && <><h4>Viewers</h4><ul className="notePageViewers">{value.viewers.map(viewer => <li key={viewer.name}><span dir="auto">{viewer.name || 'You (no name set)'}</span><small>{viewer.count.toLocaleString()} {viewer.count === 1 ? 'view' : 'views'} · last {new Date(viewer.last).toLocaleString()}</small></li>)}</ul></>}
    <p className="notePageViewsNote">Counted on this computer{value.since ? ` since ${label(value.since)}` : ''}. All time: {value.total.toLocaleString()}.</p>
  </section>;
}
