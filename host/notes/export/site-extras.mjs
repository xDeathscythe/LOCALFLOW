// Parts of the website export that are not pages: addresses (slugs), own navigation links, share picture, 404 page,
// sitemap. Nothing here reaches a server; the folder stays a plain website.
import { existsSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { escapeHtml } from '../import/html.mjs';
import { layout } from './export-job.mjs';

/** "Über uns & Team" -> "uber-uns-team": letters and digits of every script stay, the rest becomes one dash. */
export const webSlug = text => String(text || '').normalize('NFKD').replace(/([a-z])\p{M}+/giu, '$1').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '').replace(/^(con|prn|aux|nul|com\d|lpt\d)$/, '$1-page') || 'page';

/** Where every page goes. "title" keeps readable names, "web" makes short lowercase addresses; own addresses win. */
export function siteLayout(tree, { slugs = 'web', addresses = {} } = {}) {
  const own = Object.fromEntries(Object.entries(addresses && typeof addresses === 'object' ? addresses : {}).filter(([, value]) => typeof value === 'string' && value.trim()).slice(0, 2000).map(([id, value]) => [id, webSlug(value)]));
  if (slugs === 'title' && !Object.keys(own).length) return layout(tree, '.html');
  const paths = new Map(), taken = new Set();
  const visit = (items, folder) => { for (const item of items) { const first = own[item.id] || (slugs === 'title' ? null : webSlug(item.label)); let base = first || layout([item], '.html').get(item.id).base; const plain = base; for (let count = 2; taken.has(`${folder}${base}`.toLowerCase()); count++) base = `${plain}-${count}`; taken.add(`${folder}${base}`.toLowerCase()); paths.set(item.id, { path: `${folder}${base}.html`, base: `${folder}${base}`, inside: `${folder}${base}/` }); visit(item.children || [], `${folder}${base}/`); } };
  visit(tree, ''); return paths;
}

/** Own links for the top of every page: a web address, mail, or a page of the export (localflow-note://id). */
export function siteLinks(links) {
  if (links === undefined || links === null) return [];
  if (!Array.isArray(links) || links.length > 12) throw new Error('A website has at most 12 own links.');
  return links.map(link => ({ label: String(link?.label || '').trim().slice(0, 60), url: String(link?.url || '').trim().slice(0, 2000) })).filter(link => link.label && link.url).map(link => { if (!/^(https?:\/\/|mailto:|localflow-note:\/\/[\w-]+)/i.test(link.url)) throw new Error(`“${link.label}” needs an address that starts with https://, mailto: or a page.`); return link; });
}

/** The address the site will have, for absolute share links and the sitemap. */
export function siteAddress(value) {
  if (!value) return ''; let url; try { url = new URL(String(value).trim()); } catch { throw new Error('The address of the website must be a full address such as https://example.com/notes/.'); }
  if (!/^https?:$/.test(url.protocol)) throw new Error('The address of the website must start with https:// or http://.'); url.hash = ''; url.search = ''; if (!url.pathname.endsWith('/')) url.pathname += '/'; return url.href;
}

const pictures = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
/** A picture file chosen for link previews. */
export function sharePicture(path) {
  if (!path) return null; const extension = extname(String(path)).toLowerCase();
  if (!pictures.has(extension)) throw new Error('Choose a PNG, JPEG, WebP or GIF picture for link previews.');
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error('The picture for link previews was not found.'); if (statSync(path).size > 8_000_000) throw new Error('The picture for link previews may be at most 8 MB.');
  return { path, name: `share${extension === '.jpeg' ? '.jpg' : extension}` };
}

/** Meta tags for link previews; `picture` is a path inside the site. */
export function shareTags({ title, description, picture, address, page, from, relative }) {
  const absolute = path => /^https?:/i.test(path) ? path : address ? new URL(path.split('/').map(encodeURIComponent).join('/'), address).href : relative(from, path);
  return [`<meta property="og:title" content="${escapeHtml(title)}">`, `<meta property="og:type" content="website">`, description ? `<meta property="og:description" content="${escapeHtml(description)}">` : '', address ? `<link rel="canonical" href="${escapeHtml(absolute(page === 'index.html' ? '' : page))}">\n<meta property="og:url" content="${escapeHtml(absolute(page === 'index.html' ? '' : page))}">` : '', picture ? `<meta property="og:image" content="${escapeHtml(absolute(picture))}">\n<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'].filter(Boolean).join('\n');
}

export const linksHtml = (links, href) => links.length ? `<nav class="links" aria-label="Links">${links.map(link => { const target = href(link.url); return target ? `<a href="${escapeHtml(target)}"${/^https?:/i.test(target) ? ' rel="noopener"' : ''}>${escapeHtml(link.label)}</a>` : ''; }).join('')}</nav>` : '';

export const sitemap = (address, pages) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(page => `<url><loc>${escapeHtml(new URL(page === 'index.html' ? '' : page.split('/').map(encodeURIComponent).join('/'), address).href)}</loc></url>`).join('\n')}\n</urlset>\n`;
