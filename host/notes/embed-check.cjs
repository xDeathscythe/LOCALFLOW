// Whether a pasted web page may be shown inside a page. The page is fetched once with the checks of a link preview
// (no private network, size limit, few redirects); its answer headers say whether other sites may frame it
// (X-Frame-Options, Content-Security-Policy frame-ancestors). A page that names an oEmbed address gets the frame that
// address hands out. Public GitHub gists are read through GitHub's public API and shown as code.
// The shell lets a frame load only after this check said yes (src-tauri/src/embeds.rs, host_call in main.rs).
const { fetchPublic } = require('./link-preview.cjs');

const LIMIT = 1_500_000, JSON_LIMIT = 600_000;
// Tests use pages on this computer and a stand-in for GitHub's API.
const testing = () => process.env.LOCALFLOW_LINK_PREVIEW_TEST === '1', gistApi = () => (testing() && process.env.LOCALFLOW_GIST_API) || 'https://api.github.com';
const reasons = {
  deny: 'The site forbids showing its pages inside other apps.',
  same: 'The site allows its pages inside its own pages only.',
  list: 'The site allows its pages only inside the sites it names.',
};
/** Known oEmbed addresses of sites that need no key and do not name the address in their pages. */
const endpoints = [[/^(?:www\.)?slideshare\.net\//, 'https://www.slideshare.net/api/oembed/2?format=json&url=']];

/** Does one source expression of frame-ancestors allow a parent of this origin? (CSP Level 3, "matches a source expression") */
function sourceMatches(source, parent, resource) {
  const value = source.toLowerCase();
  if (value === "'none'") return false;
  if (value === "'self'") return parent.origin === resource.origin;
  const network = scheme => scheme === 'http:' || scheme === 'https:';
  if (value === '*') return network(parent.protocol) || parent.protocol === resource.protocol;
  if (/^[a-z][a-z0-9+.-]*:$/.test(value)) return value === parent.protocol || (value === 'http:' && parent.protocol === 'https:');
  const match = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*|(?:\*\.)?[a-z0-9.-]+)(?::(\d+|\*))?(\/.*)?$/.exec(value); if (!match) return false;
  const [, scheme, host, port] = match;
  if (scheme ? !(scheme + ':' === parent.protocol || (scheme === 'http' && parent.protocol === 'https:')) : !(parent.protocol === resource.protocol || (resource.protocol === 'http:' && parent.protocol === 'https:'))) return false;
  const name = parent.hostname.toLowerCase();
  if (host === '*' ? false : host.startsWith('*.') ? !name.endsWith(host.slice(1)) : name !== host) return false;
  const defaults = { 'http:': '80', 'https:': '443' }, actual = parent.port || defaults[parent.protocol] || '';
  return port === '*' || (port ? port === actual : actual === (defaults[parent.protocol] || ''));
}
/** Reason the browser would refuse to show `url` with these answer headers inside a page of `parent`, or ''. */
function frameRefusal(headers, url, parent) {
  const resource = new URL(url), policies = [].concat(headers['content-security-policy'] || []).flatMap(value => String(value).split(','));
  const ancestors = policies.map(policy => policy.split(';').map(part => part.trim()).find(part => /^frame-ancestors(\s|$)/i.test(part))).filter(Boolean);
  // frame-ancestors wins over X-Frame-Options in the browsers of both systems.
  if (ancestors.length) {
    for (const directive of ancestors) {
      const sources = directive.split(/\s+/).slice(1);
      if (!sources.some(source => sourceMatches(source, parent, resource))) return sources.length === 1 && sources[0].toLowerCase() === "'self'" ? reasons.same : sources.some(source => source.toLowerCase() === "'none'") || !sources.length ? reasons.deny : reasons.list;
    }
    return '';
  }
  const options = String(headers['x-frame-options'] || '').toLowerCase().split(',').map(value => value.trim());
  if (options.includes('deny')) return reasons.deny; if (options.includes('sameorigin')) return reasons.same;
  return '';
}
const decode = page => { try { return new TextDecoder(page.charset || 'utf-8').decode(page.data); } catch { return page.data.toString('utf8'); } };
const iframeSource = html => { const src = /<iframe[^>]+src=["']([^"']+)["']/i.exec(String(html || ''))?.[1]?.replaceAll('&amp;', '&'); if (!src) return ''; try { const url = new URL(src, 'https://invalid.invalid'); return (url.protocol === 'https:' || (testing() && url.protocol === 'http:')) && url.hostname !== 'invalid.invalid' ? url.href : ''; } catch { return ''; } };
function oembedLink(html, base) {
  const { parseHTML } = require('linkedom'), { document } = parseHTML(html);
  const link = [...document.querySelectorAll('link[rel~="alternate"][href]')].find(element => /json\+oembed/i.test(element.getAttribute('type') || ''));
  if (!link) return ''; try { const url = new URL(link.getAttribute('href'), base); return url.protocol === 'https:' || (testing() && url.protocol === 'http:') ? url.href : ''; } catch { return ''; }
}
const size = info => { const width = Number(info.width), height = Number(info.height); return width > 0 && height > 0 && width / height > 0.3 && width / height < 4 ? { ratio: width / height } : height > 0 && height < 2000 ? { height } : {}; };

async function gist(url) {
  const id = /^\/(?:[\w-]+\/)?([0-9a-f]{20,40})/i.exec(url.pathname)?.[1]; if (!id) return { frame: false, reason: 'This is no address of a single gist.' };
  const page = await fetchPublic(`${gistApi()}/gists/${id}`, 'application/vnd.github+json', JSON_LIMIT, { 'User-Agent': 'LocalFlow' });
  if (!page.complete) return { frame: false, reason: 'This gist is too large to show here.' };
  const info = JSON.parse(page.data.toString('utf8'));
  const files = Object.values(info.files || {}).slice(0, 20).map(file => ({ name: String(file.filename || ''), language: String(file.language || ''), content: String(file.content || '').slice(0, 100_000), truncated: Boolean(file.truncated) || String(file.content || '').length > 100_000 }));
  return { frame: false, provider: 'GitHub Gist', title: String(info.description || '') || files[0]?.name || 'Gist', code: files, link: String(info.html_url || url.href) };
}

exports.frameRefusal = frameRefusal;
exports.createEmbedCheck = () => ({
  /** url: the pasted address; src: the frame address a named provider uses; parent: location.origin of the window. */
  async embedCheck({ url, src, parent, force }) {
    const address = new URL(String(url || '')), origin = new URL(String(parent || 'tauri://localhost'));
    if (address.protocol !== 'https:' && !(testing() && address.protocol === 'http:')) return { frame: false, reason: 'Only https pages can be shown inside a page.' };
    if (address.hostname === 'gist.github.com') return gist(address);
    let target = String(src || address.href), provider = '', title = '', shape = {};
    const known = endpoints.find(([pattern]) => pattern.test(address.host + address.pathname));
    let page;
    try { page = await fetchPublic(target, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', LIMIT); }
    catch (failure) {
      // Some sites refuse programs that are not browsers; their frames may still work. The user can try once.
      if (force) return { frame: true, src: target, provider: address.hostname.replace(/^www\./, ''), forced: true };
      return { frame: false, reason: failure.message, retry: true };
    }
    // An oEmbed frame first: it is the one the site made for others.
    const html = /html|xml/.test(page.type) ? decode(page) : '', discovered = known ? known[1] + encodeURIComponent(address.href) : html && oembedLink(html, page.url);
    if (discovered) {
      try {
        const answer = await fetchPublic(discovered, 'application/json', JSON_LIMIT), info = JSON.parse(answer.data.toString('utf8')), frame = iframeSource(info.html);
        provider = String(info.provider_name || ''); title = String(info.title || '');
        if (frame) {
          const inner = await fetchPublic(frame, 'text/html,*/*;q=0.5', LIMIT).catch(() => null), refusal = inner ? frameRefusal(inner.headers, inner.url.href, origin) : '';
          if (inner && !refusal) return { frame: true, src: inner.url.href, provider: provider || address.hostname.replace(/^www\./, ''), title, oembed: true, ...size(info) };
        }
        shape = size(info);
      } catch { /* The page itself is tried next. */ }
    }
    const refusal = frameRefusal(page.headers, page.url.href, origin);
    if (refusal) return { frame: false, reason: refusal, provider, title };
    if (!/html|xml/.test(page.type) && !/^(image|video|audio)\//.test(page.type) && page.type !== 'application/pdf') return { frame: false, reason: `The address is a file (${page.type || 'unknown type'}), not a page.`, provider, title };
    // The address after redirects: the frame loads that one, so that only it has to be allowed.
    return { frame: true, src: page.url.href, provider: provider || address.hostname.replace(/^www\./, ''), title, ...shape };
  },
});
