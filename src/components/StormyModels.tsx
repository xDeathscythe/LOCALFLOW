import { useState } from 'react';
import { Check, ChevronDown, Image, RefreshCw } from 'lucide-react';
import type { NiwaModel, NiwaSettings, NiwaSnapshot } from '../lib/niwa';
import { below, moveFocus, Popover, type Anchor } from './notes/blocks/Popover';
import '../styles/stormy-models.css';

type Props = {
  snapshot: NiwaSnapshot;
  claude?: { selected: boolean; models: NiwaModel[] };
  disabled: boolean;
  connected: boolean;
  loading: boolean;
  refresh: () => void;
  configure: (patch: Partial<NiwaSettings>) => Promise<void>;
};

export function StormyModels({ snapshot, claude, disabled, connected, loading, refresh, configure }: Props) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const { settings, models } = snapshot;
  const selected = claude?.selected ? settings.claudeModel : settings.model;
  const current = (claude?.selected ? claude.models : models).find(item => item.model === selected);
  const effort = claude?.selected ? settings.claudeEffort : settings.effort;
  const automatic = !claude?.selected && settings.autoModel;
  const choose = (patch: Partial<NiwaSettings>) => { setAnchor(null); void configure(patch); };
  const row = (item: NiwaModel, provider: 'claude' | 'codex') => {
    const checked = !automatic && current === item;
    return <button key={item.model} role="menuitemradio" aria-checked={checked} disabled={disabled && provider === 'codex' && item.model !== settings.model}
      onClick={() => choose(provider === 'claude' ? { agent: provider, claudeModel: item.model } :
        { agent: provider, ...(disabled ? {} : { model: item.model }) })}>
      <span><strong>{item.displayName || item.model}</strong>{item.description && <small>{item.description}</small>}</span>
      {item.inputModalities?.includes('image') && <Image size={14} aria-label="Accepts images"/>}
      {checked && <Check size={16}/>}
    </button>;
  };
  return <div className="codingControls" aria-label="AI settings">
    <button className="stormyChoice" aria-label="Coding model" aria-haspopup="menu" aria-expanded={!!anchor}
      title={current?.description || 'Choose a model'} disabled={!claude && disabled}
      onClick={event => setAnchor(anchor ? null : below(event.currentTarget))}>
      <span>{current?.displayName || (loading ? 'Loading models…' : automatic ? 'Auto' : selected || 'Choose model')}</span>
      <ChevronDown size={13}/>
    </button>
    {anchor && <Popover anchor={anchor} role="menu" label="Choose a model" className="stormyModels" close={() => setAnchor(null)}>
      <div onKeyDown={moveFocus}>
        {models.length > 0 && <button role="menuitemradio" aria-checked={!!automatic} disabled={disabled} onClick={() => choose({ agent: 'codex', model: '' })}>
          <span><strong>Auto</strong><small>Use the recommended model available on this account.</small></span>
          {automatic && <Check size={16}/>}
        </button>}
        {models.map(item => row(item, 'codex'))}
        {claude?.models.map(item => row(item, 'claude'))}
        <button role="menuitem" disabled={loading || disabled} onClick={() => { setAnchor(null); refresh(); }}>
          <RefreshCw size={14}/>{connected ? 'Refresh models' : 'Connect Codex'}
        </button>
      </div>
    </Popover>}
    {current && current.supportedReasoningEfforts.length > 0 && <select className="reasoningSelect" value={effort}
      aria-label={claude?.selected ? 'Claude effort' : 'Reasoning effort'} disabled={disabled && !claude?.selected}
      title={current.supportedReasoningEfforts.find(item => item.reasoningEffort === effort)?.description || 'Reasoning effort'}
      onChange={event => void configure(claude?.selected ? { claudeEffort: event.target.value } : { effort: event.target.value })}>
      {current.supportedReasoningEfforts.map(item => <option key={item.reasoningEffort} value={item.reasoningEffort} title={item.description}>{item.reasoningEffort}</option>)}
    </select>}
    {!connected && !claude?.selected && <button className="connectModel" disabled={disabled} onClick={refresh}>Connect</button>}
  </div>;
}
