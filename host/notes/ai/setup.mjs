import { randomUUID } from 'node:crypto';
import { parseMarkdown } from './markdown.mjs';
import { findProperty, toStored } from './values.mjs';

// The whole setup of a database in words: AI and other programs name properties, views and templates, the store wants ids.
// One walk over every place that holds a property serves both directions: `p` turns a name into an id or an id into a name.
const required = (value, name, limit = 300) => { if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error(`${name} needs 1–${limit} characters.`); return value.trim(); };
const same = (left, right) => String(left).trim().toLocaleLowerCase() === String(right).trim().toLocaleLowerCase();
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const keys = (object, p) => Object.fromEntries(Object.entries(object).map(([key, value]) => [p(key), value]));
const list = (values, p) => values.map(p);
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };

export const mapCondition = (item, p) => !item ? item : item.filters ? { ...item, filters: item.filters.map(value => mapCondition(value, p)) } : { ...item, property: p(item.property) };
const mapGrouping = (value, p) => { if (!value) return value; const group = typeof value === 'string' ? { property: value } : value; return { ...group, property: p(group.property), ...(group.calculation?.property ? { calculation: { ...group.calculation, property: p(group.calculation.property) } } : {}) }; };
const COVERS = ['none', 'page_cover', 'content'];
export function mapView(view, p) {
  const next = { ...view }, set = (key, change) => { if (next[key] !== undefined && next[key] !== null) next[key] = change(next[key]); };
  set('filter', value => mapCondition(value, p)); set('sorts', value => value.map(sort => ({ ...sort, property: p(sort.property) }))); set('group', value => mapGrouping(value, p)); set('subgroup', value => mapGrouping(value, p));
  for (const key of ['groupBy', 'dateProperty', 'endProperty', 'frozen']) set(key, p); for (const key of ['visible', 'order']) set(key, value => list(value, p)); for (const key of ['widths', 'wrapped', 'calculations']) set(key, value => keys(value, p));
  set('colors', value => value.map(rule => ({ ...rule, filter: mapCondition(rule.filter, p), ...(rule.property ? { property: p(rule.property) } : {}) })));
  set('card', value => ({ ...value, ...(value.cover && !COVERS.includes(value.cover) ? { cover: p(value.cover) } : {}), ...(value.inline ? { inline: list(value.inline, p) } : {}) }));
  set('timeline', value => ({ ...value, ...(value.tableProperties ? { tableProperties: list(value.tableProperties, p) } : {}) })); set('map', value => ({ ...value, ...(value.property ? { property: p(value.property) } : {}) })); set('subitems', value => ({ ...value, ...(value.column ? { column: p(value.column) } : {}) }));
  set('chart', value => ({ ...value, ...(value.x ? { x: mapGrouping(value.x, p) } : {}), ...(value.groupBy ? { groupBy: mapGrouping(value.groupBy, p) } : {}), ...(value.y?.property ? { y: { ...value.y, property: p(value.y.property) } } : {}) }));
  set('form', value => ({ ...value, ...(value.questions ? { questions: value.questions.map(question => ({ ...question, property: p(question.property), ...(question.showIf ? { showIf: mapCondition(question.showIf, p) } : {}) })) } : {}) }));
  return next;
}
const mapLayout = (layout, p) => ({ ...layout, ...(layout.pinned ? { pinned: list(layout.pinned, p) } : {}), ...(layout.panel ? { panel: list(layout.panel, p) } : {}), ...(layout.groups ? { groups: layout.groups.map(group => ({ ...group, properties: list(group.properties || [], p) })) } : {}), ...(layout.modules ? { modules: layout.modules.map(module => ({ ...module, property: p(module.property) })) } : {}) });
/** target(databaseId) gives the walk for the properties of another database. */
export const mapActions = (actions, p, target) => actions.map(action => {
  const own = action.databaseId ? target(action.databaseId) : p;
  return { ...action, ...(action.filter ? { filter: mapCondition(action.filter, own) } : {}), ...(action.type === 'webhook' && action.properties ? { properties: list(action.properties, p) } : {}), values: Object.fromEntries(Object.entries(action.values || {}).map(([key, binding]) => [own(key), plain(binding) && binding.property ? { ...binding, property: p(binding.property) } : binding])) };
});
const mapTrigger = (trigger, p) => ({ ...trigger, ...(trigger.property ? { property: p(trigger.property) } : {}), ...(trigger.condition ? { condition: mapCondition(trigger.condition, p) } : {}) });

