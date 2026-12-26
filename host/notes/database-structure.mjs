// Features that change the shape of databases: two-way relations, type changes, sub-items, dependencies, tasks, sprints, sources and copies.
import { randomUUID } from 'node:crypto';
import { coerceValue, computedTypes, convertible, dayKey, dayText, isEmpty, shiftDay, statusGroup, weekday } from './database-values.mjs';
import { storedResolver } from './stored-page.mjs';
import { detachCopy, withOptions } from './database-rows.mjs';
const listOf = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
const uid = () => randomUUID();
const freeName = (properties, name) => { const names = new Set(properties.map(property => property.name)); let next = name, n = 2; while (names.has(next)) next = `${name} ${n++}`; return next; };

export function createDatabaseStructure(context, writer, rows) {
  const { storage, find, commit, databases, parentOf } = context;
  const read = (id, revision) => { const database = writer.metadata(id); if (revision !== undefined && revision !== database.revision) throw new Error('This database changed elsewhere. Reload before saving.'); if (database.locked) throw new Error('Unlock this database before changing its properties or views.'); return database; };
  const everyRow = id => storage.db.prepare('SELECT payload FROM database_rows WHERE database_id=? ORDER BY position').all(id).map(entry => JSON.parse(entry.payload));
  const save = (id, patch, options = {}) => writer.write({ id, revision: writer.revision(id), ...patch }, { internal: true, automations: false, ...options });
  const newDatabase = (parentId, name, value) => {
    const parent = parentId ? find(parentId) : null; if (parentId && !parent) throw new Error('Choose a notes folder or page.'); const inside = parent?.kind === 'database' ? null : parent;
    const item = { id: uid(), kind: 'database', label: rows.clip(name), children: [], updatedAt: new Date().toISOString() }; databases.create(item.id, { ...value, id: item.id }); (inside ? (inside.children ||= []) : context.state.items).push(item); commit([item.id]); return item;
  };
  function twoWay({ id, revision, property: propertyId, name, enabled = true }) {
    const database = read(id, revision), property = database.properties.find(item => item.id === propertyId && item.type === 'relation'); if (!property) throw new Error('Choose a relation.'); if (!writer.exists(property.target)) throw new Error('The linked database is missing.');
    const target = storage.database.metadata(property.target), mirror = property.inverse && target.properties.find(item => item.id === property.inverse), same = target.id === id;
    if (!enabled) {
      const { inverse, ...rest } = property, properties = database.properties.filter(item => !same || item.id !== inverse).map(item => item.id === property.id ? rest : item);
      save(id, { properties }); if (!same && mirror) save(target.id, { properties: writer.metadata(target.id).properties.filter(item => item.id !== inverse) }); return { revision: writer.revision(id) };
    }
    if (mirror) return { revision: database.revision, inverse: mirror.id };
    const inverse = { id: uid(), name: freeName(target.properties, name?.trim() || (same ? `Related to ${property.name}` : find(id)?.label || 'Related')), type: 'relation', target: id, inverse: property.id };
    const own = database.properties.map(item => item.id === property.id ? { ...item, inverse: inverse.id } : item), links = new Map();
    for (const row of everyRow(id)) for (const linked of storage.database.rows(target.id, listOf(row.values[property.id]))) { if (!links.has(linked.id)) links.set(linked.id, []); links.get(linked.id).push(row.pageId || row.id); }
    const filled = [...links].map(([row, values]) => ({ id: row, values: { [inverse.id]: values } }));
    if (same) save(id, { properties: [...own, inverse], rows: filled }, { plain: true, quiet: true }); else { save(target.id, { properties: [...target.properties, inverse], rows: filled }, { plain: true, quiet: true }); save(id, { properties: own }, { plain: true }); }
    return { revision: writer.revision(id), inverse: inverse.id };
  }
  function convert({ id, revision, property: propertyId, type, target, preview = false }) {
    const database = read(id, revision), from = database.properties.find(item => item.id === propertyId); if (!from) throw new Error('Property not found.'); if (from.type === 'title' || !convertible.includes(type)) throw new Error('This property cannot change its type.');
    if (type === 'relation' && !writer.exists(target || from.target)) throw new Error('Choose the database to link to.'); if (type === 'unique_id' && from.type !== type && database.properties.some(item => item.type === 'unique_id')) throw new Error('A database can have one ID property.');
    const keep = ['id', 'name', 'icon', 'description', 'pageVisibility'], choices = ['select', 'multi_select', 'status'], to = { ...Object.fromEntries(keep.filter(key => from[key] !== undefined).map(key => [key, from[key]])), type, ...(choices.includes(type) ? { options: choices.includes(from.type) ? structuredClone(from.options || []) : [] } : {}), ...(type === 'relation' ? { target: target || from.target } : {}), ...(type === 'number' && ['formula', 'rollup'].includes(from.type) ? { numberFormat: from.numberFormat, decimals: from.decimals, display: from.display } : {}), ...(type === 'date' ? { dateFormat: from.dateFormat, timeFormat: from.timeFormat } : {}) };
    if (type === 'status' && !to.options.length) to.options = [{ name: 'Not started', color: 'gray', group: 'todo' }, { name: 'In progress', color: 'blue', group: 'in_progress' }, { name: 'Done', color: 'green', group: 'complete' }];
    if (type === 'status') to.options = to.options.map(option => ({ ...option, group: statusGroup(to, option.name) }));
    const all = everyRow(id), resolver = storedResolver(storage, writer.env()), names = new Map([[to.id, new Set()]]), changes = []; let converted = 0, lost = 0; resolver.prepare(id, all, [resolver.database(id).byId.get(from.id)]);
    let titles; const page = title => { if (!titles) { titles = new Map(); const column = `$.values.${JSON.stringify(rows.titleOf(storage.database.metadata(to.target)))}`; for (const row of storage.db.prepare("SELECT id,json_extract(payload,'$.pageId') AS page,json_extract(payload,?) AS title FROM database_rows WHERE database_id=? ORDER BY position DESC").all(column, to.target)) titles.set(String(row.title || '').toLocaleLowerCase(), row.page || row.id); } return titles.get(title.trim().toLocaleLowerCase()); };
    for (const row of all) {
      const old = resolver.get(id, row, from.id); if (isEmpty(old) || old === false && from.type === 'checkbox') { if (row.values[from.id] !== undefined) changes.push({ id: row.id, values: { [from.id]: type === 'checkbox' ? false : null } }); continue; }
      const next = computedTypes.includes(type) ? null : coerceValue(to, old, from, { label: ref => resolver.label(from.target, ref), ...(type === 'relation' ? { page } : {}) });
      if (isEmpty(next) || (Array.isArray(old) && old.length > listOf(next).length && !['text'].includes(type))) lost++; else converted++; if (choices.includes(type)) for (const name of listOf(next)) names.get(to.id).add(name); changes.push({ id: row.id, values: { [from.id]: next } });
    }
    if (preview) return { revision: database.revision, converted, lost };
    const properties = withOptions(database.properties.map(item => item.id === from.id ? to : item), names); return { revision: save(id, { properties, rows: changes }).revision, converted, lost };
  }
  /** Two relations of a database to itself that mirror each other. */
  function selfPair(database, names, existing, limit) {
    let properties = database.properties, first = existing && properties.find(item => item.id === existing && item.type === 'relation' && item.target === database.id); if (existing && !first) throw new Error('Choose a relation to the same database.');
    first ||= properties.find(item => item.type === 'relation' && item.target === database.id && item.name === names[0] && properties.some(other => other.id === item.inverse && other.inverse === item.id));
    if (first?.inverse && properties.some(item => item.id === first.inverse)) return { properties: properties.map(item => item.id === first.id && limit ? { ...item, limit: 'one' } : item), first: first.id, second: first.inverse };
    if (first) { const result = twoWay({ id: database.id, property: first.id, name: names[1] }); properties = writer.metadata(database.id).properties; return { properties: properties.map(item => item.id === first.id && limit ? { ...item, limit: 'one' } : item), first: first.id, second: result.inverse }; }
    const a = uid(), b = uid(); properties = [...properties, { id: a, name: freeName(properties, names[0]), type: 'relation', target: database.id, inverse: b, ...(limit ? { limit: 'one' } : {}) }]; return { properties: [...properties, { id: b, name: freeName(properties, names[1]), type: 'relation', target: database.id, inverse: a }], first: a, second: b };
  }
  const hideInViews = (views, ids, properties, database) => views.map(view => view.sourceId && view.sourceId !== database.id ? view : { ...view, visible: (view.visible || properties.map(item => item.id)).filter(id => !ids.includes(id)) });
  function subitems({ id, revision, enabled, parent }) {
    const database = read(id, revision); if (!enabled) return { revision: save(id, { metadata: { subitems: null } }).revision }; if (database.subitems && !parent) return { revision: database.revision };
    const pair = selfPair(database, ['Parent item', 'Sub-items'], parent, true), current = writer.metadata(id), added = pair.properties.filter(item => !current.properties.some(old => old.id === item.id)).map(item => item.id);
    return { revision: save(id, { properties: pair.properties, ...(added.length ? { views: hideInViews(current.views, added, current.properties, current) } : {}), metadata: { subitems: { parent: pair.first, children: pair.second } } }).revision };
  }
  function dependencies({ id, revision, enabled, blockedBy, shift, avoidWeekends, dateProperty }) {
    const database = read(id, revision); if (!enabled) return { revision: save(id, { metadata: { dependencies: null } }).revision };
    const pair = database.dependencies && !blockedBy ? { properties: database.properties, first: database.dependencies.blockedBy, second: database.dependencies.blocking } : selfPair(database, ['Blocked by', 'Blocking'], blockedBy, false), old = database.dependencies || {};
    if (dateProperty && !pair.properties.some(item => item.id === dateProperty && item.type === 'date')) throw new Error('Choose a date property.');
    const value = { blockedBy: pair.first, blocking: pair.second, shift: shift || old.shift || 'overlap', avoidWeekends: avoidWeekends ?? old.avoidWeekends ?? false, ...(dateProperty || old.dateProperty ? { dateProperty: dateProperty || old.dateProperty } : {}) };
    return { revision: save(id, { ...(pair.properties !== database.properties ? { properties: pair.properties } : {}), metadata: { dependencies: value } }).revision };
  }
  const statusOptions = () => [{ name: 'Not started', color: 'gray', group: 'todo' }, { name: 'In progress', color: 'blue', group: 'in_progress' }, { name: 'Done', color: 'green', group: 'complete' }];
  function tasks({ id, revision, enabled }) {
    const database = read(id, revision); if (!enabled) return { revision: save(id, { properties: database.properties.filter(property => property.source !== 'tasks') }).revision };
    // Values of an earlier try come back with their properties.
    for (const entry of storage.db.prepare("SELECT id,payload FROM database_deleted WHERE database_id=? AND kind='property'").all(id)) { const property = JSON.parse(entry.payload); if (property.source === 'tasks' && !writer.metadata(id).properties.some(item => item.type === property.type)) save(id, { restoreProperty: entry.id }); }
    const { properties } = writer.metadata(id), missing = [['status', 'Status', { options: statusOptions(), defaultValue: 'Not started' }], ['person', 'Assignee', {}], ['date', 'Due date', {}]].filter(([type]) => !properties.some(property => property.type === type)), next = [...properties];
    for (const [type, name, extra] of missing) next.push({ id: uid(), name: freeName(next, name), type, source: 'tasks', ...extra });
    return { revision: missing.length ? save(id, { properties: next }).revision : writer.revision(id) };
  }
  // ---------- sprints ----------
  const sprintParts = (database, sprints = storage.database.metadata(database.sprints.databaseId)) => ({ sprints, status: sprints.properties.find(property => property.type === 'status'), dates: sprints.properties.find(property => property.type === 'date'), title: rows.titleOf(sprints) });
  function sprints({ id, revision, enabled, weeks, startDay, unfinished, automatic, label }) {
    const database = read(id, revision); if (!enabled) return { revision: save(id, { metadata: { sprints: null } }).revision };
    if (database.sprints) return { revision: save(id, { metadata: { sprints: { ...database.sprints, ...(weeks ? { weeks } : {}), ...(startDay ? { startDay } : {}), ...(unfinished ? { unfinished } : {}), ...(automatic !== undefined ? { automatic } : {}) } } }).revision, databaseId: database.sprints.databaseId };
    const setting = { weeks: weeks || 2, startDay: startDay || 1, unfinished: unfinished || 'next', automatic: automatic ?? false }, relation = uid(), mirror = uid(), status = uid(), dates = uid();
    tasks({ id, enabled: true });
    const item = newDatabase(parentOf(id)?.id, label?.trim() || `${find(id).label} – Sprints`, { properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: status, name: 'Status', type: 'status', defaultValue: 'Planned', options: [{ name: 'Planned', color: 'gray', group: 'todo' }, { name: 'Current', color: 'blue', group: 'in_progress' }, { name: 'Done', color: 'green', group: 'complete' }] }, { id: dates, name: 'Dates', type: 'date' }, { id: mirror, name: 'Tasks', type: 'relation', target: id, inverse: relation }], views: [{ id: uid(), name: 'Sprints', type: 'table', sorts: [{ property: dates, direction: 'asc' }], colors: [] }, { id: uid(), name: 'Timeline', type: 'timeline', dateProperty: dates, sorts: [], colors: [] }], rows: [] });
    const current = writer.metadata(id), state = { id: uid(), name: freeName(current.properties, 'Sprint status'), type: 'rollup', relation, targetProperty: status, aggregation: 'show' }, properties = [...current.properties, { id: relation, name: freeName(current.properties, 'Sprint'), type: 'relation', target: item.id, inverse: mirror, limit: 'one' }, state], own = current.properties.find(property => property.type === 'status');
    const views = [{ id: uid(), name: 'Current sprint', type: 'board', sorts: [], colors: [], group: { property: own.id }, filter: { operator: 'and', filters: [{ property: state.id, operator: 'is', value: 'Current', quantifier: 'any' }] } }, { id: uid(), name: 'Sprint planning', type: 'table', sorts: [], colors: [], group: { property: relation } }, { id: uid(), name: 'Backlog', type: 'table', sorts: [], colors: [], filter: { operator: 'and', filters: [{ property: relation, operator: 'empty' }] } }];
    const today = dayText(new Date()), start = shiftDay(today, -((weekday(today) - setting.startDay + 7) % 7)); save(id, { properties, views: [...hideInViews(current.views, [state.id], current.properties, current), ...views], metadata: { sprints: { databaseId: item.id, property: relation, ...setting } } });
    const saved = writer.metadata(id); addSprint(saved, start, 'Current'); addSprint(saved, shiftDay(start, setting.weeks * 7), 'Planned'); return { revision: writer.revision(id), databaseId: item.id };
  }
  function addSprint(database, start, state) {
    const { sprints, status, dates } = sprintParts(database), count = storage.db.prepare('SELECT count(*) AS count FROM database_rows WHERE database_id=?').get(sprints.id).count;
    return rows.addRows(sprints.id, [{ label: `Sprint ${count + 1}`, values: { [status.id]: state, [dates.id]: { start, end: shiftDay(start, database.sprints.weeks * 7 - 1) } } }], { options: { automations: false } }).rowIds[0];
  }
  function sprintComplete({ id, unfinished }) {
    const database = writer.metadata(id); if (!database.sprints || !writer.exists(database.sprints.databaseId)) throw new Error('Turn on sprints first.');
    const { sprints, status, dates } = sprintParts(database), list = everyRow(sprints.id), current = list.find(row => row.values[status.id] === 'Current'), first = row => dayKey(row.values[dates.id]) || '9999';
    let next = list.filter(row => row.values[status.id] === 'Planned').sort((a, b) => first(a).localeCompare(first(b)))[0]; const today = dayText(new Date()), end = current && (dayKey(current.values[dates.id], 'end') || dayKey(current.values[dates.id])), start = end ? shiftDay(end, 1) : shiftDay(today, -((weekday(today) - database.sprints.startDay + 7) % 7));
    if (!next) next = { id: addSprint(database, start, 'Planned') };
    save(sprints.id, { rows: [...(current ? [{ id: current.id, values: { [status.id]: 'Done' } }] : []), { id: next.id, values: { [status.id]: 'Current' } }] }, { automations: true });
    const own = database.properties.find(property => property.type === 'status'), refs = current ? [current.id, current.pageId] : [], inside = everyRow(id).filter(row => listOf(row.values[database.sprints.property]).some(ref => refs.includes(ref))), open = inside.filter(row => statusGroup(own, row.values[own?.id]) !== 'complete'), way = unfinished || database.sprints.unfinished;
    if (way !== 'stay' && open.length) save(id, { rows: open.map(row => ({ id: row.id, values: { [database.sprints.property]: way === 'next' ? [next.id] : [] } })) }, { automations: true });
    if (!everyRow(sprints.id).some(row => row.values[status.id] === 'Planned')) { const now = everyRow(sprints.id).find(row => row.id === next.id), last = dayKey(now.values[dates.id], 'end') || dayKey(now.values[dates.id]) || today; addSprint(database, shiftDay(last, 1), 'Planned'); }
    return { revision: writer.revision(id), finished: inside.length - open.length, moved: way === 'stay' ? 0 : open.length };
  }
  /** Completes sprints whose last day is over, when that is switched on. Returns the end of the running one. */
  function sprintTick(now) {
    let nextAt = null; const today = dayText(new Date(now));
    for (const { id } of storage.db.prepare(`SELECT id FROM databases WHERE metadata LIKE '%"automatic":true%'`).all()) {
      const database = writer.exists(id) ? storage.database.metadata(id) : null; if (!database?.sprints?.automatic || !writer.exists(database.sprints.databaseId)) continue;
      for (let i = 0; i < 60; i++) { const { sprints, status, dates } = sprintParts(database), current = everyRow(sprints.id).find(row => row.values[status.id] === 'Current'), end = current && (dayKey(current.values[dates.id], 'end') || dayKey(current.values[dates.id])); if (!end) break; if (end >= today) { const [y, m, d] = shiftDay(end, 1).split('-').map(Number), time = new Date(y, m - 1, d).getTime(); if (nextAt === null || time < nextAt) nextAt = time; break; } sprintComplete({ id }); }
    }
    return nextAt;
  }
  // ---------- sources and copies ----------
  const linkView = (sourceId, name, view) => { const source = writer.metadata(sourceId), old = view ? source.views.find(item => item.id === view) : undefined; return { ...(old ? structuredClone(old) : { type: 'table', sorts: [], colors: [] }), id: uid(), name: name || old?.name || find(sourceId)?.label || 'Table', sourceId }; };
  function linked({ parentId, sourceId, name, viewId }) {
    const source = writer.metadata(sourceId); if (source.linked) { const real = source.views[0].sourceId; if (!writer.exists(real)) throw new Error('The database shown here was deleted.'); sourceId = real; viewId = undefined; }
    const item = newDatabase(parentId, name || find(sourceId).label, { properties: [{ id: 'title', name: 'Name', type: 'title' }], views: [linkView(sourceId, undefined, viewId)], rows: [], linked: true }); return { id: item.id, revision: writer.revision(item.id) };
  }
  function addSource({ id, revision, sourceId, name }) { const database = read(id, revision), view = linkView(sourceId, name); return { revision: save(id, { views: [...database.views, view] }).revision, viewId: view.id }; }
  function removeSource({ id, revision, sourceId }) { const database = read(id, revision), views = database.views.filter(view => (view.sourceId || id) !== sourceId); if (!views.length) throw new Error('Keep at least one view.'); return { revision: save(id, { views }).revision }; }
  function duplicate({ id, parentId, label, content }) {
    const source = find(id); if (source?.kind !== 'database') throw new Error('Database not found.'); const parent = parentId === undefined ? parentOf(id) : parentId ? find(parentId) : null, name = rows.clip(label || `${source.label.slice(0, 293)} (copy)`);
    const subject = content ? source : { ...source, children: (source.children || []).filter(item => item.presentation?.template) }; const inside = parent?.kind === 'database' ? null : parent, attach = item => { (inside ? (inside.children ||= []) : context.state.items).push(item); commit([item.id]); return { id: item.id }; };
    if (content) return attach(rows.copyPage(subject, { label: name }));
    // Structure, views, templates and automations without the rows.
    const next = uid(), ids = new Map([[id, next]]), pages = subject.children.map(item => { const copy = rows.copyPage(item, { ids }); copy.presentation = { ...copy.presentation, template: next }; return copy; }), { revision, ...metadata } = storage.database.metadata(id);
    const value = JSON.parse(JSON.stringify(metadata, (key, item) => typeof item === 'string' && ids.has(item) ? ids.get(item) : item)); delete value.nextUniqueId; delete value.sprints; value.automations &&= value.automations.map(({ lastRun, error, ...item }) => item); if (!value.automations) delete value.automations;
    databases.create(next, { ...detachCopy(value, ids), id: next, rows: [] }); return attach({ id: next, kind: 'database', label: name, children: pages, updatedAt: new Date().toISOString(), ...(source.icon ? { icon: source.icon } : {}), ...(source.presentation ? { presentation: structuredClone(source.presentation) } : {}) });
  }
  return { twoWay, convert, subitems, dependencies, tasks, sprints, sprintComplete, sprintTick, linked, addSource, removeSource, duplicate, newDatabase, read, save, everyRow };
}
