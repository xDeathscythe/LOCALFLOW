// The picture of the assistant (ai.personalize): an emoji, an app icon or an uploaded picture, shown with its answers.
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { IconPicker } from '../notes/IconPicker';
import { PageIcon } from '../notes/PageIcon';
import { iconOf, iconText } from '../notes/blocks/bridge';
import { below, Popover, type Anchor } from '../notes/blocks/Popover';

export const AssistantFace = ({ icon, size = 16 }: { icon?: string; size?: number }) => icon && icon !== 'none' ? <span className="aiFace" aria-hidden="true"><PageIcon value={iconOf(icon)} size={size} /></span> : <span className="aiFace" aria-hidden="true"><Sparkles size={size * .8} /></span>;

/** "Name and picture" line of the AI settings. */
export function FaceSetting({ value, save }: { value: string; save: (icon: string) => void }) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  return <div className="settingField"><span>Picture of the assistant<small>Shown with its answers</small></span>
    <span className="aiFaceTools"><button type="button" aria-label="Choose a picture for the assistant" onClick={event => setAnchor(below(event.currentTarget))}><AssistantFace icon={value} size={18} /></button>{value && <button type="button" onClick={() => save('')}>Remove</button>}</span>
    {anchor && <Popover anchor={anchor} close={() => setAnchor(null)} label="Picture of the assistant"><IconPicker value={iconOf(value)} onChange={next => { const text = iconText(next); save(text === 'none' ? '' : text); setAnchor(null); }} close={() => setAnchor(null)} /></Popover>}
  </div>;
}
