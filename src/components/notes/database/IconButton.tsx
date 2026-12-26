// Chooses the icon of a view, a property, a form or a widget. The value is one string: an emoji, an app icon or a picture.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { IconPicker } from '../IconPicker';
import { anchorOf, Popover, type Anchor } from './ui';
import { CustomIcon } from './values';
export function IconButton({ label, icon, fallback, change, disabled, size = 16 }: { label: string; icon?: string; fallback: ReactNode; change: (icon?: string) => void; disabled?: boolean; size?: number }) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  return <><button type="button" className="dbIconButton" aria-label={label} title={label} disabled={disabled} onClick={event => setAnchor(anchorOf(event))}>{icon ? <CustomIcon icon={icon} size={size}/> : fallback}</button>
    {anchor && <Popover label={label} anchor={anchor} close={() => setAnchor(null)}><IconPicker value={icon ? /^(localflow-asset:|https?:)/.test(icon) ? { icon } : { iconText: icon } : undefined} close={() => setAnchor(null)} onChange={value => change(value.iconText || value.icon || undefined)}/></Popover>}</>;
}
