// Reads one page of a database view. Plain paging stays inside SQLite; filters, groups, calculations and charts scan all rows once.
import { calculate, chartData, compileFilter, createResolver, filterFields, groupRows, propertyType, sortRows, viewGrouping } from './database-engine.mjs';
import { computedTypes, dayKey, displayValue, formatValue, isEmpty } from './database-values.mjs';
import { cleanView, validateDatabase } from './database-schema.mjs';

function monthWindow(view, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Invalid database month.');
  const [year, number] = month.split('-').map(Number), first = new Date(year, number - 1, 1);
  const start = view.type === 'calendar' ? new Date(year, number - 1, 1 - (first.getDay() + 6) % 7) : first;
  const end = view.type === 'calendar' ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 42) : new Date(year, number, 1);
  const key = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { from: key(start), to: key(end) };
}
const list = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];

/** Reads metadata and linked rows from the store. env: page(id) tree item, label(id), me {name}, now. */
export function storedResolver(storage, env = {}) {
  const rows = storage.db.prepare(`SELECT payload,position FROM database_rows INDEXED BY sqlite_autoindex_database_rows_1 WHERE database_id=? AND id IN (SELECT value FROM json_each(?)) UNION SELECT payload,position FROM database_rows INDEXED BY database_rows_page WHERE database_id=? AND json_extract(payload,'$.pageId') IN (SELECT value FROM json_each(?))`);
  return createResolver({ now: env.now, me: env.me, page: env.page, database: id => storage.database.exists(id) ? storage.database.metadata(id) : undefined,
    rows: (id, ids) => { const selected = JSON.stringify(ids); return rows.all(id, selected, id, selected).map(entry => ({ row: JSON.parse(entry.payload), position: entry.position })); } });
}
const allRows = (storage, id) => storage.db.prepare('SELECT payload FROM database_rows WHERE database_id=? ORDER BY position').all(id).map(entry => JSON.parse(entry.payload));

/** Databases whose changes can change this one: everything reachable over relations. */
export function dependencies(resolver, id) {
  const seen = new Set(), visit = id => { if (!id || seen.has(id)) return; const database = resolver.database(id); if (!database) return; seen.add(id); for (const property of database.properties) if (property.type === 'relation') visit(property.target); }; visit(id); return [...seen];
}
const metadata = database => { const { byId, byName, title, ...rest } = database; return rest; };
const cardPage = (item, preview) => { const look = item?.presentation || {}, page = Object.fromEntries(['cover', 'icon', 'iconText', 'coverPosition'].filter(key => look[key] !== undefined).map(key => [key, look[key]])); if (!page.icon && !page.iconText && item?.icon) page.icon = item.icon; if (preview) page.preview = preview; return Object.keys(page).length ? page : undefined; };
/** Rows as the interface shows them, with the titles of linked pages. */
function present(storage, env, resolver, database, raw, { preview = false } = {}) {
  resolver.prepare(database.id, raw, database.properties);
  const content = preview && storage.db.prepare('SELECT substr(content,1,1500) AS text FROM documents WHERE id=?');
  const rows = raw.map(row => { const page = cardPage(env.page?.(row.pageId), content && row.pageId ? content.get(row.pageId)?.text.trim() : ''); return { ...resolver.row(database.id, row), ...(page ? { page } : {}) }; });
  const related = new Map([[database.id, new Map()]]);
  for (const property of database.properties) if (property.type === 'relation' && resolver.database(property.target)) {
    if (!related.has(property.target)) related.set(property.target, new Map());
    const target = resolver.database(property.target), shown = (property.shownProperties || []).map(id => target.byId.get(id)).filter(item => item && item.type !== 'title'), linked = resolver.fetch(property.target, raw.flatMap(row => list(row.values[property.id]))).map(entry => entry.row);
    resolver.prepare(property.target, linked, shown);
    for (const row of linked) { const known = related.get(property.target).get(row.id), page = cardPage(env.page?.(row.pageId)); related.get(property.target).set(row.id, { id: row.id, pageId: row.pageId, ...(page ? { page } : {}), values: { ...known?.values, [target.title.id]: row.values[target.title.id], ...Object.fromEntries(shown.map(item => [item.id, resolver.row(property.target, row, [item]).values[item.id]])) } }); }
  }
  return { rows, related: [...related].map(([id, rows]) => ({ ...metadata(resolver.database(id)), rows: [...rows.values()] })) };
}
const resultTypes = (database, resolver) => { const result = {}; for (const property of database.properties) if (property.type === 'formula' || property.type === 'rollup') { const { kind } = propertyType(property, database, id => resolver.database(id)) || {}; result[property.id] = !kind || kind === 'any' || kind === 'empty' ? 'text' : kind; } return result; };

