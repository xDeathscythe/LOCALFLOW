import { useEffect, useState } from 'react';
import type { WorkspaceFeatures } from '../../../lib/features-workspace';
import { bytes, count, errorText, pageLink } from './data';
import { Dialog } from './parts';
import { PageViews } from './PageViews';
import { dateKey, showDay, showMoment } from '../../../lib/dates';

const time = (value?: string) => showMoment(value);
export function InfoDialog({ id, close, open }: { id: string; close: () => void; open: (id: string) => void }) {
  const [info, setInfo] = useState<ReturnType<WorkspaceFeatures['pageInfo']> | null>(null), [error, setError] = useState(''); useEffect(() => { void window.localflow.notesCall('pageInfo', { id }).then(setInfo).catch(failure => setError(errorText(failure))); }, [id]);
  const rows: [string, React.ReactNode][] = info ? [['Title', info.label], ['Place', info.path.length ? info.path.map(entry => entry.label).join(' / ') : 'Top level'], ['Created', time(info.createdAt)], ['Last edited', time(info.updatedAt)], ...(info.words !== undefined ? [['Words', info.words.toLocaleString()], ['Characters', info.characters!.toLocaleString()], ['Text size', bytes(info.bytes)]] as [string, string][] : []), ...(info.rows !== undefined ? [['Rows', info.rows.toLocaleString()]] as [string, string][] : []), ['Pages inside', info.subpages.toLocaleString()], ['Pages that link here', info.backlinks.toLocaleString()], ['Saved versions', info.versions.toLocaleString()], ['Opened', `${info.views.toLocaleString()} times${info.lastViewed ? `, last ${time(info.lastViewed)}` : ''}`], ...(info.sourceUrl ? [['Imported from', <a key="source" href={info.sourceUrl}>{info.sourceUrl}</a>]] as [string, React.ReactNode][] : []), ['Link', <code key="link">{pageLink(info.id)}</code>]] : [];
  return <Dialog label="Page information" close={close} wide>{error && <p role="alert">{error}</p>}<dl className="wsPageInfo">{rows.map(([label, value]) => <div key={label} style={{ display: 'contents' }}><dt>{label}</dt><dd dir="auto">{value}</dd></div>)}</dl>{info && <PageViews id={info.id}/>}{info && info.path.length > 0 && <div className="wsDialogActions"><button type="button" onClick={() => { close(); open(info.path.at(-1)!.id); }}>Go to the page above</button></div>}</Dialog>;
}
