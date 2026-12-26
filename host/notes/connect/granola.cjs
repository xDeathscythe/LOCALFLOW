// https://docs.granola.ai/introduction — personal API keys, read-only use here.
const { request, ServiceError } = require('./net.cjs');
const { patient } = require('./common.cjs');
const granola = {
  name: 'Granola', group: 'messages',
  fields: [{ key: 'token', label: 'Personal API key', secret: true }],
  help: 'In Granola, open Connect → Personal API keys and choose Personal notes. API access depends on your plan and workspace settings. Import includes available private notes and transcripts.',
  async call(settings, path, endpoints = {}) {
    if (!settings.token) throw new ServiceError('Enter your Granola API key.');
    const base = endpoints.granola || 'https://public-api.granola.ai/v1';
    return (await request(base + path, { privateOk: Boolean(endpoints.granola), json: true, headers: { Authorization: `Bearer ${settings.token}` } })).json;
  },
  async test(settings, endpoints) {
    await granola.call(settings, '/notes?page_size=1', endpoints);
    return { ok: true, detail: 'Connected to Granola' };
  },
  async *notes(settings, source, endpoints) {
    if (source.query && !/^\d{4}-\d{2}-\d{2}$/.test(source.query)) throw new ServiceError('Enter a date as YYYY-MM-DD.');
    const get = path => patient(() => granola.call(settings, path, endpoints));
    const params = new URLSearchParams({ page_size: '30' });
    if (source.query) params.set('created_after', source.query);
    for (let page = 0; page < 100; page++) {
      const list = await get('/notes?' + params);
      for (const entry of list.notes) {
        if (entry.deleted_at) continue;
        const path = '/notes/' + encodeURIComponent(entry.id);
        try { yield await get(path + '?include=transcript'); }
        catch (error) {
          if (![403, 413].includes(error.status) || error.retryAfter) throw error;
          const note = await get(path);
          if (error.status === 413) {
            note.transcript = [];
            let cursor;
            do {
              const part = await get(path + '/transcript' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
              note.transcript.push(...part.transcript);
              cursor = part.hasMore && part.cursor;
            } while (cursor);
          }
          yield note;
        }
      }
      if (!list.hasMore || !list.cursor) return;
      params.set('cursor', list.cursor);
    }
    throw new ServiceError('Choose a later start date to import up to 3,000 Granola notes.');
  },
};
module.exports = { granola };