export function storedRow(storage, request, env = {}) {
  const resolver = storedResolver(storage, env), database = storage.database.metadata(request.id);
  const raw = request.rowId ? [storage.database.row(request.id, request.rowId)?.row].filter(Boolean) : storage.database.rows(request.id, [request.pageId]);
  return { database: { ...database, rows: raw }, ...present(storage, env, resolver, database, raw), dependencies: dependencies(resolver, request.id), result: resultTypes(database, resolver), total: raw.length, offset: 0 };
}

/** A database in the trash keeps its data but is not shown. */
const available = (storage, id, env) => storage.database.exists(id) && (!env.page || Boolean(env.page(id)));
/** The view to show: the stored one with unsaved changes on top, and the database it reads. */
export function activeView(storage, request, env = {}) {
  const container = storage.database.metadata(request.id), stored = container.views.find(view => view.id === request.viewId) || container.views[0];
  let view = request.view ? { ...stored, ...request.view, id: stored.id, name: request.view.name || stored.name } : stored, source = container;
  if (view.sourceId && view.sourceId !== container.id) { if (!available(storage, view.sourceId, env)) return { container, view, missing: true }; source = storage.database.metadata(view.sourceId); }
  const ids = new Set(source.properties.map(property => property.id));
  // Another database may have lost a property since this view was saved.
  if (source !== container) view = cleanView(view, id => ids.has(id));
  if (request.view) validateDatabase({ id: source.id, properties: source.properties, templates: source.templates, rows: [], views: [{ ...view, dashboard: undefined, sourceId: undefined, defaultTemplate: undefined }] });
  return { container, view, source };
}
const subitemsOf = (database, view) => database.subitems && !['calendar', 'timeline', 'chart', 'form', 'dashboard', 'map', 'custom'].includes(view.type) ? { ...database.subitems, display: view.subitems?.display || 'nested', scope: view.subitems?.scope || 'all' } : null;

/** All rows of a view after filter, search and sort, with a reader for computed values. */
export function viewRows(storage, request, env, { container, view, source }, resolver = storedResolver(storage, env)) {
  const properties = source.properties, needle = String(request.search || '').toLocaleLowerCase(), byId = new Map(properties.map(property => [property.id, property]));
  const context = { properties, now: resolver.now, me: env.me, pageId: request.pageId, variables: request.variables, label: (id, page) => resolver.label(id, page) };
  const computed = id => computedTypes.includes(byId.get(id)?.type), get = (row, id) => computed(id) ? resolver.get(source.id, row, id) : row.values[id];
  let rows = allRows(storage, source.id); resolver.add(source.id, rows);
  // Rows whose page is archived leave every view; request.archived shows only them.
  const archived = row => Boolean(row.pageId && env.page?.(row.pageId)?.presentation?.archived); rows = rows.filter(row => archived(row) === Boolean(request.archived));
  const fields = [...new Set(filterFields(view.filter))].filter(computed), load = ids => { const wanted = [...new Set(ids)].map(id => byId.get(id)).filter(property => property && (['formula', 'rollup', 'relation'].includes(property.type))); if (wanted.length) resolver.prepare(source.id, rows, wanted); };
  if (view.filter) {
    load(fields); const test = compileFilter(view.filter, context);
    rows = rows.filter(row => { if (!fields.length) return test(row.values); const values = { ...row.values }; for (const id of fields) values[id] = get(row, id); return test(values); });
  }
  if (needle) {
    const hits = needle.includes('\0') ? new Set() : new Set(storage.db.prepare(`SELECT id FROM database_rows WHERE database_id=? AND instr(coalesce((SELECT text FROM database_search s WHERE s.database_id=database_rows.database_id AND s.id=database_rows.id),lf_search_text(json_extract(payload,'$.values'))),?)>0`).all(source.id, needle).map(row => row.id));
    const shown = properties.filter(property => ['formula', 'rollup', 'relation', 'unique_id', 'number', 'date'].includes(property.type)); load(shown.map(property => property.id)); const digits = /\d/.test(needle);
    rows = rows.filter(row => hits.has(row.id) || shown.some(property => { const value = get(row, property.id); return !isEmpty(value) && (digits || !['number', 'unique_id'].includes(property.type)) && formatValue(property, value, { label: id => resolver.label(property.target, id), now: resolver.now }).toLocaleLowerCase().includes(needle); }));
  }
  if (view.sorts?.length) { load(view.sorts.map(sort => sort.property)); sortRows(rows, view.sorts, { ...context, get }); }
  return { rows, get, load, context, resolver, byId };
}

