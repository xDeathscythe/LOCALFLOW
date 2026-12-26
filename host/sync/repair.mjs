// Changes that are each fine can be impossible together: a page moved into a page that was deleted, two pages moved into
// each other, two relations where one is allowed. This brings the merged records back to a valid state. Every rule only
// looks at the records themselves, so all computers come to the same answer.
import { cleanDatabase, validateDatabase } from '../notes/database-schema.mjs';
import { displayValue } from '../notes/database-values.mjs';
import { build, covers, difference, isGone, later, pathOf, same, seenBy, splitPath, treeOf } from './fields.mjs';
import { between } from './order.mjs';
import { essential, shapes } from './shapes.mjs';

const GONE = 2, idOf = key => key.slice(key.indexOf(':') + 1), rowParts = key => { const id = idOf(key), at = id.indexOf('/'); return [id.slice(0, at), id.slice(at + 1)]; };
export function createRepair({ revive, load, value, put, write, wipe, touch, place, children, rowsOfPage, digest, contents, touched, paths, db, flush, changedPath }) {
  const page = id => load(`page:${id}`), database = id => load(`db:${id}`), there = entity => Boolean(entity && entity.place !== GONE && !isGone(entity) && value(entity, essential[entity.kind]) !== undefined), complete = entity => Boolean(entity && value(entity, essential[entity.kind]) !== undefined);
  const typeOf = (id, property) => value(database(id), pathOf('properties', property, 'type')), titleOf = id => { for (const [path, field] of database(id)?.fields || []) if (field.value === 'title' && /^properties\/[^/]+\/type$/.test(path) && value(database(id), path.replace(/type$/, '~')) !== undefined) return splitPath(path)[1]; return null; };
  const isList = item => Array.isArray(item) && !item.length;
  /** Has the deletion seen this content? Order, sizes and links that follow from other pages do not count. */
  function seen(entity, k, inner = false) {
    if (!entity) return true;
    for (const [path, field] of entity.fields) {
      if (path === 'gone' || path === 'trash') continue; let counts = false;
      if (entity.kind === 'page') counts = path === 'label' || (inner && path === 'parent'); else if (entity.kind === 'doc') counts = true; else if (entity.kind === 'row') { const [first, property] = splitPath(path); counts = first === 'values' && !['relation', 'last_edited_time', 'last_edited_by', 'unique_id'].includes(typeOf(rowParts(entity.key)[0], property)); }
      else if (entity.kind === 'db') counts = /^(properties|views|templates|automations)\/[^/]+\/~$/.test(path); else if (entity.kind === 'comment') counts = path.startsWith('comments/'); else if (entity.kind === 'reminder') counts = ['at', 'text', 'repeat'].includes(path); else if (entity.kind === 'emoji') counts = path === 'icon'; else if (entity.kind === 'react') counts = path.startsWith('people/'); else if (entity.kind === 'ai') counts = /^(messages\/|prompt$|instructions$)/.test(path);
      if (counts && !covers(k, field.stamp)) return false;
    }
    return true;
  }
  const branchSeen = (id, k, inner = false, visited = new Set()) => { if (visited.has(id)) return true; visited.add(id); const own = page(id); return seen(own, k, inner) && seen(load(`doc:${id}`), k) && seen(database(id), k) && rowsOfPage(id).every(key => seen(load(key), k)) && children(id).every(key => branchSeen(idOf(key), k, true, visited)); };
  /** Everything of a record again under a stamp of its own, for computers that already threw it away. */
  const renew = entity => { if (!entity) return; if (isGone(entity)) revive(entity); else for (const [path, field] of [...entity.fields]) if (path !== 'gone' && field.value !== undefined) write(entity, path, field.value); for (const path of entity.fields.keys()) changedPath(entity, path); };

  /** Deletes for good. What the deletion had not seen, such as a new place in a list, is covered by a deletion of our own: this computer says it knows those changes, so somebody has to say what became of them. */
  const close = entity => { const gone = entity.fields.get('gone'); if ([...entity.fields].every(([path, field]) => path === 'gone' || covers(gone.value.k, field.stamp))) wipe(entity, gone); else wipe(entity); if (entity.kind !== 'page') return; const id = idOf(entity.key), own = database(id); if (own && !isGone(own) && own.fields.size) wipe(own); for (const key of rowsOfPage(id)) if (!isGone(load(key))) wipe(load(key)); };
  function deletions(list) {
    for (const key of [...list]) if (key.startsWith('doc:') && isGone(page(idOf(key)))) list.push(`page:${idOf(key)}`);
    for (const key of list) {
      const entity = load(key), gone = value(entity, 'gone'); if (!isGone(entity)) continue; if (entity.fields.size === 1) { const doc = entity.kind === 'page' && load(`doc:${idOf(key)}`); if (doc && seen(doc, gone.k)) close(entity); else place(entity, GONE); continue; } if (entity.kind === 'db' || (entity.kind === 'row' && value(entity, 'pageId') && page(value(entity, 'pageId')))) continue;
      if (entity.kind === 'page') {
        if (!complete(entity)) { if (seen(entity, gone.k) && seen(load(`doc:${idOf(key)}`), gone.k)) close(entity); continue; }
        if (branchSeen(idOf(key), gone.k)) close(entity); else { renew(entity); renew(load(`doc:${idOf(key)}`)); renew(database(idOf(key))); for (const row of rowsOfPage(idOf(key))) renew(load(row)); }
      } else if (seen(entity, gone.k)) close(entity); else if (!essential[entity.kind] || complete(entity)) renew(entity);
    }
    // A database and a row follow their page.
    for (const key of list) { const entity = load(key), gone = value(entity, 'gone'); if (!isGone(entity) || entity.fields.size <= 1) continue; if (entity.kind === 'db') { if (there(page(idOf(key)))) { if (complete(entity)) renew(entity); } else if (seen(entity, gone.k) || page(idOf(key))?.place === GONE) close(entity); } else if (entity.kind === 'row') { const own = page(value(entity, 'pageId')), home = value(own, 'parent') === rowParts(key)[0]; if (there(own) && home && complete(entity)) renew(entity); else if (seen(entity, gone.k) || own?.place === GONE || (there(own) && !home && complete(entity))) close(entity); } }
  }
  function trash(list) {
    const tops = new Set(); for (const key of list) { const entity = load(key); let id = entity?.kind === 'page' || entity?.kind === 'doc' ? idOf(key) : entity?.kind === 'row' ? value(entity, 'pageId') : null; for (let count = 0; id && count < 1000; count++) { const own = page(id); if (!there(own)) break; if (value(own, 'trash')) tops.add(id); id = value(own, 'parent'); } if (entity?.kind === 'row' && value(entity, 'trash') && !seen(entity, value(entity, 'trash').k)) put(entity, 'trash', undefined); }
    for (const id of tops) if (!branchSeen(id, value(page(id), 'trash').k)) put(page(id), 'trash', undefined);
  }
  function tree(list) {
    for (const key of list) {
      const entity = load(key); if (entity?.kind !== 'page' || !there(entity)) continue; const parent = value(entity, 'parent'); if (parent === undefined || (parent && (!there(page(parent)) || (value(page(parent), 'kind') === 'database' && value(entity, 'kind') !== 'note')))) put(entity, 'parent', null);
      const chain = []; let id = idOf(key); while (id && !chain.includes(id)) { chain.push(id); id = value(page(id), 'parent'); } if (id) { const circle = chain.slice(chain.indexOf(id)).map(page).sort((a, b) => later(b.fields.get('parent').stamp, a.fields.get('parent').stamp)); put(circle[0], 'parent', null); }
      if (!value(entity, '~')) put(entity, '~', 'a0');
      if (value(entity, 'kind') === 'database' && !there(database(idOf(key)))) { const own = load(`db:${idOf(key)}`, true); if (isGone(own)) renew(own); if (!complete(own)) { put(own, 'properties', []); validDatabase(idOf(key)); } own.place = 0; }
      if (value(entity, 'kind') === 'note' && !load(`doc:${idOf(key)}`)) { const hash = digest('', null); put(load(`doc:${idOf(key)}`, true), 'doc', { h: hash }); contents().set(idOf(key), { content: '', rich: null }); }
    }
  }
  const lastOrder = id => { flush(); return db.prepare("SELECT max(ord) AS ord FROM remote_sync_state WHERE kind='row' AND parent=? AND place!=2").get(id).ord; };
  function rowsAndPages(list) {
    const pages = new Set(); for (const key of list) { const entity = load(key); if (entity?.kind === 'page') pages.add(idOf(key)); else if (entity?.kind === 'row' && value(entity, 'pageId')) pages.add(value(entity, 'pageId')); }
    for (const id of pages) {
      const own = page(id), parent = value(own, 'parent'); if (!there(own) || value(own, 'kind') !== 'note' || !parent || value(page(parent), 'kind') !== 'database' || value(own, 'presentation/template') || value(database(parent), 'linked')) continue; const title = titleOf(parent); if (!title) continue;
      let row = rowsOfPage(id).map(key => load(key)).find(item => rowParts(item.key)[0] === parent && there(item));
      if (!row) { row = load(`row:${parent}/${id}`, true); if (isGone(row)) renew(row); row.place = 0; put(row, 'pageId', id); put(row, '~', between(lastOrder(parent), null)); put(row, pathOf('values', title), value(own, 'label')); if (value(own, 'createdAt')) put(row, 'createdAt', value(own, 'createdAt')); continue; }
      const path = pathOf('values', title), changed = paths().get(own.key)?.has('label') || paths().get(row.key)?.has(path); if (!changed) continue; const label = value(own, 'label'), name = (String(displayValue(value(row, path)) || '').trim() || 'Untitled').slice(0, 300); if (label === name) continue;
      if (row.fields.has(path) && later(row.fields.get(path).stamp, own.fields.get('label').stamp) > 0) put(own, 'label', name); else put(row, path, label);
    }
  }
  function validDatabase(id) {
    const entity = database(id), tree = treeOf(entity.fields); tree.children.delete('gone'); tree.children.delete('trash'); const before = build(shapes.db, tree) || {}, next = structuredClone(before); if (!Array.isArray(next.properties)) next.properties = []; if (!Array.isArray(next.views)) next.views = [];
    next.properties = next.properties.filter(property => property.type && typeof property.name === 'string'); let title = null, number = null; const used = new Set();
    for (const property of next.properties) { if (property.type === 'title') title ? property.type = 'text' : title = property; if (property.type === 'unique_id') { if (number) property.type = 'number'; else number = property; } }
    if (!title) next.properties.unshift(title = { id: next.properties.some(property => property.id === 'title') ? 'title-1' : 'title', name: 'Name', type: 'title' }); for (const property of next.properties) { let name = property.name.trim() ? property.name : 'Property'; for (let count = 2; used.has(name); count++) name = `${property.name} ${count}`; property.name = name; used.add(name); }
    const alive = new Set(next.properties.map(property => property.id)), keep = property => alive.has(property), source = other => { const found = there(database(other)) && build(shapes.db, treeOf(database(other).fields)); return Array.isArray(found?.properties) ? found.properties : undefined; };
    if (next.templates) { if (Array.isArray(next.templates)) next.templates = next.templates.filter(template => there(page(template.pageId)) && !value(page(template.pageId), 'trash')).map(template => ({ ...template, name: String(template.name || 'Template'), values: template.values || {} })); else delete next.templates; }
    if (next.defaultTemplate && !next.templates?.some(template => template.id === next.defaultTemplate)) delete next.defaultTemplate; next.views = next.views.filter(view => view.type && view.name);
    if (!next.views.length) next.views.push({ id: 'table', name: 'Table', type: 'table', sorts: [], colors: [] }); const cleaned = cleanDatabase(next, keep), views = new Set(cleaned.views.map(view => view.id));
    for (const view of cleaned.views) { if (view.dashboard) view.dashboard = { ...view.dashboard, widgets: (view.dashboard.widgets || []).filter(widget => views.has(widget.viewId) && widget.viewId !== view.id).slice(0, 12) }; if (view.defaultTemplate && view.defaultTemplate !== 'none' && !view.sourceId && !cleaned.templates?.some(template => template.id === view.defaultTemplate)) delete view.defaultTemplate; }
    for (const key of ['subitems', 'dependencies']) if (cleaned[key]) { const relations = key === 'subitems' ? [cleaned.subitems.parent, cleaned.subitems.children] : [cleaned.dependencies.blockedBy, cleaned.dependencies.blocking]; if (relations.some(property => next.properties.find(item => item.id === property)?.type !== 'relation')) delete cleaned[key]; }
    const valid = part => { try { validateDatabase({ id, properties: cleaned.properties, views: [{ id: 'check', name: 'x', type: 'table' }], rows: [], ...part }, source); return true; } catch { return false; } };
    // What still cannot be used is reduced to what is certain: a view to its name and type, a broken automation is left out.
    cleaned.views = cleaned.views.map(view => valid({ views: [{ ...view, dashboard: undefined, defaultTemplate: undefined }] }) ? view : { id: view.id, name: String(view.name), type: ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'form', 'chart', 'feed', 'map'].includes(view.type) ? view.type : 'table', ...(view.sourceId ? { sourceId: view.sourceId } : {}) });
    if (cleaned.automations) cleaned.automations = Array.isArray(cleaned.automations) ? cleaned.automations.filter(automation => valid({ automations: [automation] })) : undefined; if (cleaned.sprints && !valid({ sprints: cleaned.sprints })) delete cleaned.sprints;
    if (!same(before, cleaned)) difference(shapes.db, JSON.parse(JSON.stringify(cleaned)), tree, '', (path, item) => put(entity, path, item));
  }
  const databases = list => { const ids = new Set(); for (const key of list) { const entity = load(key); if (entity?.kind === 'db' && there(entity)) ids.add(idOf(key)); if (entity?.kind === 'page' && (value(entity, 'presentation/template') || entity.place === GONE) && ['trash', 'gone', 'kind'].some(path => paths().get(key)?.has(path))) { const parent = value(entity, 'presentation/template'); if (parent && there(database(parent))) ids.add(parent); } } for (const id of ids) validDatabase(id); };

  function numbers(ids) {
    for (const id of ids) {
      const property = [...database(id).fields].find(([path, field]) => field.value === 'unique_id' && /^properties\/[^/]+\/type$/.test(path) && value(database(id), path.replace(/type$/, '~')) !== undefined); if (!property) continue; const path = pathOf('values', splitPath(property[0])[1]); flush();
      const rows = db.prepare("SELECT key,json_extract(data,?) AS number,json_extract(data,'$.f.createdAt') AS created FROM remote_sync_state WHERE kind='row' AND parent=? AND place!=2").all(`$.f.${JSON.stringify(path)}`, id).filter(row => Number.isInteger(row.number)), top = rows.reduce((max, row) => Math.max(max, row.number), 0), used = new Set(), again = [];
      rows.sort((a, b) => String(a.created || '') < String(b.created || '') ? -1 : String(a.created || '') > String(b.created || '') ? 1 : a.key < b.key ? -1 : 1); for (const row of rows) if (used.has(row.number)) again.push(row.key); else used.add(row.number);
      let next = Math.max(Number(value(database(id), 'nextUniqueId')) || 1, top + 1); for (const key of again) put(load(key), path, next++); if (next !== value(database(id), 'nextUniqueId')) put(database(id), 'nextUniqueId', next);
    }
  }
  /** Both sides of a two-way relation say the same; a relation to one page holds one page; sub-items form no circle. */
  function relations(rows) {
    const entries = (row, base) => { const list = new Map(), marker = row.fields.get(base), on = isList(marker?.value); for (const [path, field] of row.fields) if (path.startsWith(`${base}/`)) { const alive = on && field.value !== undefined; list.set(splitPath(path.slice(base.length + 1))[0], { alive, stamp: !on && marker && later(marker.stamp, field.stamp) > 0 ? marker.stamp : field.stamp, path, order: field.value }); } return list; };
    const usable = row => there(row) && !value(row, 'trash') && (!value(row, 'pageId') || (there(page(value(row, 'pageId'))) && !value(page(value(row, 'pageId')), 'trash') && value(page(value(row, 'pageId')), 'parent') === rowParts(row.key)[0]));
    const rowOf = (target, ref) => { const direct = load(`row:${target}/${ref}`); if (direct) return direct; const key = rowsOfPage(ref).find(item => rowParts(item)[0] === target); return key ? load(key) : null; }, refOf = row => value(row, 'pageId') || rowParts(row.key)[1];
    const add = (row, base, ref) => { if (!isList(value(row, base))) put(row, base, []); const last = [...entries(row, base).values()].filter(entry => entry.alive).reduce((max, entry) => entry.order > max ? entry.order : max, ''); put(row, `${base}/${pathOf(ref)}`, between(last || null, null)); };
    const byDatabase = new Map(), specs = id => { if (!byDatabase.has(id)) { const found = treeOf(database(id)?.fields || new Map()).children.get('properties'); byDatabase.set(id, (found ? [...found.children] : []).filter(([, node]) => node.children.get('type')?.value === 'relation' && node.children.get('~')?.value !== undefined).map(([key, node]) => ({ id: splitPath(key)[0], target: node.children.get('target')?.value, inverse: node.children.get('inverse')?.value, one: node.children.get('limit')?.value === 'one' }))); } return byDatabase.get(id); };
    for (const key of rows) {
      const row = load(key), [id] = rowParts(key), all = specs(id), changed = paths().get(key), live = usable(row); if (!all.length || !there(row)) continue; const moved = ['pageId', 'gone', 'trash', '~'].some(path => changed?.has(path)) || !live || (value(row, 'pageId') && ['trash', 'gone', 'parent', 'kind'].some(path => paths().get(`page:${value(row, 'pageId')}`)?.has(path)));
      for (const property of all) {
        const base = pathOf('values', property.id); if (!moved && ![...changed || []].some(path => path === base || path.startsWith(`${base}/`))) continue; const list = entries(row, base);
        if (property.one && live) { const alive = [...list.values()].filter(entry => entry.alive).sort((a, b) => later(b.stamp, a.stamp)); for (const entry of alive.slice(1)) { put(row, entry.path, undefined); entry.alive = false; entry.stamp = row.fields.get(entry.path).stamp; } }
        const other = property.inverse && specs(property.target).find(item => item.id === property.inverse); if (!other) continue; const mirror = pathOf('values', other.id);
        for (const [ref, entry] of list) {
          const partner = rowOf(property.target, ref); if (!partner) continue; if (!usable(partner)) { if (entry.alive && live) put(row, entry.path, undefined); continue; } const theirs = entries(partner, mirror), names = [refOf(row), rowParts(key)[1]], back = names.map(name => theirs.get(name)).filter(Boolean), aliveBack = back.find(item => item.alive), newest = back.sort((a, b) => later(b.stamp, a.stamp))[0];
          if (!live) { if (aliveBack) put(partner, aliveBack.path, undefined); continue; } if (Boolean(aliveBack) === entry.alive) continue;
          if (entry.alive) { if (newest && later(newest.stamp, entry.stamp) > 0) put(row, entry.path, undefined); else add(partner, mirror, refOf(row)); } else if (later(entry.stamp, aliveBack.stamp) > 0) put(partner, aliveBack.path, undefined); else add(row, base, ref);
        }
      }
      const up = value(database(id), 'subitems')?.parent, parentsOf = item => up && item ? [...entries(item, pathOf('values', up)).values()].filter(entry => entry.alive) : [];
      if (up && live && (moved || [...changed || []].some(path => path.startsWith(pathOf('values', up))))) { const chain = []; let at = row; while (at && !chain.some(link => link.row === at)) { const [entry] = parentsOf(at); chain.push({ row: at, entry }); at = entry && rowOf(id, splitPath(entry.path)[2]); } if (at) { const circle = chain.slice(chain.findIndex(link => link.row === at)).filter(link => link.entry).sort((a, b) => later(b.entry.stamp, a.entry.stamp)); if (circle[0]) put(circle[0].row, circle[0].entry.path, undefined); } }
    }
  }

  /** The first tab of the sidebar stays the first, and there are at most six: the newest ones over that number go. */
  function sidebar() {
    const entity = touched().has('ws:tabs') && load('ws:tabs'); if (!entity) return; const places = [...entity.fields].filter(([path, field]) => /^value\/[^/]+\/~$/.test(path) && field.value !== undefined).sort(([, a], [, b]) => a.value < b.value ? -1 : a.value > b.value ? 1 : 0), main = places.find(([path]) => path === 'value/main/~'); if (!main) return;
    const first = places.filter(entry => entry !== main).map(([, field]) => field.value).sort()[0]; if (first !== undefined && main[1].value >= first) put(entity, 'value/main/~', between(null, first));
    for (const [path] of places.filter(entry => entry !== main).sort(([, a], [, b]) => later(a.stamp, b.stamp)).slice(5)) put(entity, path, undefined);
  }
  return () => {
    for (let round = 0; round < 12; round++) {
      // A record that came back counts as there from now on.
      for (const key of touched()) { const entity = load(key); if (entity && entity.place === GONE && !isGone(entity) && entity.fields.size) place(entity, 0); }
      const list = [...touched()], before = [...paths().values()].reduce((sum, set) => sum + set.size, 0) + list.length;
      deletions(list); trash([...touched()]); tree([...touched()]); sidebar(); databases([...touched()]); rowsAndPages([...touched()]);
      const rows = new Set(), ids = new Set(); for (const key of touched()) { const entity = load(key); if (entity?.kind === 'row') { rows.add(key); if (database(rowParts(key)[0])) ids.add(rowParts(key)[0]); } if (entity?.kind === 'page') for (const row of rowsOfPage(idOf(key))) rows.add(row); if (entity?.kind === 'db' && there(entity)) ids.add(idOf(key)); }
      numbers([...ids].filter(id => there(database(id)))); relations(rows);
      if ([...paths().values()].reduce((sum, set) => sum + set.size, 0) + touched().size === before) return;
    }
  };
}