export const VIEW_TYPES = ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'form', 'chart', 'feed', 'map', 'dashboard'];
const VIEW_KEYS = ['name', 'type', 'icon', 'tab', 'description', 'hidden', 'sourceId', 'filter', 'quickFilters', 'sorts', 'group', 'subgroup', 'groupBy', 'dateProperty', 'endProperty', 'visible', 'order', 'widths', 'wrap', 'wrapped', 'frozen', 'verticalLines', 'rowNumbers', 'rowHeight', 'colors', 'calculations', 'limit', 'openIn', 'showIcon', 'hideTitle', 'card', 'calendar', 'timeline', 'chart', 'form', 'dashboard', 'map', 'subitems', 'defaultTemplate'];
const PROPERTY_KEYS = ['icon', 'description', 'optionSort', 'statusDisplay', 'defaultValue', 'numberFormat', 'decimals', 'display', 'dateFormat', 'timeFormat', 'prefix', 'fullUrl', 'limit', 'aggregation', 'groupValues', 'buttonLabel', 'buttonColor', 'autofill', 'pageVisibility'];
const SENDS = ['webhook', 'mail'];
const NESTED = ['chart', 'form', 'card', 'calendar', 'timeline', 'map', 'subitems'];

// ---------- words for the approval card ----------
const showValue = value => value === undefined || value === null ? '' : Array.isArray(value) ? value.map(showValue).join(', ') : plain(value) ? value.me ? 'me' : value.thisPage ? 'this page' : value.relative ? String(value.relative).replaceAll('_', ' ') : value.unit ? `${value.direction || 'this'} ${value.count || ''} ${value.unit}`.replace(/\s+/g, ' ') : value.start ? [value.start, value.end].filter(Boolean).join(' → ') : value.name || JSON.stringify(value) : String(value);
export const sayCondition = item => !item ? '' : item.filters ? item.filters.map(value => value.filters ? `(${sayCondition(value)})` : sayCondition(value)).join(` ${item.operator} `) : `${item.property} ${String(item.operator).replaceAll('_', ' ')} ${showValue(item.value)}`.trim();
const sayGroup = value => typeof value === 'string' ? value : `${value.property}${value.by ? ` by ${value.by}` : ''}`;
export function sayView(view) {
  const { view: old, name, type, filter, sorts, group, groupBy, chart, form, dashboard, ...rest } = view;
  return [type && type.replaceAll('_', ' '), filter === null ? 'no filter' : filter && `filter: ${sayCondition(filter)}`, sorts && (sorts.length ? `sorted by ${sorts.map(sort => `${sort.property} ${sort.direction === 'desc' ? '↓' : '↑'}`).join(', ')}` : 'not sorted'), (group || groupBy) && `grouped by ${sayGroup(group || groupBy)}`, chart && `${chart.type || ''} chart${chart.y ? ` of ${chart.y.aggregation}${chart.y.property ? ` of ${chart.y.property}` : ''}` : ''}${chart.x ? ` by ${sayGroup(chart.x)}` : ''}`.trim(), form?.questions && `${form.questions.length} questions`, dashboard?.widgets && `shows ${dashboard.widgets.map(widget => widget.view || widget.viewId).join(', ')}`, ...Object.entries(rest).map(([key, value]) => `${key.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${value === null ? 'removed' : showValue(value)}`)].filter(Boolean).join(' · ');
}
const sayRepeat = repeat => `every ${repeat.every > 1 ? `${repeat.every} ${repeat.unit}s` : repeat.unit} at ${repeat.time || '09:00'}`;
export const sayTrigger = trigger => ({ page_added: 'a page is added', property_edited: `${trigger.property || 'any property'} is edited`, property_value: sayCondition(trigger.condition), schedule: trigger.repeat ? sayRepeat(trigger.repeat) : 'on a schedule' }[trigger.type] || trigger.type);
export const sayAction = action => [action.type.replaceAll('_', ' '), action.url || action.to || action.message, Object.entries(action.values || {}).map(([key, value]) => `${key} = ${plain(value) && value.kind ? value.kind === 'value' ? showValue(value.value) : value.expression || value.property || value.name || value.kind : showValue(value)}`).join(', ')].filter(Boolean).join(': ');