export function storedPage(storage, request, env = {}) {
  const db = storage.db;
  if (request.metadataOnly) { const database = storage.database.metadata(request.id); return { database: env.deleted ? { ...database, deletedProperties: env.deleted(request.id) } : database, rows: [], related: [], dependencies: [database.id], total: 0, offset: 0 }; }
  const active = activeView(storage, request, env), { container, view, source } = active, sources = sourceList(storage, container, env);
  const outer = source === container ? {} : { container: Object.fromEntries(['id', 'revision', 'views', 'description', 'locked'].filter(key => container[key] !== undefined).map(key => [key, container[key]])) }, extra = sources.length > 1 || source !== container ? { sources } : {};
  if (active.missing) return { database: container, rows: [], related: [], dependencies: [container.id], total: 0, offset: 0, viewId: view.id, queryError: 'The database shown here was deleted.', container: { id: container.id, revision: container.revision, views: container.views }, sources };
  const properties = source.properties, property = id => properties.find(item => item.id === id), search = String(request.search || '');
  const dated = ['calendar', 'timeline'].includes(view.type), dateProperty = dated && (property(view.dateProperty) || properties.find(item => item.type === 'date'));
  const range = !dated ? undefined : request.from || request.to ? { from: request.from || '0000-01-01', to: request.to || '9999-12-31' } : request.month ? monthWindow(view, request.month) : undefined;
  if (range && ![range.from, range.to].every(day => /^\d{4}-\d\d-\d\d$/.test(day))) throw new Error('Invalid date window.');
  const grouping = ['chart', 'form', 'dashboard', 'feed', 'map', 'calendar', 'custom'].includes(view.type) ? undefined : viewGrouping(view), groupProperty = grouping && property(grouping.property), nested = subitemsOf(source, view);
  const calculations = Object.entries(view.calculations || {}).filter(([id, name]) => name && name !== 'none' && property(id));
  const limit = Math.max(1, Math.min(1000, Math.floor(Number(request.limit) || view.limit || (groupProperty ? 50 : 100)))), wanted = Math.max(0, Math.floor(Number(request.offset) || 0));
  const pageOffset = total => Math.max(0, Math.min(wanted, Math.max(0, Math.ceil(total / limit) - 1) * limit));
  const resolver = storedResolver(storage, env); let selected, total, offset, earliestDate, queryError = '', groups, rowGroups, totals, chart; const children = new Map();
  // Archived rows (pages of the database with presentation.archived) are left out by viewRows.
  const archive = request.archived || (env.page?.(source.id)?.children || []).some(item => item.presentation?.archived);
  const scan = archive || view.filter || search || dateProperty || groupProperty || nested || calculations.length || ['chart', 'dashboard'].includes(view.type) || request.parentRow;
  const numericSort = !scan && view.sorts?.length === 1 && property(view.sorts[0].property)?.type === 'number', index = numericSort && storage.database.sortIndex(source.id, view.sorts[0].property), type = numericSort && storage.database.sortType(view.sorts[0].property);
  const indexed = index && db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name=?").get(index) && !db.prepare(`SELECT 1 FROM database_rows INDEXED BY ${index} WHERE database_id=${storage.database.literal(source.id)} AND ${type} IS NOT NULL AND ${type} NOT IN ('integer','real','null') LIMIT 1`).get();
  if (!scan && (!view.sorts?.length || indexed)) {
    total = db.prepare('SELECT count(*) AS count FROM database_rows WHERE database_id=?').get(source.id).count; offset = pageOffset(total);
    if (indexed) {
      // Numbers come from the index, rows without a number follow in table order.
      const own = `database_id=${storage.database.literal(source.id)}`, expression = storage.database.sortExpression(view.sorts[0].property), filled = db.prepare(`SELECT count(*) AS count FROM database_rows INDEXED BY ${index} WHERE ${own} AND ${expression} IS NOT NULL`).get().count;
      selected = offset < filled ? db.prepare(`SELECT id FROM database_rows INDEXED BY ${index} WHERE ${own} AND ${expression} IS NOT NULL ORDER BY ${expression} ${view.sorts[0].direction === 'desc' ? 'DESC' : 'ASC'},position LIMIT ? OFFSET ?`).all(limit, offset).map(row => row.id) : [];
      if (selected.length < limit) selected.push(...db.prepare(`SELECT id FROM database_rows WHERE ${own} AND ${expression} IS NULL ORDER BY position LIMIT ? OFFSET ?`).all(limit - selected.length, Math.max(0, offset - filled)).map(row => row.id));
    } else selected = db.prepare('SELECT id FROM database_rows WHERE database_id=? ORDER BY position LIMIT ? OFFSET ?').all(source.id, limit, offset).map(row => row.id);
  } else {
    let found; try { found = viewRows(storage, request, env, active, resolver); } catch (error) { if (!view.filter) throw error; queryError = String(error.message || error); found = { rows: [], get: () => undefined, load: () => {}, context: { properties } }; }
    const { get, load, context } = found; let { rows } = found;
    if (dateProperty) {
      load([dateProperty.id, view.endProperty].filter(Boolean)); const day = value => dayKey(value) || '';
      const entries = rows.map(row => { const value = get(row, dateProperty.id), start = day(value), end = (view.endProperty && day(get(row, view.endProperty))) || (value?.end ? dayKey(value, 'end') : '') || start; return { row, start, end }; });
      for (const { start } of entries) if (start && (!earliestDate || start < earliestDate)) earliestDate = start;
      if (range) rows = entries.filter(({ start, end }) => !start || (start < range.to && end >= range.from)).map(entry => entry.row);
    }
    if (nested) {
      const known = new Map(); for (const row of rows) { known.set(row.id, row); if (row.pageId) known.set(row.pageId, row); }
      const parent = row => list(row.values[nested.parent])[0], count = nested.scope === 'parents' ? null : new Set(rows);
      if (request.parentRow) { const target = resolver.fetch(source.id, [request.parentRow])[0]?.row, keys = new Set([target?.id, target?.pageId]); const below = nested.scope === 'parents' ? resolver.fetch(source.id, list(target?.values[nested.children])).map(entry => entry.row) : rows.filter(row => keys.has(parent(row))); rows = below; }
      else if (nested.scope === 'children') rows = rows.filter(parent);
      else if (nested.scope === 'parents') rows = rows.filter(row => !parent(row));
      else if (nested.display !== 'flat') rows = rows.filter(row => !known.has(parent(row)) || known.get(parent(row)) === row);
      children.count = row => { const ids = list(row.values[nested.children]); return !ids.length ? 0 : resolver.fetch(source.id, ids).filter(entry => !count || count.has(entry.row) || known.has(entry.row.id)).length; };
    }
    total = rows.length;
    if (view.type === 'chart') {
      const settings = view.chart || { type: 'bar', x: grouping }; load([settings.x?.property, settings.groupBy?.property, settings.y?.property].filter(Boolean)); chart = chartData(rows, source, settings, get, context); selected = []; offset = 0;
    } else if (view.type === 'dashboard') { selected = []; offset = 0; }
    else {
      const byProperty = Object.fromEntries(calculations), totalsOf = items => Object.fromEntries(Object.entries(byProperty).map(([id, name]) => [id, plain(calculate(name, items.map(row => get(row, id)), property(id)))]));
      if (calculations.length) { load(calculations.map(([id]) => id)); totals = totalsOf(rows); }
      if (groupProperty) {
        const subgrouping = view.subgroup?.property && property(view.subgroup.property) ? view.subgroup : undefined, subProperty = subgrouping && property(subgrouping.property), measured = grouping.calculation;
        load([grouping.property, subgrouping?.property, measured?.property].filter(Boolean)); rowGroups = {}; offset = wanted; selected = []; const chosen = new Set();
        const take = (items, group, subgroup, open) => { if (!open || chosen.size >= 5000) return []; const part = items.slice(offset, offset + limit); for (const row of part) { chosen.add(row.id); (rowGroups[row.id] ||= []).push(subgroup === undefined ? { group } : { group, subgroup }); } return part.map(row => row.id); };
        const describe = ({ rows: items, ...group }) => ({ ...group, count: items.length, ...(measured ? { calculation: plain(calculate(measured.aggregation, items.map(row => measured.property ? get(row, measured.property) : null), property(measured.property))) } : {}), ...(calculations.length ? { calculations: totalsOf(items) } : {}) });
        const all = groupRows(rows, groupProperty, grouping, get, context).slice(0, 1000), lanes = subProperty && groupRows(rows, subProperty, subgrouping, get, context).slice(0, 200), collapsed = new Set(grouping.collapsed || []), folded = new Set(subgrouping?.collapsed || []);
        groups = all.map(group => {
          const asked = request.group !== undefined, open = asked ? request.group === group.key : !group.hidden && !collapsed.has(group.key), summary = describe(group);
          if (!lanes) return { ...summary, rowIds: take(group.rows, group.key, undefined, open) };
          const inside = new Map(groupRows(group.rows, subProperty, subgrouping, get, context).map(item => [item.key, item]));
          return { ...summary, rowIds: [], subgroups: lanes.map(lane => { const items = inside.get(lane.key)?.rows || []; return { ...describe({ ...lane, rows: items }), rowIds: take(items, group.key, lane.key, open && (request.subgroup !== undefined ? request.subgroup === lane.key : !lane.hidden && !folded.has(lane.key))) }; }) };
        });
        selected = [...chosen];
      } else { offset = pageOffset(total); selected = rows.slice(offset, offset + limit).map(row => row.id); }
    }
  }
  const order = new Map(selected.map((id, position) => [id, position])), raw = storage.database.rows(source.id, selected).filter(row => order.has(row.id)).sort((a, b) => order.get(a.id) - order.get(b.id));
  const shown = present(storage, env, resolver, source, raw, { preview: view.type === 'feed' || view.card?.cover === 'content' });
  if (children.count) for (const row of shown.rows) row.children = children.count(row);
  const neighbors = {}, adjacent = selected.length ? db.prepare(`SELECT r.id,(SELECT id FROM database_rows WHERE database_id=r.database_id AND position<r.position ORDER BY position DESC LIMIT 1) AS before,(SELECT id FROM database_rows WHERE database_id=r.database_id AND position>r.position ORDER BY position LIMIT 1) AS after FROM database_rows r INDEXED BY sqlite_autoindex_database_rows_1 WHERE database_id=? AND id IN (SELECT value FROM json_each(?))`).all(source.id, JSON.stringify(selected)) : [];
  for (const row of adjacent) neighbors[row.id] = { ...(row.before ? { before: row.before } : {}), ...(row.after ? { after: row.after } : {}) };
  return { database: { ...source, rows: raw }, ...outer, ...extra, ...shown, dependencies: [...new Set([container.id, ...dependencies(resolver, source.id)])], total, offset, viewId: view.id, earliestDate, queryError, neighbors, result: resultTypes(source, resolver), ...(groups ? { groups, rowGroups } : {}), ...(totals ? { calculations: totals } : {}), ...(chart ? { chart } : {}) };
}
const plain = value => Array.isArray(value) ? value.map(plain) : value?.page && 'db' in value ? { page: value.page, name: value.name } : value;
export const sourceList = (storage, container, env = {}) => [...new Set([...(container.linked ? [] : [container.id]), ...container.views.map(view => view.sourceId).filter(Boolean)])].filter(id => available(storage, id, env)).map(id => ({ id, label: env.label?.(id) || '' }));
/** Every row of the view as text, for CSV. Ranges keep both ends. */
export function storedExport(storage, request, env = {}) {
  const active = activeView(storage, request, env), { view, source } = active; if (active.missing) throw new Error('The database shown here was deleted.');
  const { rows, resolver, get, load } = viewRows(storage, request, env, active), shown = [...new Set([...(view.order || []), ...source.properties.map(property => property.id)])].map(id => source.properties.find(property => property.id === id)).filter(property => property && property.type !== 'button' && (!view.visible || view.visible.includes(property.id) || property.type === 'title'));
  load(shown.map(property => property.id));
  const cell = (property, value) => property.type === 'relation' ? list(value).map(id => resolver.label(property.target, id) || id).join(', ') : ['date', 'created_time', 'last_edited_time'].includes(property.type) && value?.end ? `${value.start} → ${value.end}` : property.type === 'files' ? list(value).map(file => file?.url || displayValue(file)).join(', ') : property.type === 'unique_id' ? formatValue(property, value) : displayValue(plain(value));
  // A leading = + - @ would run as a formula in a spreadsheet program.
  const quote = (text, number) => `"${(!number && /^[=+@\t\r]|^-(?![\d.])/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  return [shown.map(property => quote(property.name)).join(','), ...rows.map(row => shown.map(property => { const value = get(row, property.id); return quote(cell(property, value), typeof value === 'number'); }).join(','))].join('\r\n');
}
export { compileFilter };
