// Rows and their pages: adding from templates, duplicating, moving, removing and restoring, one or many at a time.
import { createHash, randomUUID } from 'node:crypto';
import { activeView } from './stored-page.mjs';
import { groupValue, valuesFromFilter, viewGrouping } from './database-engine.mjs';
import { coerceValue, computedTypes, dateText, dayText, displayValue, formatDate } from './database-values.mjs';
const listOf = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];

/** Relations of a copied database: a mirror in a database that was not copied still belongs to the original. */
export const detachCopy = (database, ids) => ({ ...database, properties: database.properties.map(property => { if (property.type !== 'relation' || !property.inverse || [...ids.values()].includes(property.target)) return property; const { inverse, ...rest } = property; return rest; }) });

/** The same id on every computer for the same words, so that a page two of them made while apart is one page after the sync. */
export const seeded = text => createHash('sha256').update(text).digest('hex').slice(0, 32).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, '$1-$2-5$3-a$4-$5');
export const seededId = /^[\da-f]{8}-[\da-f]{4}-5[\da-f]{3}-a[\da-f]{3}-[\da-f]{12}$/;
export function createDatabaseRows(context, writer) {
  const { storage, find, commit, databases } = context;
  const now = () => new Date();
  const remapper = ids => { const visit = value => typeof value === 'string' ? ids.get(value) || (value.includes('localflow-note://') ? value.replace(/localflow-note:\/\/([\w-]+)/g, (full, id) => ids.has(id) ? `localflow-note://${ids.get(id)}` : full) : value) : Array.isArray(value) ? value.map(visit) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visit(item)])) : value; return visit; };
  // @today, @now and @me in template texts; nodes with attrs.dynamic get attrs.start or attrs.id and attrs.label.
  const dynamic = () => {
    const date = now(), day = { start: dayText(date) }, time = { start: dateText(new Date(date).setSeconds(0, 0)) }, name = writer.me().name, texts = { today: formatDate(day, { dateFormat: 'full' }), now: formatDate(time, { dateFormat: 'full' }), me: name };
    const text = value => value.includes('@') ? value.replace(/(?<![\w@.])@(today|now|me)\b/g, (_, word) => texts[word]) : value;
    const visit = value => { if (Array.isArray(value)) return value.map(visit); if (!value || typeof value !== 'object') return value; const next = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'text' && typeof item === 'string' ? text(item) : key === 'content' ? visit(item) : item])); if (texts[value.attrs?.dynamic]) { const { dynamic: kind, ...attrs } = value.attrs; next.attrs = kind === 'me' ? { ...attrs, id: 'me', label: name } : { ...attrs, start: (kind === 'now' ? time : day).start, label: texts[kind] }; } return next; };
    const value = item => typeof item === 'string' ? text(item) : Array.isArray(item) ? item.map(value).flat() : item?.me ? [{ id: 'me', name }] : item?.now ? time : item?.relative === 'today' ? day : item && typeof item === 'object' && typeof item.start === 'string' && ['@today', '@now'].includes(item.start) ? (item.start === '@now' ? time : day) : item;
    return { text, document: visit, value };
  };
  /** Copies a page with everything below it. fill replaces the dynamic parts of a template. */
  function copyPage(source, { label, fill, ids = new Map(), id: newId, seed } = {}) {
    const allocate = item => { if (!ids.has(item.id)) ids.set(item.id, item === source && newId ? newId : seed ? seeded(`${seed}/${item.id}`) : randomUUID()); (item.children || []).forEach(allocate); }; allocate(source);
    const remap = remapper(ids), stamp = now().toISOString();
    const copy = item => {
      const presentation = item.presentation ? { ...item.presentation } : undefined; if (item === source) delete presentation?.template; else if (presentation?.template) presentation.template = ids.get(presentation.template) || presentation.template;
      const next = { ...structuredClone({ ...item, children: undefined }), id: ids.get(item.id), children: (item.children || []).map(copy), updatedAt: stamp }; if (presentation && Object.keys(presentation).length) next.presentation = presentation; else delete next.presentation; if (item === source) delete next.presentation?.locked;
      next.label = item === source && label !== undefined ? label : fill ? fill.text(item.label) : item.label;
      if (item.kind === 'note') { const old = storage.read(item.id), text = fill ? fill.text : value => value, content = text(remap(old.content)); storage.write(next.id, content); storage.writeRich(next.id, { document: old.rich.document ? remap(fill ? fill.document(old.rich.document) : old.rich.document) : null, html: old.rich.html ? text(remap(old.rich.html)) : null }); }
      if (item.kind === 'database') { const { revision, ...database } = databases.read(item.id); databases.create(next.id, detachCopy(remap(database), ids)); }
      return next;
    };
    return copy(source);
  }
  function resolveTemplate(database, view, templateId) {
    if (templateId === 'none') return null; const wanted = templateId || view?.defaultTemplate || database.defaultTemplate; if (!wanted || wanted === 'none') return null;
    const template = database.templates?.find(item => item.id === wanted); if (template) return template; if (templateId && find(templateId)?.kind === 'note') return { pageId: templateId, values: {} }; if (templateId) throw new Error('Template not found.'); return null;
  }
  const defaults = database => Object.fromEntries(database.properties.filter(property => property.defaultValue !== undefined && property.defaultValue !== null && !computedTypes.includes(property.type)).map(property => [property.id, property.defaultValue]));
  const titleOf = database => database.properties.find(property => property.type === 'title').id;
  const clip = value => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'Untitled';
  /** Position beside another row, in steps for several rows. */
  function places(id, count, { beforeId, afterId } = {}) {
    if (!beforeId && !afterId) return []; const anchor = storage.database.row(id, beforeId || afterId); if (!anchor) return [];
    const near = storage.db.prepare(`SELECT position FROM database_rows WHERE database_id=? AND position${beforeId ? '<' : '>'}? ORDER BY position ${beforeId ? 'DESC' : ''} LIMIT 1`).get(id, anchor.position)?.position ?? anchor.position + (beforeId ? -1 : 1);
    const low = beforeId ? near : anchor.position, step = Math.abs(anchor.position - near) / (count + 1); return Array.from({ length: count }, (_, i) => low + step * (i + 1));
  }
  /** entries: [{label?, values?, templateId?, content?, document?, html?, presentation?, row?, seed?}]. One write for all of them. */
  function addRows(id, entries, { view, options = {}, place } = {}) {
    const database = writer.metadata(id), parent = find(id), title = titleOf(database), rows = [], positions = places(id, entries.length, place); let fill;
    if (database.linked) throw new Error('This page only shows other databases. Add the row in its source.');
    entries.forEach((entry, index) => {
      const template = resolveTemplate(database, view, entry.templateId), pageId = entry.seed ? seeded(entry.seed) : randomUUID(); let item; const isTemplate = Boolean(template?.id); if (isTemplate) fill ||= dynamic();
      const resolve = values => { fill ||= dynamic(); return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, fill.value(value)])); };
      const values = { ...resolve(defaults(database)), ...(isTemplate ? resolve(template.values) : {}), ...entry.values };
      const name = clip(displayValue(entry.label ?? entry.values?.[title]) || (isTemplate && template.title ? fill.text(template.title) : '') || displayValue(values[title])); values[title] = name;
      const source = template && find(template.pageId);
      if (source?.kind === 'note' && entry.content === undefined && !entry.document) item = copyPage(source, { label: name, fill: isTemplate ? fill : undefined, id: pageId, seed: entry.seed });
      else { item = { id: pageId, kind: 'note', label: name, children: [], updatedAt: now().toISOString(), ...(entry.presentation ? { presentation: entry.presentation } : {}) }; storage.write(pageId, entry.content || ''); storage.writeRich(pageId, { document: entry.document || null, html: entry.html || null }); }
      (parent.children ||= []).push(item); rows.push({ id: pageId, pageId, values, ...(positions.length ? { position: positions[index] } : {}) });
    });
    if (!rows.length) return { revision: database.revision, rowIds: [] };
    commit(rows.length === 1 ? [rows[0].id] : []); const result = writer.write({ id, revision: database.revision, insertRows: rows }, options);
    return { revision: result.revision, rowIds: rows.map(row => row.id) };
  }
  /** A new row in a view takes the values its filter and group ask for. */
  function add(value) {
    const holder = writer.metadata(value.containerId || value.id), known = holder.views.some(view => view.id === value.viewId), active = known ? activeView(storage, { id: holder.id, viewId: value.viewId, view: value.view }, writer.env()) : null; if (active?.missing) throw new Error('The database shown here was deleted.');
    const id = active?.source.id || value.id, database = writer.metadata(id), view = active?.view, scope = { me: writer.me(), pageId: value.pageId, properties: database.properties, now: Date.now() }, values = view ? valuesFromFilter(view.filter, database.properties, scope) : {};
    const put = (grouping, key) => { const property = database.properties.find(item => item.id === grouping?.property), next = key === undefined ? undefined : groupValue(property, grouping, key, scope); if (next !== undefined && !computedTypes.includes(property.type)) values[property.id] = next; };
    if (view) { put(viewGrouping(view), value.group); put(view.subgroup, value.subgroup); }
    if (value.parentRow && database.subitems) { const row = storage.database.rows(id, [value.parentRow])[0]; if (row) values[database.subitems.parent] = [row.pageId || row.id]; }
    // value.rows: many rows at once, such as lines pasted from a spreadsheet; they are one write.
    const many = Array.isArray(value.rows); if (many && (!value.rows.length || value.rows.length > 10000 || value.rows.some(row => !row || typeof row !== 'object'))) throw new Error('Invalid rows.');
    const entries = many ? value.rows.map(row => ({ label: row.label, values: { ...values, ...row.values }, templateId: value.templateId })) : [{ label: value.label, values: { ...values, ...value.values }, templateId: value.templateId }];
    const result = addRows(id, entries, { view, place: value }); return { ...result, rowId: result.rowIds[0], pageId: result.rowIds[0], id };
  }
  const readRows = (id, ids) => { const rows = storage.database.rows(id, ids), wanted = new Map(rows.flatMap(row => [[row.id, row], [row.pageId, row]])); return [...new Set(ids.map(value => wanted.get(value)).filter(Boolean))]; };
  /** The rows and all their sub-items, parents first. */
  function withSubitems(id, ids) {
    const database = writer.metadata(id), result = new Map(), visit = list => { for (const row of readRows(id, list)) if (!result.has(row.id)) { result.set(row.id, row); if (database.subitems) visit(listOf(row.values[database.subitems.children])); } }; visit(ids); return [...result.values()];
  }
  function duplicate(id, revision, ids, { options } = {}) {
    const database = writer.metadata(id); if (revision && revision !== database.revision) throw new Error('This database changed elsewhere. Reload before saving.');
    const top = new Set(readRows(id, ids).map(row => row.id)), rows = withSubitems(id, ids), title = titleOf(database), copies = new Map(rows.map(row => [row.id, randomUUID()])), refs = new Map(rows.flatMap(row => [[row.id, copies.get(row.id)], [row.pageId, copies.get(row.id)]])), parent = find(id), inserted = [];
    // Copies of a page that may be linked only once must not take the link away from the original.
    const once = new Set(database.properties.filter(property => property.type === 'relation' && property.inverse && storage.database.exists(property.target) && storage.database.metadata(property.target).properties.find(item => item.id === property.inverse)?.limit === 'one').map(property => property.id));
    const nested = row => !top.has(row.id) || (database.subitems && listOf(row.values[database.subitems.parent]).some(ref => refs.has(ref)));
    for (const row of rows) {
      const values = structuredClone(row.values), name = nested(row) ? clip(displayValue(values[title])) : `${clip(displayValue(values[title])).slice(0, 293)} (copy)`; values[title] = name;
      for (const property of database.properties) if (property.type === 'relation') { const list = listOf(values[property.id]); if (!list.length) continue; values[property.id] = property.target === id ? list.map(ref => refs.get(ref) || (once.has(property.id) ? null : ref)).filter(Boolean) : once.has(property.id) ? [] : list; }
      const source = find(row.pageId), newId = copies.get(row.id); if (source?.kind === 'note') (parent.children ||= []).push(copyPage(source, { label: name, id: newId }));
      const position = nested(row) ? undefined : places(id, 1, { afterId: row.id })[0]; inserted.push({ id: newId, ...(source ? { pageId: newId } : {}), values, ...(position !== undefined ? { position } : {}) });
    }
    if (!inserted.length) return { revision: database.revision, rowIds: [] }; commit(); const result = writer.write({ id, revision: database.revision, insertRows: inserted }, options); return { revision: result.revision, rowIds: [...top].map(row => copies.get(row)) };
  }
  function remove(id, revision, ids, options = {}) {
    const database = writer.metadata(id); if (revision && revision !== database.revision) throw new Error('This database changed elsewhere. Reload before saving.');
    const rows = withSubitems(id, ids), stamp = now().toISOString(), detached = new Set(), parent = find(id), title = titleOf(database), { state } = context; if (!rows.length) return { revision: database.revision, removed: [] };
    for (const row of rows) {
      const position = storage.database.row(id, row.id).position, item = row.pageId && find(row.pageId);
      if (item && context.parentOf(item.id)?.id === id) { (state.trash ||= []).push({ item: structuredClone(item), parentId: id, deletedAt: stamp, row: { ...row, position } }); detached.add(item.id); }
      else storage.db.prepare("INSERT OR REPLACE INTO database_deleted VALUES(?,'row',?,?,?,?)").run(id, row.id, Date.parse(stamp), JSON.stringify({ ...row, position }), JSON.stringify(displayValue(row.values[title]) || 'Untitled'));
    }
    if (detached.size) parent.children = parent.children.filter(item => !detached.has(item.id)); const result = writer.write({ id, revision: database.revision, deleteRows: rows.map(row => row.id) }, options); if (detached.size) commit(); return { revision: result.revision, removed: rows.map(row => row.id) };
  }
  function archived(id) {
    writer.metadata(id); const { state } = context;
    return [...(state.trash || []).filter(entry => entry.parentId === id && entry.row).map(({ item, deletedAt, row }) => ({ id: row.id, pageId: item.id, label: item.label, deletedAt })), ...storage.db.prepare("SELECT id,deleted,data FROM database_deleted WHERE database_id=? AND kind='row'").all(id).map(entry => ({ id: entry.id, label: JSON.parse(entry.data), deletedAt: new Date(entry.deleted).toISOString() }))].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }
  /** Restores rows with the sub-items that were removed together with them. */
  function restore(id, ids, options = {}) {
    const database = writer.metadata(id), { state } = context, wanted = new Set(ids), entries = (state.trash || []).filter(entry => entry.parentId === id && entry.row), chosen = new Set(), rows = [];
    const take = entry => { if (chosen.has(entry)) return; chosen.add(entry); if (database.subitems) for (const child of entries) if (child.deletedAt === entry.deletedAt && listOf(child.row.values[database.subitems.parent]).some(ref => ref === entry.item.id || ref === entry.row.id)) take(child); };
    for (const entry of entries) if (wanted.has(entry.item.id) || wanted.has(entry.row.id)) take(entry);
    for (const entry of chosen) { if (find(entry.item.id)) throw new Error('This page is already back.'); (find(id).children ||= []).push(entry.item); rows.push(entry.row); }
    for (const entry of storage.db.prepare("SELECT id,payload FROM database_deleted WHERE database_id=? AND kind='row'").all(id)) if (wanted.has(entry.id)) { rows.push(JSON.parse(entry.payload)); storage.db.prepare("DELETE FROM database_deleted WHERE database_id=? AND kind='row' AND id=?").run(id, entry.id); }
    if (!rows.length) throw new Error('These rows are not in the trash.');
    if (chosen.size) { state.trash = state.trash.filter(entry => !chosen.has(entry)); commit(); } return { revision: writer.write({ id, revision: database.revision, insertRows: rows }, { automations: false, ...options }).revision };
  }
  /** Moves rows with their pages to another database; values go to the property with the same name. */
  function move(id, revision, ids, targetId) {
    const source = writer.metadata(id), target = writer.metadata(targetId); if (revision && revision !== source.revision) throw new Error('This database changed elsewhere. Reload before moving.'); if (id === targetId || target.linked) throw new Error('Invalid row or destination.');
    const rows = withSubitems(id, ids), title = titleOf(target), options = new Map(), from = find(id), to = find(targetId), moved = new Set(rows.map(row => row.pageId).filter(Boolean)), inserted = [];
    if (!rows.length) throw new Error('Invalid row or destination.');
    const own = new Map([[source.subitems?.parent, target.subitems?.parent], [source.subitems?.children, target.subitems?.children]].filter(pair => pair[0] && pair[1]));
    for (const row of rows) {
      let pageId = row.pageId; const label = clip(displayValue(row.values[titleOf(source)])); if (!pageId || !find(pageId)) { pageId = randomUUID(); storage.write(pageId, ''); storage.writeRich(pageId, { document: null, html: null }); (to.children ||= []).push({ id: pageId, kind: 'note', label, children: [], updatedAt: now().toISOString() }); }
      const values = { [title]: label };
      for (const property of source.properties) {
        const other = own.has(property.id) ? target.properties.find(item => item.id === own.get(property.id)) : target.properties.find(item => item.name === property.name && item.type !== 'title'), value = row.values[property.id]; if (!other || property.type === 'title' || computedTypes.includes(other.type) || computedTypes.includes(property.type) || value == null) continue;
        if (property.type === 'relation' && !own.has(property.id) && (other.type !== 'relation' || other.target !== property.target)) continue; const next = coerceValue(other, value, property); if (next == null) continue; values[other.id] = next;
        if (['select', 'multi_select', 'status'].includes(other.type)) { if (!options.has(other.id)) options.set(other.id, new Set()); for (const name of listOf(next)) options.get(other.id).add(name); }
      }
      inserted.push({ id: pageId, pageId, values, createdAt: row.createdAt || find(row.pageId)?.updatedAt, createdBy: row.createdBy });
    }
    const items = from.children.filter(item => moved.has(item.id)); from.children = from.children.filter(item => !moved.has(item.id)); (to.children ||= []).push(...items); commit();
    const properties = withOptions(target.properties, options);
    writer.write({ id, revision: source.revision, deleteRows: rows.map(row => row.id) }, { automations: false }); writer.write({ id: targetId, revision: writer.revision(targetId), ...(properties !== target.properties ? { properties } : {}), insertRows: inserted }, { internal: true });
    return { revision: writer.revision(id) };
  }
  return { add, addRows, copyPage, duplicate, remove, restore, archived, move, readRows, withSubitems, titleOf, clip, dynamic, places };
}
const palette = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
/** Properties with the missing option names added; the same array when nothing is missing. */
export function withOptions(properties, names) {
  let changed = false;
  const next = properties.map(property => { const wanted = names.get(property.id); if (!wanted) return property; const known = new Set((property.options || []).map(option => option.name)), added = [...wanted].filter(name => name && !known.has(name)); if (!added.length) return property; changed = true; return { ...property, options: [...(property.options || []), ...added.map((name, index) => ({ name, color: palette[(known.size + index) % palette.length], ...(property.type === 'status' ? { group: 'todo' } : {}) }))] }; });
  return changed ? next : properties;
}
