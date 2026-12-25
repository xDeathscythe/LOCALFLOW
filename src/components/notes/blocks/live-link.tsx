import { useEffect, useState } from 'react';
import type { LiveCard } from '../../../lib/features-connect';
import './live-link.css';

const EVERY = 5 * 60_000;
/** The live state of a link to an issue, pull request, repository or Slack message, read through Settings → Connections.
 *  Nothing shows for other links or when no service is connected; the bookmark stays as it is. */
export function LiveLink({ url }: { url: string }) {
  const [card, setCard] = useState<LiveCard | null>(null), [problem, setProblem] = useState('');
  useEffect(() => {
    let live = true; setCard(null); setProblem('');
    const load = () => { if (document.hidden) return; window.localflow.notesCall('connectPreview', { url }).then(found => { if (live) { setCard(found); setProblem(''); } }, failure => { if (live) setProblem(failure instanceof Error ? failure.message : String(failure)); }); };
    load(); const timer = setInterval(load, EVERY), visible = () => { if (!document.hidden) load(); }; document.addEventListener('visibilitychange', visible);
    return () => { live = false; clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [url]);
  if (!card) return problem && !/unknown notes operation|not available/i.test(problem) ? <small className="noteLiveLink" data-problem title={problem}>Live state unavailable: {problem}</small> : null;
  return <span className="noteLiveLink" data-service={card.service} title={`Live from ${card.service === 'github' ? 'GitHub' : card.service === 'gitlab' ? 'GitLab' : card.service[0].toUpperCase() + card.service.slice(1)}, checked ${new Date(card.checkedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`}>
    {card.state && <span className="noteLiveState" data-tone={card.tone || 'gray'}>{card.state}</span>}
    {card.number && <b>{card.number}</b>}{card.kind === 'message' && <span className="noteLiveTitle" dir="auto">{card.title}</span>}
    {card.subtitle && <span dir="auto">{card.subtitle}</span>}{card.details.length > 0 && <span className="noteLiveDetails">{card.details.join(' · ')}</span>}
  </span>;
}
