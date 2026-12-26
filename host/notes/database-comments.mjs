// What rows show of their discussions: open comment threads per row and per property value, and reactions on a row
// itself (a post of a feed view). Threads are stored by comments.mjs; reactions live in their own table.
const emojiOf = value => { if (typeof value !== 'string' || !value.trim() || value.length > 32) throw new Error('Invalid reaction.'); return value; };
export function createDatabaseComments({ storage, find, emit }) {
  const { db } = storage;
  db.exec('CREATE TABLE IF NOT EXISTS page_reactions(page_id TEXT NOT NULL,emoji TEXT NOT NULL,people TEXT NOT NULL,PRIMARY KEY(page_id,emoji))');
  const pages = pageIds => JSON.stringify((Array.isArray(pageIds) ? pageIds : []).slice(0, 2000).map(String));
  const reactionsOf = pageIds => { const result = {}; for (const row of db.prepare('SELECT page_id,emoji,people FROM page_reactions WHERE page_id IN (SELECT value FROM json_each(?)) ORDER BY rowid').all(pages(pageIds))) (result[row.page_id] ||= {})[row.emoji] = JSON.parse(row.people); return result; };
  return {
    reads: ['rowComments', 'rowReactions'],
    methods: {
      /** Open threads per page: `page` on the page itself, `properties` per property id, `all` everything open. */
      rowComments({ pageIds }) {
        const result = {}; let rows = [];
        try { rows = db.prepare("SELECT page_id,json_extract(payload,'$.kind') AS kind,json_extract(payload,'$.property') AS property FROM comment_threads WHERE resolved=0 AND page_id IN (SELECT value FROM json_each(?))").all(pages(pageIds)); } catch { return result; }
        for (const row of rows) { const entry = result[row.page_id] ||= { all: 0, page: 0, properties: {} }; entry.all++; if (row.kind === 'page') entry.page++; else if (row.kind === 'property' && row.property) entry.properties[row.property] = (entry.properties[row.property] || 0) + 1; }
        return result;
      },
      rowReactions({ pageIds }) { return reactionsOf(pageIds); },
      /** Adds the reaction of `by`, or takes it away when it is there. */
      rowReact({ pageId, emoji, by = 'Me' }) {
        if (!find(pageId)) throw new Error('Page not found.'); const name = String(by).slice(0, 200) || 'Me', key = emojiOf(emoji);
        const current = db.prepare('SELECT people FROM page_reactions WHERE page_id=? AND emoji=?').get(pageId, key), people = current ? JSON.parse(current.people) : [], next = people.includes(name) ? people.filter(person => person !== name) : [...people, name].slice(-100);
        if (next.length) db.prepare('INSERT INTO page_reactions VALUES(?,?,?) ON CONFLICT(page_id,emoji) DO UPDATE SET people=excluded.people').run(pageId, key, JSON.stringify(next)); else db.prepare('DELETE FROM page_reactions WHERE page_id=? AND emoji=?').run(pageId, key);
        if (!current && db.prepare('SELECT count(*) AS count FROM page_reactions WHERE page_id=?').get(pageId).count > 50) { db.prepare('DELETE FROM page_reactions WHERE page_id=? AND emoji=?').run(pageId, key); throw new Error('This page has too many reactions.'); }
        emit({ ids: [pageId], tree: false }); return reactionsOf([pageId])[pageId] || {};
      },
    },
  };
}
