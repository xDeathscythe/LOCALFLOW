import { useEffect, useState } from 'react';
import type { LiveCard } from '../../../lib/features-connect';
import './live-link.css';

const EVERY = 5 * 60_000;
const NAMES: Record<LiveCard['service'], string> = { github: 'GitHub', gitlab: 'GitLab', jira: 'Jira', linear: 'Linear', asana: 'Asana', trello: 'Trello', zendesk: 'Zendesk', salesforce: 'Salesforce', figma: 'Figma', dropbox: 'Dropbox', box: 'Box', confluence: 'Confluence', monday: 'monday.com', clickup: 'ClickUp', granola: 'Granola', slack: 'Slack', mail: 'Mail', zoom: 'Zoom' };
const checked = (card: LiveCard) => `${card.service === 'zoom' ? 'Read from the Zoom address' : `Live from ${NAMES[card.service] || card.service}, checked ${new Date(card.checkedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`}`;

/** The live state of a link to an issue, pull request, repository, task, card, ticket, file, record, page, meeting or
 *  Slack message, read through Settings → Connections. Nothing shows for other links or when no service is connected;
 *  the bookmark stays as it is. */
export function LiveLink({ url }: { url: string }) {
  const [card, setCard] = useState<LiveCard | null>(null), [problem, setProblem] = useState('');
  useEffect(() => {
    let live = true; setCard(null); setProblem('');
    const load = () => { if (document.hidden) return; window.localflow.notesCall('connectPreview', { url }).then(found => { if (live) { setCard(found); setProblem(''); } }, failure => { if (live) setProblem(failure instanceof Error ? failure.message : String(failure)); }); };
    load(); const timer = setInterval(load, EVERY), visible = () => { if (!document.hidden) load(); }; document.addEventListener('visibilitychange', visible);
    return () => { live = false; clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [url]);
  if (!card) return problem && !/unknown notes operation|not available/i.test(problem) ? <small className="noteLiveLink" data-problem title={problem}>Live state unavailable: {problem}</small> : null;
  return <span className="noteLiveLink" data-service={card.service} title={checked(card)}>
    {card.state && <span className="noteLiveState" data-tone={card.tone || 'gray'}>{card.state}</span>}
    {card.number && <b>{card.number}</b>}{(card.kind === 'message' || card.service === 'clickup') && <span className="noteLiveTitle" dir="auto">{card.title}</span>}
    {card.subtitle && <span dir="auto">{card.subtitle}</span>}{card.details.length > 0 && <span className="noteLiveDetails">{card.details.join(' · ')}</span>}
  </span>;
}

// Table cells: many links at once. One answer per address is shared for three minutes and at most three are asked
// at a time, so a long table never floods the host; addresses no connected service knows answer at once without a request.
const AGE = 3 * 60_000, cells = new Map<string, { at: number; card: Promise<LiveCard | null> }>(), waiting: (() => void)[] = []; let running = 0;
const slot = () => running < 3 ? (running++, Promise.resolve()) : new Promise<void>(resolve => waiting.push(() => { running++; resolve(); }));
const free = () => { running--; waiting.shift()?.(); };
function cellCard(url: string) {
  const known = cells.get(url); if (known && known.at > Date.now() - AGE) return known.card;
  const card = slot().then(() => window.localflow.notesCall('connectPreview', { url })).catch(() => null).finally(free);
  cells.set(url, { at: Date.now(), card }); if (cells.size > 2000) cells.delete(cells.keys().next().value!); return card;
}
/** The live state beside a web address in a database cell (prop.connected): a pull request, Figma file, Zendesk ticket… */
export function LiveState({ url }: { url: string }) {
  const [card, setCard] = useState<LiveCard | null>(null);
  useEffect(() => { let live = true; setCard(null); if (/^https?:\/\//i.test(url)) void cellCard(url).then(found => { if (live) setCard(found); }); return () => { live = false; }; }, [url]);
  if (!card?.state) return null;
  return <span className="noteLiveState dbLiveState" data-tone={card.tone || 'gray'} title={`${card.title}${card.number ? ` ${card.number}` : ''}${card.details.length ? ` · ${card.details.join(' · ')}` : ''}\n${checked(card)}`}>{card.number && card.kind !== 'meeting' ? `${card.number} ` : ''}{card.state}</span>;
}
