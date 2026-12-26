// The API key belongs only to its API origin. Signed download URLs are short lived and never saved.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { storedPath } from './files.mjs';
import { escapeHtml } from './html.mjs';
const require = createRequire(import.meta.url);
const { request } = require('../connect/net.cjs');
const { patient, basic } = require('../connect/common.cjs');

const hosts = {
  asana: /^(?:app\.asana\.com|(?:[a-z0-9-]+\.)*asanausercontent\.com|asana-user-private-us-east-1\.s3\.amazonaws\.com)$/,
  monday: /^(?:[a-z0-9-]+\.)*monday\.com$/,
  trello: /^(?:api\.trello\.com|trello-attachments\.s3\.amazonaws\.com)$/,
  confluence: /^api\.media\.atlassian\.com$/,
  jira: /^api\.media\.atlassian\.com$/,
};
export function serviceFiles({ id, settings, endpoints, adapter, sourceId, extra, report, lose }) {
  const base = id === 'confluence' ? adapter.wiki(settings) : id === 'jira' ? adapter.base(settings) : adapter.api(endpoints);
  const origin = new URL(base).origin;
  const privateOk = Boolean(settings.base || endpoints[id]);
  const allow = url => url.origin === origin || (!endpoints[id] && url.protocol === 'https:' && !url.port && hosts[id].test(url.hostname));
  const authorization = id === 'trello' ? `OAuth oauth_consumer_key="${settings.key}", oauth_token="${settings.token}"` :
    settings.email ? basic(settings.email, settings.token) : `Bearer ${settings.token}`;
  let remaining = 200_000_000, attempts = 0;
  async function copy(page, name, address, size) {
    const limit = Math.min(25_000_000, remaining);
    if (++attempts > 400 || !limit) { lose('Import limited to 400 files and 200 MB in total.'); return ''; }
    if (size > limit) { lose(`${page.label}: “${name}” exceeds the remaining allowance or the 25 MB file limit.`); return ''; }
    try {
      const url = new URL(address);
      const headers = { Accept: '*/*' };
      if (url.origin === origin && id !== 'monday') headers.Authorization = authorization;
      const { data, headers: response } = await patient(() => request(url.href, { headers, allow, limit, binary: true, privateOk: privateOk && url.origin === origin }));
      if (/text\/html/i.test(response['content-type']) && !/\.html?$/i.test(name)) throw new Error('Sign-in page');
      remaining -= data.length;
      // A changed import order must not overwrite the file of a page the user kept.
      const digest = createHash('sha256').update(data).digest('hex').slice(0, 20);
      const path = `_embedded/${digest}/${storedPath(String(name).replace(/[/\\]/g, '_'), 120)}`;
      if (!extra.has(path)) { extra.set(path, data); report.assets++; }
      return `localflow-asset://${sourceId}/${path.split('/').map(encodeURIComponent).join('/')}`;
    } catch (error) {
      if (error.retryAfter || error.status === 429) throw error;
      lose(`${page.label}: “${name}” could not be copied. Check its size, host and permissions.`);
      return '';
    }
  }
  const link = (name, url) => url ? `<p><a data-type="attachment" href="${escapeHtml(url)}">${escapeHtml(name)}</a></p>` : '';
  async function append(page, entries, describe) {
    let html = '';
    for (const entry of entries) {
      const [name, address, size] = describe(entry);
      if (!address) { lose(`${page.label}: “${name}” is external or has no download link.`); continue; }
      html += link(name, await copy(page, name, address, size));
    }
    return html;
  }
  async function asana(page, gid) {
    let offset, html = '';
    do {
      const params = new URLSearchParams({ parent: gid, limit: '100', opt_fields: 'name,host,download_url' });
      if (offset) params.set('offset', offset);
      const files = await patient(() => adapter.call(settings, '/attachments?' + params, endpoints));
      html += await append(page, files.data, file => [file.name, file.host === 'asana' && file.download_url, file.size]);
      offset = files.next_page?.offset;
    } while (offset && attempts < 400);
    if (offset) lose('More Asana attachments were available beyond the import limit.');
    return html;
  }
  return { copy, link, append, asana };
}
