// Addresses that can be shown inside a page. The hosts are listed in src/lib/embed-hosts.json; the content security
// policy in src-tauri/tauri.conf.json and the navigation rule in src-tauri/src/embeds.rs allow exactly these.
import hosts from '../../../lib/embed-hosts.json';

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
export const embedProviders = [...new Set(rules.map(rule => rule[0]))].sort();
