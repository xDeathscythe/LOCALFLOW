// monday.com with a personal API token: a board with its groups, columns, items, subitems and updates, for the
// importer (host/notes/import/services.mjs). GraphQL at api.monday.com/v2 with the API-Version header; items come with
// items_page and next_items_page (cursor, 500 at most per page). Complexity limits answer with retry_in_seconds.
// https://developer.monday.com/api-reference/
const { request, ServiceError } = require('./net.cjs');
const { clean, wait } = require('./common.cjs');

const VERSION = '2026-10', PAGE = 100, MAX_ITEMS = 10_000;
const VALUES = 'column_values { id type text value }';
const ASSETS = 'assets { id name file_size public_url }';
const ITEM = `id name ${ASSETS} created_at updated_at group { id } ${VALUES} subitems { id name ${VALUES} } updates(limit: 50) { ${ASSETS} text_body body created_at creator { name } }`;
const monday = {
  name: 'monday.com', kind: 'pages', group: 'work',
  fields: [{ key: 'token', label: 'Personal API token', secret: true }],
  help: 'In monday.com open your avatar → Developers → My access tokens and copy the token. It is used to import boards.',
  api: (endpoints = {}) => endpoints.monday || 'https://api.monday.com/v2',
  async call(settings, query, variables = {}, endpoints) {
    for (let attempt = 0; ; attempt++) {
      let json;
      try { ({ json } = await request(monday.api(endpoints), { method: 'POST', headers: { Authorization: settings.token || '', 'API-Version': VERSION }, body: { query, variables }, privateOk: Boolean(endpoints?.monday), json: true })); }
      catch (error) { if (error.status === 429 && attempt < 4) { await wait(error.retryAfter ? Math.max(200, error.retryAfter - Date.now()) : 2000 * (attempt + 1)); continue; } throw error; }
      const problem = json.errors?.[0] || (json.error_message ? { message: json.error_message, extensions: { code: json.error_code } } : null);
      if (!problem) return json.data;
      const seconds = Number(problem.extensions?.retry_in_seconds ?? /reset in (\d+) seconds?/i.exec(problem.message)?.[1]);
      if (Number.isFinite(seconds) && seconds <= 70 && attempt < 4) { await wait(Math.max(200, seconds * 1000)); continue; }
      throw new ServiceError(/auth|token|unauthor/i.test(problem.message) ? 'The key was not accepted. Check it or make a new one.' : `monday.com answered: ${clean(problem.message, 200)}`);
    }
  },
  async test(settings, endpoints) { const { me } = await monday.call(settings, '{ me { name } }', {}, endpoints); return { ok: true, account: me.name, detail: `Signed in as ${me.name}` }; },
  board(source) { const text = clean(source.board || source.query, 300), id = /\/boards\/(\d+)/.exec(text)?.[1] || (/^\d+$/.test(text) ? text : ''); if (!id) throw new ServiceError('Enter the link or the ID of a monday.com board.'); return id; },
  /** { board: { id, name, description, columns, groups }, items } */
  async exportBoard(settings, source, endpoints, progress = () => {}) {
    const id = monday.board(source);
    const { boards } = await monday.call(settings, `query($ids: [ID!]) { boards(ids: $ids) { id name description url columns { id title type settings_str } groups { id title color position } items_page(limit: ${PAGE}) { cursor items { ${ITEM} } } } }`, { ids: [id] }, endpoints);
    const board = boards?.[0]; if (!board) throw new ServiceError('monday.com has no board with this ID, or the key cannot see it.');
    const items = [...board.items_page.items]; let cursor = board.items_page.cursor;
    while (cursor && items.length < MAX_ITEMS) {
      progress({ phase: 'Reading items from monday.com', done: items.length, total: items.length + PAGE });
      const { next_items_page: next } = await monday.call(settings, `query($cursor: String!) { next_items_page(limit: ${PAGE}, cursor: $cursor) { cursor items { ${ITEM} } } }`, { cursor }, endpoints);
      items.push(...next.items); cursor = next.cursor;
    }
    return { board: { id: board.id, name: board.name, description: board.description, url: board.url, columns: board.columns, groups: board.groups }, items };
  },
};

module.exports = { monday };
