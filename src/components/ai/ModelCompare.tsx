// What is known about each model of the connected account, side by side. The account reports a description, the
// effort levels with the default one and whether a model reads pictures; it reports nothing about speed, intelligence
// or cost, so those columns say "Unknown" instead of guessing.
import { Check, Star } from 'lucide-react';
import type { AiModel } from '../../lib/features-ai';
import { Popover, type Anchor } from '../notes/blocks/Popover';

const unknown = <span className="aiUnknown" title="The connected account does not report this">Unknown</span>;
const effortName = (value: string) => value[0].toUpperCase() + value.slice(1);
export function ModelCompare({ models, current, pinned, anchor, close, choose }: { models: AiModel[]; current: string; pinned: string[]; anchor: Anchor; close: () => void; choose: (model: string) => void }) {
  return <Popover anchor={anchor} close={close} label="Compare models" className="aiModelCompare"><div>
    <table><caption>What the connected account says about its models</caption>
      <thead><tr><th scope="col">Model</th><th scope="col">Description</th><th scope="col">Effort</th><th scope="col">Pictures</th><th scope="col">Speed</th><th scope="col">Intelligence</th><th scope="col">Cost</th></tr></thead>
      <tbody>{models.map(item => <tr key={item.model} aria-current={item.model === current || undefined}>
        <th scope="row"><button type="button" title="Use this model" onClick={() => { choose(item.model); close(); }}>{item.model === current && <Check size={12}/>}{pinned.includes(item.model) && <Star size={11} fill="currentColor" aria-label="Pinned"/>}<span>{item.label}</span></button>{item.isDefault && <small>Default</small>}</th>
        <td>{item.description || unknown}</td>
        <td>{item.efforts.length ? <>{item.efforts.map(effortName).join(', ')}{item.defaultEffort && <small>Default: {effortName(item.defaultEffort)}</small>}</> : unknown}</td>
        <td>{item.images ? 'Reads pictures' : 'Text only'}</td>
        <td>{unknown}</td><td>{unknown}</td><td>{unknown}</td>
      </tr>)}</tbody>
    </table>
    <p>“Auto” lets the account choose. Speed, intelligence and cost are not reported by the account, so LocalFlow does not guess them.</p>
  </div></Popover>;
}
