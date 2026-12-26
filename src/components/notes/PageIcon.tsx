import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Database, FileText, Folder } from 'lucide-react';
import { assetUrl } from '../../lib/asset-url';

// An icon is an emoji, an app icon written as "i:Rocket:blue", or a picture. Everything that shows a page uses this.
export type IconValue = { icon?: string; iconText?: string };
export const iconColors = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
let set: Record<string, LucideIcon> | null = null, pending: Promise<Record<string, LucideIcon>> | undefined;
export const loadIconSet = () => pending ||= import('./blocks/icon-set').then(module => set = module.icons as Record<string, LucideIcon>);
export const appIcon = (value?: string) => { const match = /^i:([A-Za-z0-9]{1,40})(?::([a-z]+))?$/.exec(value || ''); return match && { name: match[1], color: match[2] || 'gray' }; };

export function AppIcon({ name, color, size = 16 }: { name: string; color?: string; size?: number }) {
  const [icons, setIcons] = useState(set);
  useEffect(() => { let live = true; if (!icons) void loadIconSet().then(value => { if (live) setIcons(value); }); return () => { live = false; }; }, [icons]);
  const Icon = icons?.[name];
  return Icon ? <Icon size={size} data-icon-color={color} aria-hidden/> : <span aria-hidden style={{ display: 'inline-block', width: size, height: size }}/>;
}
export function PageIcon({ value, size = 16, kind }: { value?: IconValue | null; size?: number; /** shown when there is no icon */ kind?: 'note' | 'folder' | 'database' }) {
  const app = appIcon(value?.iconText);
  if (app) return <AppIcon name={app.name} color={app.color} size={size}/>;
  if (value?.iconText) return <span className="noteEmojiIcon" aria-hidden style={{ fontSize: Math.round(size * .92), width: size, height: size, lineHeight: `${size}px` }}>{value.iconText}</span>;
  if (value?.icon) return <img className="noteImageIcon" src={assetUrl(value.icon)} width={size} height={size} alt="" draggable={false}/>;
  if (!kind) return null;
  const Icon = kind === 'database' ? Database : kind === 'folder' ? Folder : FileText;
  return <Icon size={size} aria-hidden/>;
}
