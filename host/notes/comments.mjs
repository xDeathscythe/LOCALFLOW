// Comment threads of a page: on the page itself, on a block, on selected text or on a property value.
// They live beside the document, so commenting never changes the page or its version history.
const kinds = ['page', 'block', 'text', 'property'];
const string = (value, limit, name, optional = true) => {
  if (value === undefined || value === null) { if (optional) return undefined; throw new Error(`Missing ${name}.`); }
  if (typeof value !== 'string' || value.length > limit) throw new Error(`Invalid ${name}.`);
  return value;
};
const id = (value, name) => { if (typeof value !== 'string' || !/^[\w:.-]{1,100}$/.test(value)) throw new Error(`Invalid ${name}.`); return value; };

function checkComment(comment) {
  if (!comment || typeof comment !== 'object') throw new Error('Invalid comment.');
  const files = (comment.files || []).slice(0, 30).map(file => {
    if (!/^localflow-asset:\/\/[a-f0-9]{32}\//.test(file?.url || '')) throw new Error('Invalid comment file.');
    return { name: string(file.name, 300, 'file name', false), url: string(file.url, 4096, 'file', false), mime: string(file.mime, 200, 'file type') || '', size: Number(file.size) || 0 };
  });
  const text = string(comment.text, 100_000, 'comment', false);
  if (!text.trim() && !files.length) throw new Error('Write a comment first.');
  if (comment.document && JSON.stringify(comment.document).length > 400_000) throw new Error('This comment is too long.');
  const reactions = Object.fromEntries(Object.entries(comment.reactions || {}).slice(0, 50).map(([emoji, people]) => [emoji.slice(0, 32), [...new Set((Array.isArray(people) ? people : []).map(String))].slice(0, 100)]).filter(([, people]) => people.length));
  return {
    id: id(comment.id, 'comment ID'), text, ...(comment.document ? { document: comment.document } : {}), by: string(comment.by, 200, 'author') || 'Me',
    createdAt: string(comment.createdAt, 40, 'date') || new Date().toISOString(), ...(comment.editedAt ? { editedAt: string(comment.editedAt, 40, 'date') } : {}),
    ...(Object.keys(reactions).length ? { reactions } : {}), ...(files.length ? { files } : {}),
  };
}

export function createComments({ storage, find, emit }) {
  const { db } = storage;
  db.exec(`CREATE TABLE IF NOT EXISTS comment_threads(id TEXT PRIMARY KEY,page_id TEXT NOT NULL,created TEXT NOT NULL,resolved INTEGER NOT NULL DEFAULT 0,payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS comment_threads_page ON comment_threads(page_id,created);`);
  const page = pageId => { const item = find(pageId); if (!item) throw new Error('Note not found.'); return item; };
  const threads = pageId => db.prepare('SELECT payload FROM comment_threads WHERE page_id=? ORDER BY created,id').all(pageId).map(row => JSON.parse(row.payload));
  return {
    reads: ['commentsList', 'commentsCount', 'commentsAll'],
    methods: {
      commentsList({ pageId }) { return { threads: threads(pageId) }; },
      /** Open threads per page, for rows and cards. */
      commentsCount({ pageIds }) {
        return Object.fromEntries(db.prepare('SELECT page_id,count(*) AS count FROM comment_threads WHERE resolved=0 AND page_id IN (SELECT value FROM json_each(?)) GROUP BY page_id').all(JSON.stringify(pageIds || [])).map(row => [row.page_id, row.count]));
      },
      commentsAll({ resolved = false, limit = 200 } = {}) {
        return { threads: db.prepare('SELECT payload FROM comment_threads WHERE resolved=? ORDER BY created DESC LIMIT ?').all(resolved ? 1 : 0, Math.max(1, Math.min(1000, Number(limit) || 200))).map(row => JSON.parse(row.payload)).filter(thread => find(thread.pageId)).map(thread => ({ ...thread, page: find(thread.pageId).label })) };
      },
      // A lost link reply can be retried after the desktop has already added replies.
      commentCreate({ pageId, id: key, text }) {
        const existing = db.prepare('SELECT page_id FROM comment_threads WHERE id=?').get(id(key, 'thread ID'));
        if (existing && existing.page_id !== pageId) throw new Error('This thread belongs to another page.');
        if (!existing) save({ pageId, thread: { id: key, kind: 'page', comments: [{ id: key, text }] } });
        return { id: key };
      },
      commentsSave: save,
      /** Without commentId the whole thread goes; a thread without comments goes too. */
      commentsRemove({ pageId, threadId, commentId }) {
        const thread = threads(pageId).find(value => value.id === threadId);
        if (!thread) return { threads: threads(pageId) };
        const comments = commentId ? thread.comments.filter(comment => comment.id !== commentId) : [];
        if (comments.length) db.prepare('UPDATE comment_threads SET payload=? WHERE id=?').run(JSON.stringify({ ...thread, comments, updatedAt: new Date().toISOString() }), threadId);
        else db.prepare('DELETE FROM comment_threads WHERE id=?').run(threadId);
        emit({ ids: [pageId], tree: false });
        return { threads: threads(pageId) };
      },
    },
  };
  function save({ pageId, thread }) {
    page(pageId);
    if (!thread || !kinds.includes(thread.kind) || !Array.isArray(thread.comments) || !thread.comments.length || thread.comments.length > 1000) throw new Error('Invalid comment thread.');
    const existing = db.prepare('SELECT page_id,payload FROM comment_threads WHERE id=?').get(id(thread.id, 'thread ID'));
    if (existing && existing.page_id !== pageId) throw new Error('This thread belongs to another page.');
    const now = new Date().toISOString();
    const value = {
      id: thread.id, pageId, kind: thread.kind, ...(thread.blockId ? { blockId: id(thread.blockId, 'block ID') } : {}), ...(thread.property ? { property: string(thread.property, 200, 'property') } : {}),
      ...(thread.quote ? { quote: string(thread.quote, 2000, 'quote') } : {}), ...(thread.suggestion ? { suggestion: id(thread.suggestion, 'suggestion ID') } : {}), resolved: Boolean(thread.resolved),
      createdAt: existing ? JSON.parse(existing.payload).createdAt : string(thread.createdAt, 40, 'date') || now, updatedAt: now, comments: thread.comments.map(checkComment),
    };
    db.prepare('INSERT INTO comment_threads VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET resolved=excluded.resolved,payload=excluded.payload').run(value.id, pageId, value.createdAt, value.resolved ? 1 : 0, JSON.stringify(value));
    emit({ ids: [pageId], tree: false });
    return value;
  }
}
