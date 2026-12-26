// Salesforce with the address of the org (My Domain) and an access token: records of an object, or of a SOQL query, as
// a synced database, and live links to records (Lightning record pages). The newest REST API version of the org is read
// from /services/data. API: https://developer.salesforce.com/docs/atlas.en-us.api_rest.meta/api_rest/ (query with
// nextRecordsUrl paging). The access token is the session of a user: `sf org display --target-org <alias>` prints one;
// it expires like a session, then a new one is entered.
const { request, ServiceError } = require('./net.cjs');
const { MAX_PAGES, MAX_ITEMS, clean, day, hostOf, trimSlash } = require('./common.cjs');

// The fields read for well-known objects; any other object reads Id, Name and the dates.
const FIELDS = {
  Opportunity: ['Name', 'StageName', 'Amount', 'CloseDate', 'Probability', 'Account.Name', 'Owner.Name'],
  Case: ['CaseNumber', 'Subject', 'Status', 'Priority', 'Origin', 'Account.Name', 'Owner.Name'],
  Lead: ['Name', 'Company', 'Status', 'Email', 'Phone', 'LeadSource', 'Owner.Name'],
  Account: ['Name', 'Type', 'Industry', 'Phone', 'Website', 'Owner.Name'],
  Contact: ['Name', 'Title', 'Email', 'Phone', 'Account.Name', 'Owner.Name'],
  Task: ['Subject', 'Status', 'Priority', 'ActivityDate', 'Owner.Name'],
  Campaign: ['Name', 'Status', 'Type', 'StartDate', 'EndDate', 'Owner.Name'],
};
const TITLE = ['Name', 'Subject', 'Title', 'CaseNumber'];
const salesforce = {
  name: 'Salesforce', kind: 'tracker', group: 'work',
  fields: [{ key: 'base', label: 'Address of your org', placeholder: 'https://your-company.my.salesforce.com' }, { key: 'token', label: 'Access token', secret: true }],
  help: 'Enter the My Domain address of your org and an access token. With the Salesforce CLI, `sf org login web` and then `sf org display` show both; a connected app with OAuth gives one too. The token ends with the session; enter a new one then.',
  sourceHelp: 'An object such as Opportunity, or a SOQL query (SELECT Id, Name FROM Account WHERE …)',
  base(settings) { const base = trimSlash(settings.base).replace(/\.lightning\.force\.com$/i, '.my.salesforce.com'); if (!base) throw new ServiceError('Enter the address of your Salesforce org.'); return base; },
  /** Lightning pages live on <name>.lightning.force.com, the API on <name>.my.salesforce.com. */
  lightning: settings => { const host = hostOf(salesforce.base(settings)); return host.endsWith('.my.salesforce.com') ? host.replace(/\.my\.salesforce\.com$/, '.lightning.force.com') : host; },
  versions: new Map(),
  async version(settings) {
    const base = salesforce.base(settings); if (salesforce.versions.has(base)) return salesforce.versions.get(base);
    const { json } = await request(`${base}/services/data/`, { privateOk: true, json: true });
    const newest = (Array.isArray(json) ? json : []).map(entry => String(entry.version)).filter(value => /^\d+\.\d$/.test(value)).sort((a, b) => Number(b) - Number(a))[0] || '62.0';
    salesforce.versions.set(base, newest); return newest;
  },
  async call(settings, path) {
    const base = salesforce.base(settings), address = path.startsWith('/services/') ? `${base}${path}` : `${base}/services/data/v${await salesforce.version(settings)}${path}`;
    try { return (await request(address, { headers: { Authorization: `Bearer ${settings.token || ''}` }, privateOk: true, json: true })).json; }
    catch (error) { if (error.status === 401) throw new ServiceError('The access token was not accepted or has expired. Enter a new one.', 401); if (/REQUEST_LIMIT_EXCEEDED/.test(error.message)) throw new ServiceError('The org has used up its API requests for today.', 403, Date.now() + 3600_000); throw error; }
  },
  match(url, settings) {
    let api, page; try { api = hostOf(salesforce.base(settings)); page = salesforce.lightning(settings); } catch { return null; }
    if (![api, page].includes(url.host.toLowerCase())) return null;
    const match = /^\/lightning\/r\/(\w+)\/([a-zA-Z0-9]{15,18})\/view/.exec(url.pathname); return match ? { object: match[1], id: match[2] } : null;
  },
  async preview(settings, ref) {
    const record = await salesforce.call(settings, `/sobjects/${encodeURIComponent(ref.object)}/${encodeURIComponent(ref.id)}`);
    const title = TITLE.map(name => record[name]).find(Boolean) || ref.id, state = record.StageName || record.Status || (record.IsClosed ? 'Closed' : '');
    return { service: 'salesforce', kind: 'record', title: clean(title), subtitle: ref.object, state, tone: record.IsWon || /won|closed|completed|converted/i.test(state) ? 'green' : /lost/i.test(state) ? 'red' : 'blue', url: `https://${salesforce.lightning(settings)}/lightning/r/${ref.object}/${ref.id}/view`,
      details: [record.Amount != null && `amount ${Number(record.Amount).toLocaleString('en-US')}`, record.CloseDate && `closes ${record.CloseDate}`, record.Priority && `${record.Priority} priority`, record.LastModifiedDate && `updated ${day(record.LastModifiedDate)}`].filter(Boolean) };
  },
  async test(settings) {
    const info = await salesforce.call(settings, '/services/oauth2/userinfo').catch(async error => { if (error.status === 401) throw error; await salesforce.call(settings, '/limits'); return {}; });
    return { ok: true, account: info.name || info.preferred_username, detail: `${info.name ? `Signed in as ${info.name}` : 'Connected'} · API ${await salesforce.version(settings)}` };
  },
  soql(source) {
    const text = clean(source.query, 4000); if (!text) throw new ServiceError('Enter an object such as Opportunity or a SOQL query.');
    if (/^select\s/i.test(text)) { if (/\b(insert|update|delete|upsert)\b/i.test(text.replace(/'[^']*'/g, ''))) throw new ServiceError('Only SELECT queries.'); return text; }
    if (!/^[A-Za-z][\w]{0,79}$/.test(text)) throw new ServiceError('An object is one word such as Opportunity or Custom_Object__c.');
    const object = text[0].toUpperCase() + text.slice(1), fields = FIELDS[object] || ['Name'];
    return `SELECT Id, ${fields.join(', ')}, CreatedDate, LastModifiedDate FROM ${object} ORDER BY LastModifiedDate DESC`;
  },
  async issues(settings, source) {
    const records = []; let next = `/query?q=${encodeURIComponent(salesforce.soql(source))}`;
    for (let page = 0; page < MAX_PAGES && next; page++) {
      const json = await salesforce.call(settings, next); records.push(...(json.records || []));
      next = !json.done && json.nextRecordsUrl; if (records.length >= MAX_ITEMS) break;
    }
    // The columns are the fields of the records, relationships flattened (Owner.Name).
    const flat = records.slice(0, MAX_ITEMS).map(record => { const out = {}; const walk = (value, prefix) => { for (const [key, inner] of Object.entries(value || {})) { if (key === 'attributes') continue; const name = prefix ? `${prefix}.${key}` : key; if (inner && typeof inner === 'object' && !Array.isArray(inner)) walk(inner, name); else out[name] = inner; } }; walk(record, ''); out.__type = record.attributes?.type || ''; return out; });
    // An empty relationship (Owner: null) next to a filled one (Owner.Name) is the same column.
    const every = [...new Set(flat.flatMap(row => Object.keys(row)))], keys = every.filter(key => key !== '__type' && key !== 'Id' && !every.some(other => other.startsWith(`${key}.`))).slice(0, 60);
    for (const row of flat) for (const key of keys) if (key.includes('.') && !(key in row)) row[key] = null;
    const title = TITLE.find(name => keys.includes(name)) || keys[0] || 'Id';
    const type = key => { const values = flat.map(row => row[key]).filter(value => value !== null && value !== undefined && value !== ''); if (!values.length) return 'text'; if (values.every(value => typeof value === 'number')) return 'number'; if (values.every(value => typeof value === 'boolean')) return 'checkbox'; if (values.every(value => /^\d{4}-\d{2}-\d{2}(T|$)/.test(String(value)))) return 'date'; if (/(^|\.)(StageName|Status|Priority|Type|Industry|LeadSource|Origin)$/.test(key)) return 'select'; return 'text'; };
    const label = key => key.replace(/__c$/, '').replace(/_/g, ' ').replace(/\.Name$/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
    const taken = new Set(['Name', 'ID', 'Link']), unique = key => { let name = label(key) || key; if (taken.has(name)) name = key; for (let count = 2; taken.has(name); count++) name = `${key} ${count}`; taken.add(name); return name; };
    const columns = [{ key: 'title', name: 'Name', type: 'title' }, { key: 'key', name: 'ID', type: 'text' }, ...keys.filter(key => key !== title).map(key => ({ key: `sf:${key}`, name: unique(key), type: type(key), field: key })), { key: 'link', name: 'Link', type: 'url' }];
    const page = salesforce.lightning(settings);
    const items = flat.map(row => ({ title: clean(row[title]) || row.Id, key: row.Id, link: `https://${page}/lightning/r/${row.__type}/${row.Id}/view`, ...Object.fromEntries(columns.filter(column => column.field).map(column => [column.key, column.type === 'date' ? day(row[column.field]) : column.type === 'checkbox' ? (row[column.field] ? 'true' : 'false') : row[column.field] == null ? '' : String(row[column.field])])) }));
    return { key: 'key', items, columns: columns.map(({ key, name, type: kind }) => ({ key, name, type: kind })) };
  },
};

module.exports = { salesforce };
