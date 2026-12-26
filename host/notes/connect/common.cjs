// Small helpers shared by the adapters of the connections (services.cjs and the files next to it).
const { ServiceError } = require('./net.cjs');

const MAX_PAGES = 30, MAX_ITEMS = 5000;
const clean = (value, limit = 300) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit);
const day = value => value ? String(value).slice(0, 10) : '';
const trimSlash = value => String(value || '').trim().replace(/\/+$/, '');
const hostOf = value => { try { return new URL(value).host.toLowerCase(); } catch { return ''; } };
const list = text => String(text || '').split(/[\n,]+/).map(item => item.trim()).filter(Boolean);
const names = values => values.filter(Boolean).map(value => clean(value, 100).replace(/,/g, ' ')).join(', ');
const basic = (user, secret) => `Basic ${Buffer.from(`${user}:${secret || ''}`).toString('base64')}`;
const size = bytes => !Number.isFinite(Number(bytes)) ? '' : bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(0)} KB` : bytes < 1073741824 ? `${(bytes / 1048576).toFixed(1)} MB` : `${(bytes / 1073741824).toFixed(1)} GB`;

// The columns of a synced issue database. 'key' identifies a row; the title is the name of the issue.
const issueColumns = extra => [
  { key: 'title', name: 'Name', type: 'title' }, { key: 'key', name: 'ID', type: 'text' }, { key: 'state', name: 'State', type: 'select' }, ...extra,
  { key: 'assignees', name: 'Assignees', type: 'multi_select' }, { key: 'labels', name: 'Labels', type: 'multi_select' }, { key: 'created', name: 'Created', type: 'date' }, { key: 'updated', name: 'Updated', type: 'date' }, { key: 'link', name: 'Link', type: 'url' },
];

/** The same value written by LocalFlow and read from a service: trimmed, list items sorted, dates as YYYY-MM-DD. */
const normal = (field, value) => {
  const text = Array.isArray(value) ? value.join(', ') : String(value ?? '');
  if (field === 'description') return text.replace(/\r\n/g, '\n').trim();
  if (field === 'assignees' || field === 'labels') return text.split(',').map(item => item.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)).join(', ');
  if (field === 'due') return text.trim().slice(0, 10);
  return text.replace(/\s+/g, ' ').trim();
};

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
/** For long reads (imports): waits as long as the service asks (Retry-After), else 2, 4, 8… seconds, at most six times. */
async function patient(work, { tries = 6, longest = 120_000 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await work(); } catch (error) {
      const busy = error instanceof ServiceError && (error.status === 429 || error.status === 503 || error.retryAfter);
      if (!busy || attempt >= tries - 1) throw error;
      const asked = error.retryAfter ? error.retryAfter - Date.now() : 0; if (asked > longest) throw error;
      await wait(error.retryAfter ? Math.max(asked, 200) : 1000 * 2 ** (attempt + 1));
    }
  }
}

module.exports = { MAX_PAGES, MAX_ITEMS, clean, day, trimSlash, hostOf, list, names, basic, size, issueColumns, normal, patient, wait };
