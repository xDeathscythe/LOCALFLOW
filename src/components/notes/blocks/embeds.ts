// Addresses that can be shown inside a page. The providers below are listed in src/lib/embed-hosts.json and always
// allowed by the navigation rule in src-tauri/src/embeds.rs. Any other page is asked about first: the host reads its
// answer headers and oEmbed address (host/notes/embed-check.cjs) and the shell allows the frame after a yes.
import hosts from '../../../lib/embed-hosts.json';
import type { EmbedCheck } from '../../../lib/features-editor';

export type Embed = { src: string; provider: string; /** width / height */ ratio?: number; height?: number };
const id = '([\\w-]+)';
type Rule = [string, RegExp, (match: RegExpExecArray, url: URL) => string, Partial<Embed>?];
const seconds = (value: string) => { const match = /^(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?$/.exec(value); return match ? Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0) : 0; };
const video = { ratio: 16 / 9 };
const rules: Rule[] = [
  ['YouTube', new RegExp(`^(?:(?:www|m|music)\\.)?(?:youtube\\.com|youtube-nocookie\\.com)/(?:watch|embed/${id}|shorts/${id}|live/${id})`), (match, url) => { const video = match[1] || match[2] || match[3] || url.searchParams.get('v'); const start = seconds(url.searchParams.get('t') || url.searchParams.get('start') || ''); return video && /^[\w-]{6,20}$/.test(video) ? `https://www.youtube-nocookie.com/embed/${video}${start ? `?start=${start}` : ''}` : ''; }, video],
  ['YouTube', new RegExp(`^youtu\\.be/${id}`), (match, url) => { const start = seconds(url.searchParams.get('t') || ''); return `https://www.youtube-nocookie.com/embed/${match[1]}${start ? `?start=${start}` : ''}`; }, video],
  ['Vimeo', /^(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+))?/, match => `https://player.vimeo.com/video/${match[1]}${match[2] ? `?h=${match[2]}` : ''}`, video],
  ['Loom', new RegExp(`^(?:www\\.)?loom\\.com/(?:share|embed)/${id}`), match => `https://www.loom.com/embed/${match[1]}`, video],
  ['Dailymotion', /^(?:www\.)?(?:dailymotion\.com\/(?:embed\/)?video|dai\.ly)\/(\w+)/, match => `https://www.dailymotion.com/embed/video/${match[1]}`, video],
  ['TED', new RegExp(`^(?:www\\.|embed\\.)?ted\\.com/talks/${id}`), match => `https://embed.ted.com/talks/${match[1]}`, video],
  ['Spotify', /^open\.spotify\.com\/(?:intl-\w+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/(\w+)/, match => `https://open.spotify.com/embed/${match[1]}/${match[2]}`, { height: 352 }],
  ['SoundCloud', /^(?:(?:www|m)\.)?soundcloud\.com\/[\w-]+(?:\/[\w-]+)*/, match => `https://w.soundcloud.com/player/?url=${encodeURIComponent('https://' + match[0].replace(/^(www|m)\./, ''))}`, { height: 166 }],
  ['Apple Music', /^music\.apple\.com\/(.+)/, (match, url) => `https://embed.music.apple.com/${match[1]}${url.search}`, { height: 450 }],
  ['Apple Podcasts', /^podcasts\.apple\.com\/(.+)/, (match, url) => `https://embed.podcasts.apple.com/${match[1]}${url.search}`, { height: 450 }],
  ['Figma', /^(?:www\.|embed\.)?figma\.com\/(?:file|design|proto|board|slides|deck)\/.+/, (_match, url) => `https://www.figma.com/embed?embed_host=localflow&url=${encodeURIComponent(url.href)}`, { height: 480 }],
  ['Miro', /^miro\.com\/app\/(?:board|live-embed)\/([\w=-]+)/, match => `https://miro.com/app/live-embed/${match[1]}/?autoplay=true`, { height: 480 }],
  ['Whimsical', /^whimsical\.com\/(?:embed\/)?(?:[\w-]+-)?([A-Za-z0-9]{16,})/, match => `https://whimsical.com/embed/${match[1]}`, { height: 480 }],
  ['Excalidraw', /^excalidraw\.com/, (_match, url) => url.href, { height: 480 }],
  ['Canva', /^(?:www\.)?canva\.com\/design\/([\w-]+)\/([\w-]+)/, match => `https://www.canva.com/design/${match[1]}/${match[2]}/view?embed`, video],
  ['Tableau', /^public\.tableau\.com\/(?:views|app\/profile\/[^/]+\/viz)\/([\w%.-]+)\/([\w%.-]+)/, match => `https://public.tableau.com/views/${match[1]}/${match[2]}?:embed=y&:showVizHome=no`, { height: 560 }],
  ['CodePen', new RegExp(`^codepen\\.io/${id}/(?:pen|embed|full|details)/(?:preview/)?${id}`), match => `https://codepen.io/${match[1]}/embed/${match[2]}?default-tab=result`, { height: 400 }],
  ['CodeSandbox', new RegExp(`^codesandbox\\.io/(?:s|embed|p/sandbox)/${id}`), match => `https://codesandbox.io/embed/${match[1]}`, { height: 500 }],
  ['StackBlitz', new RegExp(`^stackblitz\\.com/edit/${id}`), match => `https://stackblitz.com/edit/${match[1]}?embed=1`, { height: 500 }],
  ['Replit', new RegExp(`^replit\\.com/@${id}/${id}`), match => `https://replit.com/@${match[1]}/${match[2]}?embed=true`, { height: 500 }],
  ['Deepnote', /^(?:embed\.)?deepnote\.com\/(?:app\/)?.+/, match => `https://embed.deepnote.com/${match[0].replace(/^(embed\.)?deepnote\.com\//, '')}`, { height: 480 }],
  ['Google Docs', new RegExp(`^docs\\.google\\.com/(document|spreadsheets|presentation)/d/(e/)?${id}`), match => match[2] ? `https://docs.google.com/${match[1]}/d/e/${match[3]}/${match[1] === 'spreadsheets' ? 'pubhtml?widget=true' : match[1] === 'presentation' ? 'embed' : 'pub?embedded=true'}` : `https://docs.google.com/${match[1]}/d/${match[3]}/preview`, { height: 560 }],
  ['Google Forms', new RegExp(`^docs\\.google\\.com/forms/d/(e/)?${id}`), match => `https://docs.google.com/forms/d/${match[1] || ''}${match[2]}/viewform?embedded=true`, { height: 640 }],
  ['Google Drive', new RegExp(`^drive\\.google\\.com/(?:file/d/${id}|open)`), (match, url) => { const file = match[1] || url.searchParams.get('id'); return file ? `https://drive.google.com/file/d/${encodeURIComponent(file)}/preview` : ''; }, { height: 480 }],
  ['Google Calendar', /^calendar\.google\.com\/calendar\/(?:u\/\d+\/)?embed/, (_match, url) => url.href, { height: 560 }],
  ['Google Maps', /^(?:www\.)?google\.\w+(?:\.\w+)?\/maps\/embed/, (_match, url) => `https://www.google.com/maps/embed${url.search}`, { height: 420 }],
  ['Google Maps', /^(?:(?:www\.)?google\.\w+(?:\.\w+)?\/maps|maps\.google\.\w+(?:\.\w+)?)(?:\/(?:place|search)\/([^/@]+))?/, (match, url) => { const at = /@(-?[\d.]+),(-?[\d.]+)/.exec(url.href), query = match[1] ? decodeURIComponent(match[1].replace(/\+/g, ' ')) : url.searchParams.get('q') || (at ? `${at[1]},${at[2]}` : ''); return query ? `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed` : ''; }, { height: 420 }],
  ['OpenStreetMap', /^(?:www\.)?openstreetmap\.org\/export\/embed/, (_match, url) => `https://www.openstreetmap.org/export/embed.html${url.search}`, { height: 420 }],
  ['Typeform', new RegExp(`^[\\w-]+\\.typeform\\.com/to/${id}`), match => `https://form.typeform.com/to/${match[1]}`, { height: 500 }],
  ['Airtable', /^airtable\.com\/(?:embed\/)?((?:app\w+\/)?shr\w+(?:\/\w+)*)/, match => `https://airtable.com/embed/${match[1]}`, { height: 533 }],
  ['X', /^(?:www\.|mobile\.)?(?:twitter|x)\.com\/\w+\/status\/(\d+)/, match => `https://platform.twitter.com/embed/Tweet.html?id=${match[1]}`, { height: 480 }],
  ['TikTok', /^(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/(\d+)/, match => `https://www.tiktok.com/embed/v2/${match[1]}`, { height: 740 }],
  ['GIPHY', /^(?:www\.)?giphy\.com\/(?:gifs|embed)\/(?:[\w-]+-)?(\w+)/, match => `https://giphy.com/embed/${match[1]}`, { height: 360 }],
];
/** Null when the address cannot be shown inside a page; a bookmark fits then. */
export function embedFor(value: string): Embed | null {
  // Sites hand out <iframe> code as well.
  const text = /<iframe[^>]+src=["']([^"']+)["']/i.exec(value)?.[1].replaceAll('&amp;', '&') || value.trim(); let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  for (const [provider, pattern, build, size] of rules) { const match = pattern.exec(url.host + url.pathname); if (!match) continue; const src = build(match, url); if (src && hosts.includes(new URL(src).host)) return { src, provider, ...size }; }
  return null;
}
/** Providers without a fixed frame address: their pages are checked like any other (see pageEmbed). */
const checked: [string, RegExp][] = [
  ['GitHub Gist', /^gist\.github\.com\/(?:[\w-]+\/)?[0-9a-f]{20,40}/i], ['Framer', /^(?:[\w-]+\.framer\.(?:website|app|ai|media)|framer\.com\/(?:projects|share|embed))\//],
  ['Abstract', /^(?:share|app)\.goabstract\.com\//], ['Sketch', /^(?:www\.)?sketch\.com\/(?:s|embed)\//], ['Hex', /^app\.hex\.tech\//], ['Slideshare', /^(?:www\.)?slideshare\.net\/.+/],
  ['InVision', /^(?:[\w-]+\.)?(?:invisionapp\.com|invis\.io)\//],
];
/** Services that are gone: their links cannot be shown any more. */
const closed: Record<string, string> = { InVision: 'InVision closed its service at the end of 2024; its links no longer open.' };
export type PageEmbed = { url: string; provider: string; closed?: string };
/** Any web page that is not one of the providers above. Whether it may be framed is decided by the host. */
export function pageEmbed(value: string): PageEmbed | null {
  if (embedFor(value)) return null; let url: URL; try { url = new URL(value.trim()); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
  const provider = checked.find(([, pattern]) => pattern.test(url.host + url.pathname))?.[0] || url.hostname.replace(/^www\./, '');
  return { url: url.href, provider, ...(closed[provider] ? { closed: closed[provider] } : {}) };
}
const checks = new Map<string, Promise<EmbedCheck>>();
/** The host's answer for a page, asked once per address while the app runs. */
export function checkEmbed(url: string, force = false): Promise<EmbedCheck> {
  const key = `${force}\n${url}`; let known = checks.get(key);
  if (!known) { known = window.localflow.notesCall('embedCheck', { url, parent: location.origin, force }).catch(failure => ({ frame: false, reason: failure instanceof Error ? failure.message : String(failure), retry: true })); checks.set(key, known); void known.then(result => { if (!result.frame && result.retry) checks.delete(key); }); }
  return known;
}
export const embedProviders = [...new Set([...rules.map(rule => rule[0]), ...checked.map(rule => rule[0]).filter(name => !closed[name])])].sort();
