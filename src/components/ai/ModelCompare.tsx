import { useEffect, useState } from 'react';
import { Check, Star } from 'lucide-react';
import type { AiModel, ModelSpeed } from '../../lib/features-ai';
import { Popover, type Anchor } from '../notes/blocks/Popover';

const unknown = <span className="aiUnknown" title="The connected account does not report this">Unknown</span>;
const effortName = (value: string) => value[0].toUpperCase() + value.slice(1);
export function ModelCompare({ models, current, pinned, anchor, close, choose }: { models: AiModel[]; current: string; pinned: string[]; anchor: Anchor; close: () => void; choose: (model: string) => void }) {
  const [speeds, setSpeeds] = useState<ModelSpeed[]>([]);
  useEffect(() => { void window.localflow.notesCall('aiModelSpeeds').then(setSpeeds).catch(() => {}); }, []);
  const speed = (model: string) => {
    const sample = speeds.find(item => item.model === model);
    const show = (n: number) => n < 0.01 ? '<0.01' : n.toFixed(2);
    return sample ? <>{show(sample.first)} s to first words<br />{show(sample.rate)} words/s<small>{sample.count} {sample.count === 1 ? 'answer' : 'answers'}</small></> : unknown;
  };
  return <Popover anchor={anchor} close={close} label="Compare models" className="aiModelCompare"><div>
    <table><caption>Models on your account</caption>
      <thead><tr><th scope="col">Model</th><th scope="col">Description</th><th scope="col">Effort</th><th scope="col">Pictures</th><th scope="col">Speed here</th><th scope="col">Intelligence</th><th scope="col">Cost</th></tr></thead>
      <tbody>{models.map(item => <tr key={item.model} aria-current={item.model === current || undefined}>
        <th scope="row"><button type="button" title="Use this model" onClick={() => { choose(item.model); close(); }}>{item.model === current && <Check size={12}/>}{pinned.includes(item.model) && <Star size={11} fill="currentColor" aria-label="Pinned"/>}<span>{item.label}</span></button>{item.isDefault && <small>Default</small>}</th>
        <td>{item.description || unknown}</td>
        <td>{item.efforts.length ? <>{item.efforts.map(effortName).join(', ')}{item.defaultEffort && <small>Default: {effortName(item.defaultEffort)}</small>}</> : unknown}</td>
        <td>{item.images ? 'Reads pictures' : 'Text only'}</td>
        <td>{speed(item.model)}</td><td>{unknown}</td><td>{unknown}</td>
      </tr>)}</tbody>
    </table>
    <p>“Auto” lets the account choose. Speed uses completed Notes answers on this computer. It shows the average wait for the first words and total words divided by total time, including waits. The account reports neither intelligence nor cost.</p>
  </div></Popover>;
}
