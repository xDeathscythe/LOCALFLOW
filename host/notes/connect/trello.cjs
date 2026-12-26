// Trello with an API key and a token: live card and board links and a board as a synced database. Key and token go in
// the Authorization header (OAuth oauth_consumer_key, oauth_token), never into the address.
// API: https://developer.atlassian.com/cloud/trello/rest/ (base api.trello.com/1).
const { request, ServiceError } = require('./net.cjs');
const { MAX_ITEMS, clean, day, issueColumns, names } = require('./common.cjs');

const trello = {
  name: 'Trello', kind: 'tracker', group: 'work',
  fields: [{ key: 'key', label: 'API key', secret: true }, { key: 'token', label: 'Token', secret: true }],
  help: 'Make a Power-Up at trello.com/power-ups/admin, open its API key page, copy the key and generate a token with the link next to it (read access is enough).',
  sourceHelp: 'The link of a board',
  api: (endpoints = {}) => endpoints.trello || 'https://api.trello.com/1',
  async call(settings, path, endpoints) {
    if (!settings.key || !settings.token) throw new ServiceError('Enter the API key and the token of Trello.');
    const { json } = await request(`${trello.api(endpoints)}${path}`, { headers: { Authorization: `OAuth oauth_consumer_key="${settings.key}", oauth_token="${settings.token}"` }, privateOk: Boolean(endpoints?.trello), json: true });
    return json;
  },
  match(url) {
    if (!/^(www\.)?trello\.com$/i.test(url.host)) return null;
    const [type, id] = url.pathname.split('/').filter(Boolean);
    return /^[a-zA-Z0-9]{8,24}$/.test(id || '') && (type === 'c' || type === 'b') ? { type: type === 'c' ? 'card' : 'board', id } : null;
  },
  async preview(settings, ref, endpoints) {
    if (ref.type === 'board') {
      const board = await trello.call(settings, `/boards/${ref.id}?fields=name,desc,closed,url,dateLastActivity&lists=open&list_fields=name`, endpoints);
      return { service: 'trello', kind: 'board', title: clean(board.name), subtitle: clean(board.desc, 200), state: board.closed ? 'Closed' : 'Open', tone: board.closed ? 'gray' : 'blue', url: board.url, details: [`${(board.lists || []).length} lists`, board.dateLastActivity && `updated ${day(board.dateLastActivity)}`].filter(Boolean) };
    }
    const card = await trello.call(settings, `/cards/${ref.id}?fields=name,closed,due,dueComplete,shortUrl,dateLastActivity,labels,idShort&list=true&list_fields=name&board=true&board_fields=name&members=true&member_fields=fullName`, endpoints);
    const state = card.closed ? 'Archived' : card.list?.name || 'Open';
    return { service: 'trello', kind: 'card', title: clean(card.name), number: card.idShort ? `#${card.idShort}` : undefined, subtitle: card.board?.name || '', state, tone: card.closed ? 'gray' : card.dueComplete ? 'green' : 'blue', url: card.shortUrl,
      details: [...(card.members || []).slice(0, 3).map(member => `assigned to ${member.fullName}`), card.due && `due ${day(card.due)}${card.dueComplete ? ' (done)' : ''}`, ...(card.labels || []).slice(0, 4).map(label => clean(label.name || label.color, 40)), card.dateLastActivity && `updated ${day(card.dateLastActivity)}`].filter(Boolean) };
  },
  async test(settings, endpoints) { const me = await trello.call(settings, '/members/me?fields=fullName,username', endpoints); return { ok: true, account: me.fullName || me.username, detail: `Signed in as ${me.fullName || me.username}` }; },
  board(source) { const text = clean(source.board || source.query, 300), found = /trello\.com\/b\/([a-zA-Z0-9]{8,24})/.exec(text)?.[1] || (/^[a-zA-Z0-9]{8,24}$/.test(text) ? text : ''); if (!found) throw new ServiceError('Enter the link of a Trello board.'); return found; },
  async issues(settings, source, endpoints) {
    const board = trello.board(source), lists = new Map((await trello.call(settings, `/boards/${board}/lists?filter=all&fields=name`, endpoints)).map(list => [list.id, list.name])), items = []; let before = '';
    for (let page = 0; page < 10; page++) {
      const cards = await trello.call(settings, `/boards/${board}/cards/all?fields=name,closed,due,dueComplete,shortLink,shortUrl,dateLastActivity,labels,idList,idMembers&members=true&member_fields=fullName&limit=1000${before ? `&before=${before}` : ''}`, endpoints);
      for (const card of cards) items.push({ title: clean(card.name) || 'Untitled', key: card.shortLink, state: card.closed ? 'Archived' : lists.get(card.idList) || '', assignees: names((card.members || []).map(member => member.fullName)), labels: names((card.labels || []).map(label => label.name || label.color)), due: day(card.due), done: card.dueComplete ? 'Yes' : '', created: card.id ? new Date(parseInt(card.id.slice(0, 8), 16) * 1000).toISOString().slice(0, 10) : '', updated: day(card.dateLastActivity), link: card.shortUrl });
      if (cards.length < 1000 || items.length >= MAX_ITEMS) break; before = cards.map(card => card.id).sort()[0];
    }
    return { key: 'key', items: items.slice(0, MAX_ITEMS), columns: issueColumns([{ key: 'due', name: 'Due', type: 'date' }]) };
  },
  /** The board as Trello's own JSON export, for the importer (host/notes/import/documents.mjs reads it like an export). */
  async exportBoard(settings, source, endpoints) {
    const board = trello.board(source);
    return trello.call(settings, `/boards/${board}?fields=all&actions=commentCard&actions_limit=1000&action_memberCreator_fields=fullName&cards=all&card_fields=all&card_attachments=true&card_customFieldItems=true&lists=all&members=all&member_fields=fullName,username&checklists=all&customFields=true`, endpoints);
  },
};

module.exports = { trello };
