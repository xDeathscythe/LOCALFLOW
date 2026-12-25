import { lazy, Suspense, useState } from 'react';
import { ChartNoAxesColumn } from 'lucide-react';
import type { AiChart } from '../../lib/features-ai';
import { errorText, openPage } from './ai';

const Chart = lazy(() => import('../notes/database/Chart').then(module => ({ default: module.Chart })));
/** Charts of an answer, drawn like the chart views of databases. Each can become such a view. */
export function AnswerCharts({ charts }: { charts?: AiChart[] }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  if (!charts?.length) return null;
  const keep = async (chart: AiChart) => {
    setBusy(chart.id); setError('');
    try { const { databaseId, viewId } = await window.localflow.notesCall('aiChartSave', { chart }), { requestView } = await import('../notes/database/api'); requestView(databaseId, viewId); openPage(databaseId); }
    catch (failure) { setError(errorText(failure)); } finally { setBusy(''); }
  };
  return <div className="aiCharts">{charts.map(chart => <section key={chart.id} className="dbTheme" aria-label={`Chart: ${chart.title}`}><header><strong>{chart.title}</strong><button type="button" disabled={Boolean(busy)} title="Add this chart as a view of the database" onClick={() => void keep(chart)}><ChartNoAxesColumn size={13} />Keep as view</button></header><Suspense fallback={<p>Loading the chart…</p>}><Chart data={chart.data} settings={{ height: 'small', labels: true, ...chart.settings }} title={chart.title} database={{ properties: chart.properties }} /></Suspense></section>)}{error && <p role="alert">{error}</p>}</div>;
}
