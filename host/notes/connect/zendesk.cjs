// Zendesk Support with the subdomain, the mail address of an agent and an API token: live ticket links (also in table
// cells) and tickets as a synced database, all of them or those of a search. Basic sign-in as "mail/token:API token".
// API: https://developer.zendesk.com/api-reference/ (cursor pagination with page[size], links.next, meta.has_more).
const { request, ServiceError } = require('./net.cjs');
const { MAX_PAGES, MAX_ITEMS, clean, day, issueColumns, names, basic, hostOf } = require('./common.cjs');

const TONES = { new: 'orange', open: 'red', pending: 'blue', hold: 'gray', solved: 'green', closed: 'gray' };
const word = value => value ? value[0].toUpperCase() + value.slice(1) : '';
const zendesk = {
  name: 'Zendesk', kind: 'tracker', group: 'work',
  fields: [{ key: 'subdomain', label: 'Zendesk subdomain or address', placeholder: 'your-team or https://your-team.zendesk.com' }, { key: 'email', label: 'Mail address of the agent', placeholder: 'name@example.org' }, { key: 'token', label: 'API token', secret: true }],
  help: 'An admin turns on token access in Admin Center → Apps and integrations → APIs → Zendesk API and adds a token there. LocalFlow signs in with your mail address and that token.',
  sourceHelp: 'A ticket search, such as status<solved, or empty for all tickets',
  base(settings) {
    const text = clean(settings.subdomain, 300); if (!text) throw new ServiceError('Enter the subdomain of your Zendesk.');
    return /^https?:\/\//i.test(text) ? text.replace(/\/+$/, '') : /^[a-z0-9][a-z0-9-]{0,62}$/i.test(text) ? `https://${text.toLowerCase()}.zendesk.com` : (() => { throw new ServiceError('The subdomain is the first part of your-team.zendesk.com.'); })();
  },
  async call(settings, path) {
    const address = /^https?:/.test(path) ? path : `${zendesk.base(settings)}${path}`;
    if (hostOf(address) !== hostOf(zendesk.base(settings))) throw new ServiceError('Zendesk pointed to another address.');
    const { json } = await request(address, { headers: { Authorization: basic(`${settings.email || ''}/token`, settings.token) }, privateOk: true, json: true }); return json;
  },
  match(url, settings) {
    let base; try { base = zendesk.base(settings); } catch { return null; }
    if (url.host.toLowerCase() !== hostOf(base)) return null;
    const id = /\/(?:agent\/tickets|requests|tickets)\/(\d+)/.exec(url.pathname)?.[1]; return id ? { id } : null;
  },
  async preview(settings, ref) {
    const json = await zendesk.call(settings, `/api/v2/tickets/${ref.id}.json?include=users`), ticket = json.ticket, people = new Map((json.users || []).map(user => [user.id, user.name]));
    return { service: 'zendesk', kind: 'ticket', title: clean(ticket.subject) || `Ticket ${ticket.id}`, number: `#${ticket.id}`, subtitle: people.get(ticket.requester_id) ? `from ${people.get(ticket.requester_id)}` : '', state: word(ticket.status), tone: TONES[ticket.status] || 'gray', url: `${zendesk.base(settings)}/agent/tickets/${ticket.id}`,
      details: [people.get(ticket.assignee_id) ? `assigned to ${people.get(ticket.assignee_id)}` : 'unassigned', ticket.priority && `${ticket.priority} priority`, ticket.type, `updated ${day(ticket.updated_at)}`].filter(Boolean) };
  },
  async test(settings) {
    const { user } = await zendesk.call(settings, '/api/v2/users/me.json'); if (!user?.id) throw new ServiceError('The mail address and the token were not accepted.');
    return { ok: true, account: user.name, detail: `Signed in as ${user.name}` };
  },
  async issues(settings, source) {
    const query = clean(source.query, 1000), tickets = [], seen = new Set();
    let next = query ? `/api/v2/search/export.json?query=${encodeURIComponent(query)}&filter[type]=ticket&page[size]=100` : '/api/v2/tickets.json?page[size]=100';
    for (let page = 0; page < MAX_PAGES && next; page++) {
      const json = await zendesk.call(settings, next); for (const ticket of json.results || json.tickets || []) if (!seen.has(ticket.id)) { seen.add(ticket.id); tickets.push(ticket); }
      next = json.meta?.has_more && json.links?.next; if (tickets.length >= MAX_ITEMS) break;
    }
    // Names of the people, 100 at a time.
    const ids = [...new Set(tickets.flatMap(ticket => [ticket.assignee_id, ticket.requester_id]).filter(Boolean))], people = new Map();
    for (let at = 0; at < ids.length && at < 3000; at += 100) for (const user of (await zendesk.call(settings, `/api/v2/users/show_many.json?ids=${ids.slice(at, at + 100).join(',')}`)).users || []) people.set(user.id, user.name);
    const items = tickets.slice(0, MAX_ITEMS).map(ticket => ({ title: clean(ticket.subject) || `Ticket ${ticket.id}`, key: String(ticket.id), state: word(ticket.status), priority: word(ticket.priority), type: word(ticket.type), requester: people.get(ticket.requester_id) || '', assignees: people.get(ticket.assignee_id) || '', labels: names(ticket.tags || []), created: day(ticket.created_at), updated: day(ticket.updated_at), link: `${zendesk.base(settings)}/agent/tickets/${ticket.id}` }));
    return { key: 'key', items, columns: issueColumns([{ key: 'priority', name: 'Priority', type: 'select' }, { key: 'type', name: 'Type', type: 'select' }, { key: 'requester', name: 'Requester', type: 'text' }]) };
  },
};

module.exports = { zendesk };
