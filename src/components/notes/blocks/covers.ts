import type { CSSProperties } from 'react';
import { assetUrl } from '../../../lib/asset-url';

// Covers drawn in CSS: no files, sharp at every width, the same on every computer.
const colors: Record<string, string> = { slate: '#5b6472', sand: '#c9b18a', clay: '#b9775a', amber: '#d8a144', moss: '#75895a', pine: '#3e6d5c', sea: '#3f7f96', sky: '#7ba7cf', violet: '#7d70b5', rose: '#c0748f', brick: '#a8514a', ink: '#23262e' };
const gradients: Record<string, string> = {
  dusk: 'linear-gradient(115deg,#2b2f55,#8a5a83 55%,#e5a07a)', dawn: 'linear-gradient(110deg,#f3c9a4,#e59a94 50%,#9c86bd)', lagoon: 'linear-gradient(120deg,#0f4c5c,#2f8f9d 55%,#a3d9c9)', meadow: 'linear-gradient(120deg,#355e3b,#86a867 60%,#e6d99a)',
  ember: 'linear-gradient(115deg,#2a1a1f,#93343a 55%,#efa34f)', frost: 'linear-gradient(120deg,#dfe9f2,#a9c3dd 55%,#7488b5)', plum: 'linear-gradient(120deg,#2d1b3d,#76407c 55%,#cf8aa9)', graphite: 'linear-gradient(120deg,#17191d,#454b55 60%,#8a929c)',
  halo: 'radial-gradient(circle at 25% 20%,#f1c987 0,transparent 45%),radial-gradient(circle at 80% 70%,#6e8ed6 0,transparent 50%),#4a4166', tide: 'radial-gradient(circle at 80% 10%,#8fd3c7 0,transparent 45%),radial-gradient(circle at 10% 90%,#31659c 0,transparent 55%),#234a63',
};
const patterns: Record<string, string> = {
  lines: 'repeating-linear-gradient(115deg,#ffffff14 0 2px,transparent 2px 26px),linear-gradient(120deg,#29435c,#5c8a9a)', grid: 'linear-gradient(#ffffff17 1px,transparent 1px) 0 0/32px 32px,linear-gradient(90deg,#ffffff17 1px,transparent 1px) 0 0/32px 32px,#33413b',
  dots: 'radial-gradient(#ffffff40 1.5px,transparent 2px) 0 0/22px 22px,linear-gradient(120deg,#6b3f55,#b7776a)', waves: 'repeating-radial-gradient(circle at 50% 160%,#ffffff1c 0 3px,transparent 3px 30px),linear-gradient(110deg,#28305a,#53719c)',
  hills: 'radial-gradient(60% 80% at 15% 115%,#2f4a3c 60%,transparent 61%),radial-gradient(70% 90% at 75% 125%,#456b50 60%,transparent 61%),linear-gradient(#f0cfa0,#d99c85)', steps: 'linear-gradient(135deg,transparent 50%,#0000001f 50%) 0 0/44px 44px,linear-gradient(110deg,#c58b52,#8d5548)',
};
export const coverGallery = { Colors: Object.keys(colors).map(name => `color:${name}`), Gradients: Object.keys(gradients).map(name => `gradient:${name}`), Patterns: Object.keys(patterns).map(name => `pattern:${name}`) };
export function coverStyle(cover?: string): CSSProperties | null {
  const [kind, name] = (cover || '').split(':'), background = kind === 'color' ? colors[name] : kind === 'gradient' ? gradients[name] : kind === 'pattern' ? patterns[name] : undefined;
  return background ? { background } : null;
}
export const coverImage = (cover?: string) => cover && !coverStyle(cover) && !/^(color|gradient|pattern):/.test(cover) ? assetUrl(cover) : undefined;
