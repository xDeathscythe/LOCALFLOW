// The search filter "people": pages and rows that someone made or changed, that name them in a person property or a
// mention, or where they commented. Wraps search of the content index.
const lower = value => String(value || '').trim().toLocaleLowerCase();
const names = value => (Array.isArray(value) ? value : value ? [value] : []).flatMap(item => typeof item === 'string' ? [item] : typeof item?.name === 'string' ? [item.name] : typeof item?.label === 'string' ? [item.label] : []);
export const createSearchPeople = context => {
  const { methods, storage } = context, db = storage.db, search = methods.search;
  const rowOf = id => { const row = db.prepare("SELECT payload FROM database_rows WHERE id=? OR json_extract(payload,'$.pageId')=? LIMIT 1").get(id, id); try { return row ? JSON.parse(row.payload) : null; } catch { return null; } };
  const commenters = id => { try { return db.prepare('SELECT payload FROM comment_threads WHERE page_id=?').all(id).flatMap(row => { try { return (JSON.parse(row.payload).comments || []).map(comment => comment.by); } catch { return []; } }); } catch { return []; } };
  const mentioned = text => [...String(text || '').matchAll(/localflow-person:([^)\s"]+)/g)].map(match => { try { return decodeURIComponent(match[1]); } catch { return match[1]; } });
  /** Everyone who belongs to a page, each with how. */
  const peopleOf = id => {
    const found = new Map(), add = (name, how) => { const key = lower(name); if (!key || key === 'me') return; const entry = found.get(key) || { name: String(name).trim(), ways: new Set() }; entry.ways.add(how); found.set(key, entry); };
    const row = rowOf(id); if (row) { names(row.createdBy).forEach(name => add(name, 'created')); names(row.editedBy).forEach(name => add(name, 'edited')); for (const value of Object.values(row.values || {})) if (Array.isArray(value) && value.some(item => item && typeof item === 'object' && 'name' in item && !('url' in item))) names(value).forEach(name => add(name, 'assigned')); }
    const doc = db.prepare('SELECT content FROM documents WHERE id=?').get(id); mentioned(doc?.content).forEach(name => add(name, 'mentioned')); commenters(id).forEach(name => add(name, 'commented'));
    return found;
  };
  const me = () => String(context.workspace?.read('settings')?.user?.name || '').trim();
  methods.search = function (value = {}) {
    const wanted = (value.filters?.people || []).map(lower).filter(Boolean); if (!wanted.length) return search.call(this, value);
    const { people: _people, ...filters } = value.filters, limit = Math.min(200, Math.max(1, Number(value.limit) || 30)), all = search.call(this, { ...value, filters, limit: 200 });
    // "Me" also matches pages made here without a name.
    const results = all.results.filter(result => { const found = peopleOf(result.id); return wanted.some(name => found.has(name) || (name === lower(me()) && rowOf(result.id) && !names(rowOf(result.id).createdBy).length)); });
    return { ...all, results: results.slice(0, limit), total: results.length };
  };
  return { methods: {
    /** Names to choose from in the search filter. */
    searchPeople() {
      const found = new Map(), add = name => { const key = lower(name); if (key && key !== 'me' && !found.has(key)) found.set(key, String(name).trim().slice(0, 100)); };
      if (me()) add(me());
      for (const { payload } of db.prepare('SELECT payload FROM database_rows').iterate()) { try { const row = JSON.parse(payload); names(row.createdBy).forEach(add); names(row.editedBy).forEach(add); for (const value of Object.values(row.values || {})) if (Array.isArray(value) && value.some(item => item && typeof item === 'object' && 'name' in item && !('url' in item))) names(value).forEach(add); } catch { /* A damaged row names nobody. */ } if (found.size > 500) break; }
      for (const { content } of db.prepare("SELECT content FROM documents WHERE content LIKE '%localflow-person:%'").iterate()) mentioned(content).forEach(add);
      try { for (const { payload } of db.prepare('SELECT payload FROM comment_threads').iterate()) { try { (JSON.parse(payload).comments || []).forEach(comment => add(comment.by)); } catch { /* skip */ } } } catch { /* no comments yet */ }
      return [...found.values()].sort((a, b) => a.localeCompare(b));
    },
  }, reads: ['searchPeople'] };
};
