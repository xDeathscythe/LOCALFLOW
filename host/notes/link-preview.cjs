// Title, description and pictures of a web page for bookmarks and link mentions, and saving a note file elsewhere.
// Only an address the user pasted or typed is fetched; pictures are stored with the notes, so a bookmark works offline.
const { copyFile, stat } = require('node:fs/promises');
const { lookup } = require('node:dns/promises');
const { isIP } = require('node:net');
const { basename, extname, join } = require('node:path');
const { resolveAsset } = require('./asset-path.cjs');

const LIMIT = 2_000_000, IMAGE = 8_000_000, WAIT = 9000;
const agent = 'Mozilla/5.0 (compatible; LinkPreview/1.0)';
const images = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };

function localAddress(address) {
  const ip = address.replace(/^::ffff:/i, '');
  return /^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) || /^(::1?$|f[cd]|fe[89ab])/i.test(ip);
}
// A pasted link must not reach a router, a device or another program on this network.
async function publicUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Use a web address that starts with http or https.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (process.env.LOCALFLOW_LINK_PREVIEW_TEST === '1') return url;
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some(({ address }) => localAddress(address))) throw new Error('Addresses inside this network have no preview.');
  return url;
}
async function get(value, accept, limit) {
  let url = await publicUrl(value);
  for (let hop = 0; hop < 6; hop++) {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(WAIT), headers: { 'User-Agent': agent, Accept: accept, 'Accept-Language': 'en,*;q=0.5' } });
    const next = response.status >= 300 && response.status < 400 && response.headers.get('location');
    if (next) { await response.body?.cancel(); url = await publicUrl(new URL(next, url).href); continue; }
    if (!response.ok) { await response.body?.cancel(); throw new Error(`The page answered with ${response.status}.`); }
    const chunks = []; let size = 0;
    for await (const chunk of response.body) { chunks.push(chunk); size += chunk.length; if (size > limit) break; }
    return { url, type: (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), charset: /charset=["']?([\w-]+)/i.exec(response.headers.get('content-type') || '')?.[1], data: Buffer.concat(chunks), complete: size <= limit };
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

/** Fetches a public address with the checks of a preview: no private network, a size limit, few redirects. */
exports.fetchPublic = get;
exports.createLinkPreview = ({ directory, native }) => {
  const root = join(directory, 'notes');
  const keep = async (value, name) => {
    if (!value) return undefined;
    try {
      const { type, data, complete } = await get(value, 'image/*', IMAGE);
      if (!images[type] || !complete || !data.length) return undefined;
      return (await (await import('./uploads.mjs')).storeUploads(root, [{ name: `${name}.${images[type]}`, data: new Uint8Array(data) }]))[0].url;
    } catch { return undefined; } // A missing picture never blocks the bookmark.
  };
  return {
    async linkPreview({ url }) {
      const page = await get(url, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', LIMIT), address = page.url.href;
      if (images[page.type]) return { url: address, title: decodeURIComponent(basename(page.url.pathname)) || page.url.hostname, site: page.url.hostname, image: await keep(address, 'preview') };
      if (!/html|xml/.test(page.type)) return { url: address, title: decodeURIComponent(basename(page.url.pathname)) || page.url.hostname, site: page.url.hostname };
      const charset = page.charset || /<meta[^>]+charset=["']?([\w-]+)/i.exec(page.data.subarray(0, 4096).toString('latin1'))?.[1] || 'utf-8';
      let text; try { text = new TextDecoder(charset).decode(page.data); } catch { text = page.data.toString('utf8'); }
      const found = describe(text, page.url), [image, icon] = await Promise.all([keep(found.image, 'preview'), keep(found.icon, 'icon')]);
      return { url: address, title: found.title || page.url.hostname, description: found.description || undefined, site: found.site || page.url.hostname, image, icon };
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