const DYNAMIC = value => (plain(value) && (value.me || value.now || value.relative)) || (typeof value === 'string' && /^@(today|now|me)$/.test(value));

/** `tools` comes from access.mjs: rights, saving with retries and the record for undo. */
export function createSetup({ notes, database, metadata, patch, record, canChange, savePage, relationTitles, charts = [] }) {
  const idOf = value => name => findProperty(value, name).id, nameOf = value => id => value.properties.find(property => property.id === id)?.name ?? id;
  const viewOf = (value, name) => { const view = value.views.find(item => item.id === name) || value.views.find(item => item.name === name) || value.views.find(item => same(item.name, name)); if (!view) throw new Error(`There is no view “${name}”. Views: ${value.views.map(item => item.name).join(', ')}.`); return view; };
  const templateOf = (value, name) => { const template = (value.templates || []).find(item => item.id === name || same(item.name, name)); if (!template) throw new Error(`There is no template “${name}”.${value.templates?.length ? ` Templates: ${value.templates.map(item => item.name).join(', ')}.` : ''}`); return template; };
  const automationOf = (value, name) => { const automation = (value.automations || []).find(item => item.id === name || same(item.name, name)); if (!automation) throw new Error(`There is no automation “${name}”.${value.automations?.length ? ` Automations: ${value.automations.map(item => item.name).join(', ')}.` : ''}`); return automation; };
  /** Checks access to the databases that actions or views name and loads their properties. */
  async function others(ids) { const found = new Map(); for (const id of ids.filter(Boolean)) { const node = await database(id); found.set(id, await metadata(node.id)); found.set(node.id, found.get(id)); } return found; }
  const mixed = async (value, values) => { const fixed = {}, moving = {}; for (const [name, item] of Object.entries(values || {})) (DYNAMIC(item) ? moving : fixed)[name] = item; const stored = await toStored(value, fixed, relationTitles); return { values: { ...stored.values, ...Object.fromEntries(Object.entries(moving).map(([name, item]) => [findProperty(value, name).id, item])) }, properties: stored.properties }; };

  function makeView(item, base, value, sources, views) {
    const { view: _, id: __, ...input } = item, unknown = Object.keys(input).find(key => !VIEW_KEYS.includes(key)); if (unknown) throw new Error(`A view has no setting “${unknown}”. Settings: ${VIEW_KEYS.join(', ')}.`);
    if (input.type && !VIEW_TYPES.includes(input.type)) throw new Error(`Views are of the type ${VIEW_TYPES.join(', ')}.`);
    if (input.groupBy !== undefined) { input.group = input.groupBy && (plain(input.groupBy) ? input.groupBy : { property: input.groupBy }); delete input.groupBy; }
    if (input.sorts) input.sorts = input.sorts.map(sort => ({ property: sort.property, direction: sort.direction === 'desc' ? 'desc' : 'asc' }));
    const source = input.sourceId ?? base?.sourceId, holder = source ? sources.get(source) : value, named = mapView(input, idOf(holder || value)), next = { ...(base || { id: randomUUID(), sorts: [], colors: [] }) };
    if (source && holder?.id) named.sourceId = holder.id === value.id ? undefined : holder.id;
    if (named.group !== undefined) delete next.groupBy;
    if (named.form?.questions) named.form.questions = named.form.questions.map(question => ({ id: base?.form?.questions?.find(old => old.property === question.property)?.id || randomUUID(), ...question }));
    if (named.dashboard) named.dashboard = { ...named.dashboard, widgets: (named.dashboard.widgets || []).map(({ view, ...widget }) => ({ id: randomUUID(), width: 2, ...widget, viewId: viewOf({ views }, view || widget.viewId).id })) };
    if (named.defaultTemplate && named.defaultTemplate !== 'none') named.defaultTemplate = templateOf(holder, named.defaultTemplate).id;
    for (const [key, setting] of Object.entries(named)) if (setting === null || setting === undefined) delete next[key]; else next[key] = NESTED.includes(key) && plain(next[key]) ? Object.fromEntries(Object.entries({ ...next[key], ...setting }).filter(([, part]) => part !== null)) : setting;
    next.name = required(next.name || next.type, 'The view name', 100); next.type ||= 'table';
    if (next.type === 'chart') next.chart = { type: 'bar', y: { aggregation: 'count' }, ...next.chart };
    if (next.type === 'form') next.form = { questions: value.properties.filter(property => ['title', 'text', 'number', 'select', 'multi_select', 'status', 'date', 'checkbox', 'url', 'email', 'phone', 'person', 'files'].includes(property.type)).map(property => ({ id: randomUUID(), property: property.id, required: property.type === 'title' })), ...next.form };
    if (next.type === 'dashboard') next.dashboard = { widgets: [], ...next.dashboard };
    return next;
  }
  async function makeProperty(item, properties, sources) {
    const own = Object.fromEntries(PROPERTY_KEYS.filter(key => item[key] !== undefined && item[key] !== null).map(key => [key, item[key]])), target = item.target ? sources.get(item.target) : undefined;
    const result = { ...own, ...(item.options?.length ? { options: item.options.map(option => typeof option === 'string' ? { name: option } : option) } : {}), ...(item.formula ? { expression: item.formula } : {}), ...(target ? { target: target.id } : {}) };
    if (item.type === 'rollup' || item.relation) {
      const relation = findProperty({ properties }, item.relation || ''), linked = relation.target && (sources.get(relation.target) || (await others([relation.target])).get(relation.target)); if (!linked) throw new Error('A rollup needs a relation of this database.');
      result.relation = relation.id; result.targetProperty = findProperty(linked, item.targetProperty || linked.properties.find(property => property.type === 'title').name).id; result.aggregation ||= 'show';
    }
    if (item.actions) { if (item.actions.some(action => SENDS.includes(action.type))) throw new Error('A button that sends data out has to be set up by the user.'); result.actions = await makeActions({ properties }, item.actions); }
    return result;
  }
  async function makeActions(value, actions) {
    if (!Array.isArray(actions)) throw new Error('Give the actions as a list.');
    const targets = await others(actions.map(action => action.databaseId)), result = [];
    for (const action of actions) {
      const target = action.databaseId ? targets.get(action.databaseId) : value, values = {};
      for (const [name, binding] of Object.entries(action.values || {})) {
        const bound = plain(binding) && binding.kind ? binding : { kind: 'value', value: binding };
        values[name] = bound.kind === 'value' && !DYNAMIC(bound.value) && bound.value !== null && bound.value !== '' ? { ...bound, value: (await toStored(target, { [name]: bound.value }, relationTitles)).values[findProperty(target, name).id] } : bound;
      }
      const { markdown, template, ...rest } = action, [mapped] = mapActions([{ ...rest, values }], idOf(value), id => idOf(targets.get(id)));
      result.push({ ...mapped, ...(action.databaseId ? { databaseId: target.id } : {}), ...(template ? { templateId: templateOf(target, template).id } : {}), ...(action.type === 'insert_blocks' ? { position: action.position || 'bottom', content: action.content || parseMarkdown(markdown || '') } : {}) });
    }
    return result;
  }
  const fullRepeat = repeat => ({ every: 1, unit: 'day', start: today(), time: '09:00', ...repeat });

  const setup = {
    /** Everything about a database with names instead of ids; the same shape is accepted for changes. */
    async readSetup(id) {
      const value = await metadata(id), views = value.views, wanted = [...views.map(view => view.sourceId), ...[...(value.automations || []).flatMap(item => item.actions), ...value.properties.flatMap(property => property.actions || [])].map(action => action.databaseId)].filter(Boolean), sources = new Map();
      for (const other of new Set(wanted)) sources.set(other, await metadata(other).catch(() => value));
      const p = nameOf(value), target = other => nameOf(sources.get(other) || value), tidy = object => Object.fromEntries(Object.entries(object).filter(([, item]) => item !== undefined && item !== null && !(Array.isArray(item) && !item.length)));
      return {
        views: views.map(view => { const next = mapView(view, view.sourceId ? target(view.sourceId) : p); if (next.dashboard) next.dashboard = { widgets: next.dashboard.widgets.map(({ id: _, viewId, ...widget }) => ({ view: views.find(item => item.id === viewId)?.name || viewId, ...widget })), ...(next.dashboard.filter ? { filter: mapCondition(next.dashboard.filter, p) } : {}) }; if (next.defaultTemplate) next.defaultTemplate = value.templates?.find(item => item.id === next.defaultTemplate)?.name || next.defaultTemplate; delete next.widths; delete next.source; return tidy(next); }),
        ...(value.templates?.length ? { templates: value.templates.map(template => tidy({ name: template.name, title: template.title, values: keys(template.values, p), repeat: template.repeat, default: template.id === value.defaultTemplate || undefined })) } : {}),
        ...(value.automations?.length ? { automations: value.automations.map(({ id: _, ...automation }) => tidy({ ...automation, triggers: automation.triggers.map(trigger => mapTrigger(trigger, p)), actions: mapActions(automation.actions, p, target) })) } : {}),
        ...(value.subitems ? { subitems: true } : {}), ...(value.dependencies ? { dependencies: tidy({ shift: value.dependencies.shift, avoidWeekends: value.dependencies.avoidWeekends, dateProperty: value.dependencies.dateProperty && p(value.dependencies.dateProperty) }) } : {}), ...(value.sprints ? { sprints: value.sprints } : {}), ...(value.layout ? { rowLayout: mapLayout(value.layout, p) } : {}), ...(value.locked ? { locked: true } : {}),
      };
    },
    async changeSchema({ id, addProperties = [], changeProperties = [], renameProperties = {}, removeProperties = [], addViews = [], changeViews = [], removeViews = [], viewOrder, description, rowLayout, first = false }) {
      canChange(); const node = await database(id), targets = await others([...addProperties, ...changeProperties].map(item => item.target).concat([...addViews, ...changeViews].map(item => item.sourceId), (await metadata(node.id)).views.map(view => view.sourceId)));
      // A new type converts the values of every row, so it is a step of its own.
      for (const item of changeProperties) if (item.type) {
        const before = await notes.databaseRead(node.id), property = findProperty(before, item.name); if (property.type === item.type) continue; if (before.locked) throw new Error('This database is locked. The user has to unlock it first.');
        await notes.call('databaseConvertProperty', { id: node.id, revision: before.revision, property: property.id, type: item.type, ...(item.target ? { target: targets.get(item.target).id } : {}) });
        const after = await notes.databaseRead(node.id), now = new Map(after.rows.map(row => [row.id, row.values[property.id] ?? null]));
        record(`Changed the type of “${property.name}” in “${node.label}”`, node.id, { type: 'patch', id: node.id, after: after.revision, properties: before.properties, views: before.views, rows: before.rows.filter(row => JSON.stringify(row.values[property.id] ?? null) !== JSON.stringify(now.get(row.id))).map(row => ({ id: row.id, before: { [property.id]: row.values[property.id] ?? null }, after: { [property.id]: now.get(row.id) } })) });
      }
      const settings = changeProperties.filter(({ name, type, target, ...rest }) => Object.keys(rest).length);
      if (settings.length || addProperties.length || Object.keys(renameProperties).length || removeProperties.length || addViews.length || changeViews.length || removeViews.length || viewOrder || description !== undefined || rowLayout) await patch(node.id, async current => {
        if (current.locked) throw new Error('This database is locked. The user has to unlock it first.');
        let properties = structuredClone(current.properties), views = structuredClone(current.views);
        for (const [from, to] of Object.entries(renameProperties)) findProperty({ properties }, from).name = required(to, 'The property name', 100);
        for (const name of removeProperties) { const property = findProperty({ properties }, name); if (property.type === 'title') throw new Error('The title property stays.'); properties = properties.filter(item => item !== property); }
        // The store takes a removed property out of its views; a view changed below must not name it either.
        if (removeProperties.length) { const kept = new Set(properties.map(property => property.id)); views = views.map(view => view.sourceId && view.sourceId !== current.id ? view : JSON.parse(JSON.stringify(view), (key, value) => Array.isArray(value) ? value.filter(item => typeof item === 'string' ? !current.properties.some(property => property.id === item) || kept.has(item) : !item?.property || !current.properties.some(property => property.id === item.property) || kept.has(item.property)) : value)); }
        for (const item of addProperties) {
          if (item.type === 'title') { properties.find(property => property.type === 'title').name = required(item.name, 'The property name', 100); continue; }
          properties.push({ id: randomUUID(), name: required(item.name, 'The property name', 100), type: item.type || 'text', ...await makeProperty(item, properties, targets) });
        }
        for (const { name, newName, ...item } of settings) { const property = findProperty({ properties }, name), next = await makeProperty(item, properties, targets); if (next.options && property.options) next.options = next.options.map(option => ({ ...property.options.find(old => old.name === option.name), ...option })); Object.assign(property, next, newName ? { name: required(newName, 'The property name', 100) } : {}); for (const key of PROPERTY_KEYS) if (item[key] === null) delete property[key]; }
        const value = { ...current, properties, views }, gone = removeViews.map(name => viewOf({ views }, name).id); views = views.filter(view => !gone.includes(view.id)).map(view => view.dashboard ? { ...view, dashboard: { ...view.dashboard, widgets: view.dashboard.widgets.filter(widget => !gone.includes(widget.viewId)) } } : view);
        for (const item of changeViews) { const old = viewOf({ views }, item.view ?? item.id ?? item.name); views = views.map(view => view.id === old.id ? makeView(item, old, value, targets, views) : view); }
        const made = []; for (const item of addViews) made.push(makeView(item, null, value, targets, [...views, ...made])); views = first && made.length ? made : [...views, ...made];
        if (viewOrder) { const order = viewOrder.map(name => viewOf({ views }, name).id); views = [...order.map(id => views.find(view => view.id === id)), ...views.filter(view => !order.includes(view.id))]; }
        const changes = { ...(description === undefined ? {} : { description }), ...(rowLayout === undefined ? {} : { layout: rowLayout && { ...current.layout, ...mapLayout({ ...rowLayout, ...(rowLayout.groups ? { groups: rowLayout.groups.map(group => ({ id: randomUUID(), ...group })) } : {}) }, idOf(value)) } }) };
        return { properties, views, ...(Object.keys(changes).length ? { metadata: changes } : {}), undo: { properties: current.properties, views: current.views, ...(Object.keys(changes).length ? { metadata: Object.fromEntries(Object.keys(changes).map(key => [key, current[key] ?? null])) } : {}) } };
      }, `Changed the setup of “${node.label}”`);
      return node.id;
    },
    /** Sub-items, dependencies, sprints, task properties and two-way relations. */
    async changeFeature({ id, feature, enabled = true, property, name, shift, avoidWeekends, dateProperty, weeks, startDay, unfinished, automatic }) {
      canChange(); const node = await database(id), before = await metadata(node.id), p = idOf(before), value = { id: node.id, revision: before.revision, enabled }; if (before.locked) throw new Error('This database is locked. The user has to unlock it first.');
      const relation = property && findProperty(before, property), other = feature === 'two_way' && relation?.target && relation.target !== node.id ? await metadata((await database(relation.target)).id) : null;
      const calls = { subitems: () => notes.call('databaseSubitems', { ...value, ...(property ? { parent: p(property) } : {}) }), dependencies: () => notes.call('databaseDependencies', { ...value, ...(property ? { blockedBy: p(property) } : {}), ...(shift ? { shift } : {}), ...(avoidWeekends === undefined ? {} : { avoidWeekends }), ...(dateProperty ? { dateProperty: p(dateProperty) } : {}) }), sprints: () => notes.call('databaseSprints', { ...value, weeks, startDay, unfinished, automatic, ...(name ? { label: name } : {}) }), tasks: () => notes.call('databaseTasks', value), two_way: () => { if (relation?.type !== 'relation') throw new Error('Choose a relation property.'); return notes.call('databaseTwoWay', { ...value, property: relation.id, ...(name ? { name } : {}) }); } };
      if (!calls[feature]) throw new Error(`Unknown feature. Choose ${Object.keys(calls).join(', ')}.`);
      const result = await calls[feature](), words = { subitems: 'sub-items', dependencies: 'dependencies', sprints: 'sprints', tasks: 'task properties', two_way: 'the two-way relation' }[feature];
      if (result.databaseId && !before.sprints) record(`Created the sprints of “${node.label}”`, result.databaseId, { type: 'create', id: result.databaseId });
      if (other) { const now = await metadata(other.id); record(`Changed the setup of the linked database`, other.id, { type: 'patch', id: other.id, after: now.revision, properties: other.properties, views: other.views }); }
      const after = await metadata(node.id); record(`Turned ${enabled ? 'on' : 'off'} ${words} in “${node.label}”`, node.id, { type: 'patch', id: node.id, after: after.revision, properties: before.properties, views: before.views, metadata: { subitems: before.subitems ?? null, dependencies: before.dependencies ?? null, sprints: before.sprints ?? null } });
      return { id: node.id, feature, enabled, ...(result.databaseId ? { sprintsDatabaseId: result.databaseId } : {}) };
    },
    async changeTemplate({ id, action = 'create', name, newName, title, values, markdown, repeat, makeDefault }) {
      canChange(); const node = await database(id), value = await metadata(node.id), stored = values ? await mixed(value, values) : null; let template = action === 'create' ? null : templateOf(value, name);
      if (action === 'remove') { await notes.call('databaseTemplateRemove', { id: node.id, templateId: template.id }); record(`Removed the template “${template.name}” of “${node.label}”`, node.id, { type: 'trash', id: template.pageId }); return { id: node.id, removed: template.name }; }
      if (action === 'create') { required(name, 'The name of the template', 100); ({ template } = await notes.call('databaseTemplateCreate', { id: node.id, name })); record(`Added the template “${name}” to “${node.label}”`, node.id, { type: 'template', id: node.id, templateId: template.id }); }
      const change = { ...(newName ? { name: required(newName, 'The name of the template', 100) } : {}), ...(title === undefined ? {} : { title }), ...(stored ? { values: { ...template.values, ...stored.values } } : {}), ...(repeat === undefined ? {} : { repeat: repeat ? fullRepeat(repeat) : undefined }) };
      if (Object.keys(change).length || makeDefault !== undefined) await patch(node.id, current => ({ ...(stored?.properties ? { properties: stored.properties } : {}), metadata: { templates: current.templates.map(item => item.id === template.id ? { ...item, ...change } : item), ...(makeDefault === undefined ? {} : { defaultTemplate: makeDefault ? template.id : null }) }, undo: { ...(stored?.properties ? { properties: current.properties } : {}), metadata: { templates: current.templates, defaultTemplate: current.defaultTemplate ?? null } } }), `Changed the template “${template.name}” of “${node.label}”`);
      if (markdown !== undefined) await savePage(template.pageId, () => ({ content: markdown, document: { type: 'doc', content: parseMarkdown(markdown) }, html: undefined }), () => `Wrote the page of the template “${template.name}”`);
      return { id: node.id, template: change.name || template.name };
    },
    async changeAutomation({ id, action = 'create', name, newName, enabled, match, triggers, actions }) {
      canChange(); const node = await database(id), value = await metadata(node.id), old = action === 'create' ? null : automationOf(value, name), p = idOf(value); let paused = false, next = old;
      if (action !== 'remove') {
        if (action === 'create' && (!triggers?.length || !actions?.length)) throw new Error('An automation needs at least one trigger and one action.');
        next = { ...(old || { id: randomUUID(), name: required(name, 'The name of the automation', 100), enabled: true, match: 'any' }), ...(newName ? { name: required(newName, 'The name of the automation', 100) } : {}), ...(match ? { match } : {}), ...(enabled === undefined ? {} : { enabled }),
          ...(triggers ? { triggers: triggers.map(trigger => mapTrigger(trigger.type === 'schedule' ? { ...trigger, repeat: fullRepeat(trigger.repeat) } : trigger, p)) } : {}), ...(actions ? { actions: await makeActions(value, actions) } : {}) };
        // Text inside notes must not be able to open a way out of this computer, so the user turns these on.
        if (next.enabled && next.actions.some(item => SENDS.includes(item.type)) && !(old?.enabled && !actions)) { next.enabled = false; paused = true; }
      }
      await patch(node.id, current => { const all = current.automations || []; return { metadata: { automations: action === 'remove' ? all.filter(item => item.id !== old.id) : old ? all.map(item => item.id === old.id ? next : item) : [...all, next] }, undo: { metadata: { automations: current.automations ?? null } } }; }, `${{ create: 'Added', change: 'Changed', remove: 'Removed' }[action]} the automation “${next.name}” of “${node.label}”`);
      return { id: node.id, automation: next.name, enabled: action !== 'remove' && next.enabled, ...(paused ? { note: 'It sends data out of this computer, so it is off until the user turns it on in the automations of the database.' } : {}) };
    },
    /** Counts and sums as a drawing in the answer. Nothing is saved in the database. */
    async chart({ id, view, type = 'bar', x, groupBy, value: y, filter, title, sort, stack, cumulative }) {
      const node = await database(id), value = await metadata(node.id), base = view ? viewOf(value, view) : value.views[0], source = base.sourceId && base.sourceId !== node.id ? await metadata((await database(base.sourceId)).id) : value, p = idOf(source);
      if (type !== 'number' && !x) throw new Error('Name the property for the x axis.');
      const settings = { type, ...(x ? { x: mapGrouping(x, p) } : {}), ...(groupBy ? { groupBy: mapGrouping(groupBy, p) } : {}), y: { aggregation: y?.aggregation || 'count', ...(y?.property ? { property: p(y.property) } : {}) }, ...(sort ? { xSort: sort } : {}), ...(stack ? { stack } : {}), ...(cumulative ? { cumulative: true } : {}) }, condition = filter ? mapCondition(filter, p) : view ? base.filter : undefined;
      const page = await notes.databasePage({ id: node.id, viewId: base.id, limit: 1, view: { type: 'chart', chart: settings, group: undefined, subgroup: undefined, filter: condition || { operator: 'and', filters: [] } } });
      if (page.queryError) throw new Error(page.queryError); if (!page.chart) throw new Error('This chart has no data.');
      const used = new Set([settings.x?.property, settings.groupBy?.property, settings.y.property]), data = { ...page.chart, points: page.chart.points.slice(0, 200).map(({ filter: _, ...point }) => point) };
      const chart = { id: randomUUID(), databaseId: node.id, viewId: base.id, title: title || `${node.label}`, settings, ...(condition ? { filter: condition } : {}), properties: source.properties.filter(property => used.has(property.id)).map(({ id, name, type, numberFormat, decimals, options }) => ({ id, name, type, numberFormat, decimals, options })), data };
      charts.push(chart); return { shown: 'The chart stands under your answer. Do not draw it again; say in words what it shows.', title: chart.title, total: data.total, rows: data.rows, points: data.points.map(({ label, value, series }) => ({ label: label || 'No value', value, ...(series ? { series: series.map(item => ({ label: item.label, value: item.value })) } : {}) })) };
    },
  };
  return setup;
}
