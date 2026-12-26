// Title, description and pictures of a web page for bookmarks and link mentions, and saving a note file elsewhere.
// Only an address the user pasted or typed is fetched; pictures are stored with the notes, so a bookmark works offline.
const { copyFile, stat } = require('node:fs/promises');
const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const { isIP } = require('node:net');
const { isPrivateAddress } = require('./network-address.cjs');
const { basename, extname, join } = require('node:path');
const { resolveAsset } = require('./asset-path.cjs');

const LIMIT = 2_000_000, IMAGE = 8_000_000, WAIT = 9000;
const agent = 'Mozilla/5.0 (compatible; LinkPreview/1.0)';
const images = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };

const localAddress = isPrivateAddress;
// A pasted link must not reach a router, a device or another program on this network.
async function publicUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Use a web address that starts with http or https.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (process.env.LOCALFLOW_LINK_PREVIEW_TEST === '1') return url;
  if (isIP(host) && localAddress(host)) throw new Error(PRIVATE);
  return url;
}
const PRIVATE = 'Addresses inside this network have no preview.';
// Names are checked when the connection is made, so that a name cannot answer with a public address first and with a
// private one for the request itself.
function checkedLookup(host, options, callback) {
  dns.lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || (process.env.LOCALFLOW_LINK_PREVIEW_TEST !== '1' && addresses.some(({ address }) => localAddress(address)))) return callback(Object.assign(new Error(PRIVATE), { code: 'EPRIVATE' }));
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}
function request(url, accept, extra = {}) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http, call = client.get(url, { lookup: checkedLookup, signal: AbortSignal.timeout(WAIT), headers: { 'User-Agent': agent, ...extra, Accept: accept, 'Accept-Language': 'en,*;q=0.5', 'Accept-Encoding': 'identity' } }, resolve);
    call.on('error', error => reject(error.code === 'EPRIVATE' ? new Error(PRIVATE) : error));
  });
}
const retry = new Map();
async function get(value, accept, limit, extra) {
  let url = await publicUrl(value);
  for (let hop = 0; hop < 6; hop++) {
    if (retry.get(url.origin) > Date.now()) throw new Error('The site asks to wait before the next preview.');
    const response = await request(url, accept, extra), status = response.statusCode, kind = String(response.headers['content-type'] || '');
    const next = status >= 300 && status < 400 && response.headers.location;
    if (next) { response.destroy(); url = await publicUrl(new URL(next, url).href); continue; }
    if (status < 200 || status >= 300) {
      response.destroy();
      const after = response.headers['retry-after'];
      const until = Number.isFinite(Number(after)) ? Date.now() + Number(after) * 1000 : Date.parse(after);
      if (until > Date.now()) retry.set(url.origin, until);
      throw Object.assign(new Error(`The page answered with ${status}.`), { status });
    }
    const chunks = []; let size = 0;
    for await (const chunk of response) { chunks.push(chunk); size += chunk.length; if (size > limit) break; }
    response.destroy();
    return { url, status, headers: response.headers, type: kind.split(';')[0].trim().toLowerCase(), charset: /charset=["']?([\w-]+)/i.exec(kind)?.[1], data: Buffer.concat(chunks), complete: size <= limit };
  }
  throw new Error('This address redirects too often.');
}
const clean = (value, limit) => value ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';

function describe(html, base) {
  const { parseHTML } = require('linkedom'), { document } = parseHTML(html);
  const meta = (...names) => { for (const name of names) for (const element of document.querySelectorAll('meta')) if ((element.getAttribute('property') || element.getAttribute('name') || '').toLowerCase() === name && element.getAttribute('content')) return element.getAttribute('content'); return ''; };
  const absolute = value => { try { const url = new URL(value, base); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
  const icon = [...document.querySelectorAll('link[rel]')].filter(link => /(^|\s)(icon|apple-touch-icon)(\s|$)/i.test(link.getAttribute('rel')) && link.getAttribute('href')).sort((a, b) => Number(/apple/.test(b.getAttribute('rel'))) - Number(/apple/.test(a.getAttribute('rel'))))[0];
  return {
    title: clean(meta('og:title', 'twitter:title') || document.querySelector('title')?.textContent, 300), description: clean(meta('og:description', 'twitter:description', 'description'), 600),
    site: clean(meta('og:site_name', 'application-name'), 100), image: absolute(meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src') || 'invalid:'), icon: absolute(icon?.getAttribute('href') || '/favicon.ico'),
  };
}

const googleKind = url => ({ document: 'Google Docs document', spreadsheets: 'Google Sheets spreadsheet', presentation: 'Google Slides presentation', forms: 'Google Form', file: 'Google Drive file', drive: 'Google Drive folder' })[/^\/(document|spreadsheets|presentation|forms|file|drive)\//.exec(url.pathname)?.[1]] || 'Google file';
/** Public oEmbed addresses that need no key, for sites whose pages do not name one. */
const oembedEndpoints = [[/^(?:www\.)?figma\.com\/(?:file|design|proto|board|slides)\//, 'https://www.figma.com/api/oembed?url='], [/^(?:www\.)?slideshare\.net\//, 'https://www.slideshare.net/api/oembed/2?format=json&url=']];
/** Title, author, provider and picture from the page's oEmbed address (discovery link or a known one), when it has one. */
async function oembed(html, base, original, fetch = get) {
  const { parseHTML } = require('linkedom'), { document } = parseHTML(html), link = [...document.querySelectorAll('link[rel~="alternate"][href]')].find(element => /json\+oembed/i.test(element.getAttribute('type') || ''));
  const known = oembedEndpoints.find(([pattern]) => pattern.test(original.host + original.pathname)), address = link ? new URL(link.getAttribute('href'), base).href : known ? known[1] + encodeURIComponent(original.href) : '';
  if (!address || !/^https?:/.test(address)) return null;
  const answer = await fetch(address, 'application/json', 300_000), info = JSON.parse(answer.data.toString('utf8')), text = value => typeof value === 'string' ? clean(value, 300) : '';
  return { title: text(info.title), author: text(info.author_name), site: text(info.provider_name), image: /^https?:\/\//.test(info.thumbnail_url || '') ? info.thumbnail_url : '' };
}
/** Fetches a public address with the checks of a preview: no private network, a size limit, few redirects. */
exports.fetchPublic = get;
// Only an explicit bookmark/mention lookup may fetch public metadata. Viewing a database makes no public requests.
const providers = [
  [/(^|\.)(1drv\.ms|onedrive\.live\.com|onedrive\.com|[^.]+-my\.sharepoint\.com)$/, 'OneDrive'],
  [/(^|\.)sharepoint\.com$/, 'SharePoint'], [/(^|\.)pitch\.com$/, 'Pitch'],
  [/(^|\.)amplitude\.com$/, 'Amplitude'], [/(^|\.)hex\.tech$/, 'Hex'],
  [/(^|\.)grid\.is$/, 'GRID'], [/(^|\.)(lucid\.app|lucidchart\.com|lucidspark\.com)$/, 'Lucid'],
  [/(^|\.)whimsical\.com$/, 'Whimsical'],
];
exports.createLinkPreview = context => {
  const { directory, native, previewFetch = get } = context;
  const root = join(directory, 'notes');
  const keep = async (value, name) => {
    if (!value) return undefined;
    try {
      const { type, data, complete } = await previewFetch(value, 'image/*', IMAGE);
      if (!images[type] || !complete || !data.length) return undefined;
      return (await (await import('./uploads.mjs')).storeUploads(root, [{ name: `${name}.${images[type]}`, data: new Uint8Array(data) }]))[0].url;
    } catch { return undefined; } // A missing picture never blocks the bookmark.
  };
  return {
    async linkPreview({ url }) {
      const original = await publicUrl(url);
      if (original.hostname === 'app.clickup.com' && original.pathname.startsWith('/t/')) {
        const card = await context.host?.connectPreview?.({ url });
        return { url, title: card?.title || 'ClickUp task', site: 'ClickUp', description: card ? [card.state, card.subtitle, ...card.details].filter(Boolean).join(' · ') : 'Connect ClickUp in Settings to preview this task.' };
      }
      const site = providers.find(([pattern]) => pattern.test(original.hostname))?.[1];
      const unavailable = () => ({ url, title: site, site, description: `This ${site} page is private or has no public preview. Open it in a browser where you’re signed in.` });
      let page;
      try { page = await previewFetch(url, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', LIMIT); }
      catch (error) { if (site && [401, 403, 404].includes(error.status)) return unavailable(); throw error; }
      const address = page.url.href;
      if (site && (/^(login|accounts|auth)\./.test(page.url.hostname) || /\/(login|signin|sign-in|_forms\/default\.aspx)(\/|$)/i.test(page.url.pathname))) return unavailable();
      if (images[page.type]) return { url: address, title: decodeURIComponent(basename(page.url.pathname)) || page.url.hostname, site: page.url.hostname, image: await keep(address, 'preview') };
      if (!/html|xml/.test(page.type)) return { url: address, title: decodeURIComponent(basename(page.url.pathname)) || page.url.hostname, site: page.url.hostname };
      const charset = page.charset || /<meta[^>]+charset=["']?([\w-]+)/i.exec(page.data.subarray(0, 4096).toString('latin1'))?.[1] || 'utf-8';
      let text; try { text = new TextDecoder(charset).decode(page.data); } catch { text = page.data.toString('utf8'); }
      // A private Google file sends the sign-in page; its own title would say nothing about the file.
      if (page.url.hostname === 'accounts.google.com' && /(^|\.)google\.com$/.test(original.hostname)) return { url: original.href, title: googleKind(original), description: 'Private: open it in the browser where you are signed in to Google.', site: 'Google Drive' };
      const found = describe(text, page.url), extra = await oembed(text, page.url, original, previewFetch).catch(() => null);
      if (extra) { found.title ||= extra.title; found.site = extra.site || found.site; found.description ||= extra.author ? `By ${extra.author}` : ''; if (!found.image || found.image === 'invalid:') found.image = extra.image || found.image; }
      if (site) {
        if (extra?.title) found.title = extra.title;
        if (!found.title || found.title.toLowerCase() === site.toLowerCase() || /\b(sign in|log in|login|access denied|request access|private page|permission required)\b/i.test(found.title)) return unavailable();
        found.site = site;
      }
      const [image, icon] = await Promise.all([keep(found.image, 'preview'), keep(found.icon, 'icon')]);
      return { url: site ? url : address, title: found.title || page.url.hostname, description: found.description || undefined, site: found.site || page.url.hostname, image, icon };
    },
    async assetSaveAs({ url, name }) {
      const source = resolveAsset(root, url), fileName = String(name || basename(source)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
      const extension = extname(source).slice(1), target = await native('save-dialog', { title: 'Save file', defaultName: extname(fileName) || !extension ? fileName : `${fileName}.${extension}`, extensions: extension ? [extension] : [] });
      if (!target) return null;
      await copyFile(source, target); return target;
    },
    async assetInfo({ url }) { return { size: (await stat(resolveAsset(root, url))).size }; },
  };
};
Object.assign(exports, { describe, localAddress });
