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
// Scenes drawn by LocalFlow: layered shapes, no pictures from elsewhere.
const art: Record<string, string> = {
  harbor: 'radial-gradient(circle at 72% 58%,#ffe2a8 0 7%,transparent 7.5%),linear-gradient(#0000 62%,#1f3b57 62% 66%,#284c6b 66% 72%,#1b3149 72%),linear-gradient(#f6b38a,#e98473 45%,#b5607a 62%)',
  ridges: 'radial-gradient(120% 90% at 20% 130%,#2e3d4f 55%,transparent 55.5%),radial-gradient(110% 80% at 85% 125%,#46607a 55%,transparent 55.5%),radial-gradient(90% 70% at 50% 120%,#6d89a3 55%,transparent 55.5%),radial-gradient(circle at 78% 26%,#fff5d6 0 5%,transparent 5.5%),linear-gradient(#c8dcec,#eef3f6)',
  stars: 'radial-gradient(#fff 1px,transparent 1.6px) 0 0/53px 41px,radial-gradient(#ffffffaa 1px,transparent 1.5px) 17px 23px/71px 59px,radial-gradient(circle at 80% 30%,#f4f1e1 0 6%,#f4f1e133 6.5%,transparent 12%),linear-gradient(#0d1330,#25305e 70%,#3e3f72)',
  dunes: 'radial-gradient(140% 70% at 10% 120%,#b86b3c 55%,transparent 55.5%),radial-gradient(130% 70% at 90% 115%,#d48a4e 55%,transparent 55.5%),radial-gradient(150% 60% at 50% 105%,#e8b06e 55%,transparent 55.5%),radial-gradient(circle at 30% 30%,#fff1c4 0 8%,transparent 8.5%),linear-gradient(#f8dca8,#f2c48a)',
  forest: 'repeating-linear-gradient(90deg,transparent 0 3%,#1d3a2c 3% 3.6%,transparent 3.6% 7.5%),conic-gradient(from 150deg at 15% 55%,#24493a 0 60deg,transparent 0),conic-gradient(from 150deg at 45% 50%,#2d5a45 0 60deg,transparent 0),conic-gradient(from 150deg at 80% 58%,#24493a 0 60deg,transparent 0),linear-gradient(#cfe3d2,#8fb79c)',
  aurora: 'radial-gradient(60% 40% at 30% 40%,#4ee0b066,transparent 70%),radial-gradient(50% 35% at 65% 30%,#7b8cff55,transparent 70%),radial-gradient(70% 30% at 50% 55%,#38c79b44,transparent 70%),linear-gradient(#0000 78%,#0b1a24 78%),linear-gradient(#081523,#12324a)',
  skyline: 'linear-gradient(90deg,#0000 4%,#2b2f45 4% 11%,#0000 11% 14%,#353a55 14% 19%,#0000 19% 24%,#2b2f45 24% 33%,#0000 33% 37%,#3c4262 37% 42%,#0000 42% 50%,#2b2f45 50% 58%,#0000 58% 63%,#353a55 63% 70%,#0000 70% 76%,#2b2f45 76% 86%,#0000 86% 90%,#3c4262 90% 96%,#0000 96%) bottom/100% 46% no-repeat,linear-gradient(90deg,#0000 30%,#2b2f45 30% 36%,#0000 36% 64%,#353a55 64% 68%,#0000 68%) bottom/100% 72% no-repeat,linear-gradient(#f2a679,#c86f84 55%,#5b4a7d)',
  orbit: 'radial-gradient(circle at 30% 60%,#e7b36a 0 9%,transparent 9.5%),radial-gradient(ellipse 22% 5% at 30% 60%,transparent 60%,#e7d4a8aa 62% 70%,transparent 72%),radial-gradient(circle at 75% 30%,#8fb8e8 0 4%,transparent 4.5%),radial-gradient(#ffffff99 1px,transparent 1.5px) 0 0/47px 37px,linear-gradient(120deg,#0f1022,#272453 60%,#3d2a57)',
};
export const coverGallery = { Colors: Object.keys(colors).map(name => `color:${name}`), Gradients: Object.keys(gradients).map(name => `gradient:${name}`), Patterns: Object.keys(patterns).map(name => `pattern:${name}`), Art: Object.keys(art).map(name => `art:${name}`) };
export function coverStyle(cover?: string): CSSProperties | null {
  const [kind, name] = (cover || '').split(':'), background = kind === 'color' ? colors[name] : kind === 'gradient' ? gradients[name] : kind === 'pattern' ? patterns[name] : kind === 'art' ? art[name] : undefined;
  return background ? { background } : null;
}
export const coverImage = (cover?: string) => cover && !coverStyle(cover) && !/^(color|gradient|pattern|art):/.test(cover) ? assetUrl(cover) : undefined;
