// A page with everything inside, taken out of one workspace and put into another. IDs are new in the other one, links
// and relations inside the page follow; a relation to a database that stays behind becomes text with the titles.
import { randomUUID } from 'node:crypto';
import { detachCopy } from '../database-rows.mjs';

export const createTransfer = ({ methods, find, databases, storage }) => {
  const title = id => find(id)?.label || '';
  function take(item, inside) {
    const { children = [], ...node } = structuredClone(item), next = { ...node, children: children.map(child => take(child, inside)) };
    if (item.kind === 'note') { const { content, rich } = storage.read(item.id); Object.assign(next, { content, document: rich.document || undefined, html: rich.html || undefined }); const { threads } = methods.commentsList({ pageId: item.id }); if (threads.length) next.threads = threads; }
    if (item.kind === 'database') {
      const { revision, ...database } = databases.read(item.id), left = database.properties.filter(property => property.type === 'relation' && property.target && !inside.has(property.target)).map(property => property.id), gone = new Set(left);
      next.database = { ...database, properties: database.properties.map(property => gone.has(property.id) ? { id: property.id, name: property.name, type: 'text' } : property), rows: database.rows.map(row => !left.length ? row : { ...row, values: { ...row.values, ...Object.fromEntries(left.filter(id => row.values[id]).map(id => [id, (Array.isArray(row.values[id]) ? row.values[id] : [row.values[id]]).map(title).filter(Boolean).join(', ')])) } }) };
    }
    return next;
  }
  return { methods: {
    pageBundle({ id }) { const item = find(id); if (!item) throw new Error('Page not found.'); const inside = new Set(), visit = node => { inside.add(node.id); (node.children || []).forEach(visit); }; visit(item); return { item: take(item, inside) }; },
    pageUnbundle({ item }) {
      const ids = new Map(), allocate = node => { ids.set(node.id, randomUUID()); node.children.forEach(allocate); }; allocate(item);
      const text = value => ids.get(value) || value.replace(/localflow-note:\/\/([\w-]+)/g, (full, id) => ids.has(id) ? `localflow-note://${ids.get(id)}` : full), remap = value => typeof value === 'string' ? text(value) : Array.isArray(value) ? value.map(remap) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, remap(entry)])) : value;
      const threads = [], prepare = node => { const { threads: own, database, children, ...rest } = node; for (const thread of own || []) threads.push([ids.get(node.id), { ...thread, id: randomUUID() }]); return { ...remap(rest), ...(database ? { database: detachCopy(remap(database), ids) } : {}), children: children.map(prepare) }; };
      methods.importBundle({ sourceId: `transfer-${randomUUID()}`, items: [prepare(item)] }); for (const [pageId, thread] of threads) methods.commentsSave({ pageId, thread }); return { id: ids.get(item.id) };
    },
  }, reads: ['pageBundle'] };
};
