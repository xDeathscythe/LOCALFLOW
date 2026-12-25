// Rules for the shape of a database, and the clean-up of everything that names a property when it is deleted or renamed.
import { renameInFormula } from './formula-language.mjs';
import { validZone } from './database-values.mjs';

export const propertyTypes = ['title', 'text', 'number', 'select', 'multi_select', 'status', 'date', 'checkbox', 'url', 'email', 'phone', 'person', 'files', 'relation', 'formula', 'rollup', 'button', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by', 'unique_id', 'place', 'verification'];
const viewTypes = ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'form', 'chart', 'feed', 'map', 'dashboard', 'custom'];
const operators = ['is', 'is_not', 'contains', 'not_contains', 'starts_with', 'ends_with', 'empty', 'not_empty', 'gt', 'gte', 'lt', 'lte', 'before', 'after', 'on_or_before', 'on_or_after', 'between', 'relative_date'];
export const aggregations = ['none', 'show', 'show_unique', 'count', 'count_values', 'count_unique', 'empty', 'not_empty', 'percent_empty', 'percent_not_empty', 'checked', 'unchecked', 'percent_checked', 'percent_unchecked', 'count_per_group', 'percent_per_group', 'sum', 'average', 'median', 'min', 'max', 'range', 'earliest', 'latest', 'date_range'];
const actionTypes = ['add_row', 'edit_row', 'edit_pages', 'archive_pages', 'define', 'notify', 'webhook', 'mail', 'slack', 'open', 'confirm', 'insert_blocks', 'confetti'];
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = message => { throw new Error(message); };
const short = (value, length, message) => { if (value !== undefined && (typeof value !== 'string' || value.length > length)) fail(message); };

export function checkCondition(filter, has = () => true, depth = 0) {
  if (!filter) return; if (depth > 12 || !plain(filter)) fail('Invalid condition.');
  if (filter.filters) { if (!['and', 'or'].includes(filter.operator) || !Array.isArray(filter.filters) || filter.filters.length > 100) fail('Invalid condition group.'); filter.filters.forEach(item => checkCondition(item, has, depth + 1)); return; }
  if (!operators.includes(filter.operator) || !has(filter.property)) fail('Invalid condition property or operator.');
  if (filter.quantifier !== undefined && !['any', 'every', 'none'].includes(filter.quantifier)) fail('Invalid condition.');
}
function checkGrouping(group, has) {
  if (!group) return; if (!plain(group) || !has(group.property)) fail('Invalid grouping property.');
  if (group.by !== undefined && !['relative', 'day', 'week', 'month', 'year', 'exact', 'letter', 'option', 'group'].includes(group.by)) fail('Invalid grouping.');
  if (group.range && (!['from', 'to', 'step'].every(key => Number.isFinite(group.range[key])) || group.range.step <= 0 || group.range.to <= group.range.from)) fail('A number range needs a start, a larger end and a step above 0.');
  for (const key of ['order', 'hidden', 'collapsed']) if (group[key] !== undefined && (!Array.isArray(group[key]) || group[key].length > 2000)) fail('Invalid grouping.');
  if (group.calculation && (!aggregations.includes(group.calculation.aggregation) || (group.calculation.property && !has(group.calculation.property)))) fail('Invalid group calculation.');
}
export function checkRepeat(repeat) {
  if (!plain(repeat) || !Number.isInteger(repeat.every) || repeat.every < 1 || repeat.every > 1000 || !['day', 'week', 'month', 'year'].includes(repeat.unit) || !/^\d{4}-\d\d-\d\d$/.test(repeat.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(repeat.time)) fail('A repeat setting needs an interval, a start day and a time.');
  if (repeat.weekdays && (!Array.isArray(repeat.weekdays) || repeat.weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7))) fail('Invalid weekday.');
  if (repeat.monthDay !== undefined && (!Number.isInteger(repeat.monthDay) || repeat.monthDay < 1 || repeat.monthDay > 31)) fail('Invalid day of the month.');
  if (repeat.end && !/^\d{4}-\d\d-\d\d$/.test(repeat.end)) fail('Invalid end day.'); if (repeat.timeZone && !validZone(repeat.timeZone)) fail('Unknown time zone.');
}
export function checkActions(actions, own = () => true) {
  if (!Array.isArray(actions) || actions.length > 50) fail('Invalid button actions.');
  if (actions.filter(action => action?.type === 'webhook').length > 5) fail('Use at most five webhooks.');
  if (actions.filter(action => action?.type === 'slack' || (action?.type === 'mail' && action.send)).length > 5) fail('Use at most five messages to send.');
  for (const action of actions) {
    if (!plain(action) || !actionTypes.includes(action.type) || !plain(action.values)) fail('Invalid button actions.');
    for (const binding of Object.values(action.values)) if (!plain(binding) || !['property', 'now', 'today', 'me', 'value', 'formula', 'variable', 'add', 'remove', 'clear'].includes(binding.kind)) fail('Invalid action value.');
    if (action.filter) checkCondition(action.filter);
    if (action.type === 'webhook') { short(action.url, 2000, 'Invalid web address.'); if (action.headers && (!Array.isArray(action.headers) || action.headers.length > 20 || action.headers.some(header => !/^[\w!#$%&'*+.^`|~-]{1,100}$/.test(header?.name) || typeof header.value !== 'string' || /[\r\n\0]/.test(header.value) || header.value.length > 4000))) fail('Invalid webhook header.'); }
    if (action.type === 'define' && (!/^[\p{L}_][\p{L}\p{N}_]{0,60}$/u.test(action.name) || typeof action.expression !== 'string')) fail('A variable needs a name of letters and a formula.');
    if (action.type === 'insert_blocks' && (!Array.isArray(action.content) || !['above', 'below', 'top', 'bottom'].includes(action.position))) fail('Invalid blocks.');
    for (const key of ['message', 'subject', 'to', 'confirmLabel', 'cancelLabel', 'channel', 'senderName', 'replyTo']) short(action[key], 20000, 'This text is too long.');
    if (action.send !== undefined && typeof action.send !== 'boolean') fail('Invalid button actions.');
  }
}
/** Checks a whole database. source(id) returns the properties of another database for views that show it. */
export function validateDatabase(value, source) {
  if (!value || !Array.isArray(value.properties) || !Array.isArray(value.rows) || !Array.isArray(value.views)) fail('Invalid database.');
  if (value.properties.length > 500 || value.rows.length > 50000 || !value.views.length || value.views.length > 100) fail('Database needs 1–100 views, at most 500 properties and 50000 rows.');
  const unique = list => { const ids = new Set(); for (const item of list) { if (typeof item?.id !== 'string' || !item.id || ids.has(item.id)) fail('Duplicate or missing ID.'); ids.add(item.id); } return ids; };
  const own = unique(value.properties), views = unique(value.views); unique(value.rows);
  if (new Set(value.properties.map(property => property.name)).size !== value.properties.length) fail('Property names must be unique.');
  for (const property of value.properties) {
    if (!propertyTypes.includes(property.type) || typeof property.name !== 'string' || !property.name.trim()) fail('Invalid property.');
    if (property.actions) checkActions(property.actions);
    if (property.options && (!Array.isArray(property.options) || property.options.length > 5000 || property.options.some(option => typeof option?.name !== 'string'))) fail('Invalid options.');
    if (property.options && new Set(property.options.map(option => option.name)).size !== property.options.length) fail('Option names must be unique.');
    short(property.expression, 10000, 'Formula is too long.'); short(property.description, 5000, 'This description is too long.');
    if (property.decimals !== undefined && property.decimals !== null && (!Number.isInteger(property.decimals) || property.decimals < 0 || property.decimals > 12)) fail('Decimal places go from 0 to 12.');
  }
  if (value.properties.filter(property => property.type === 'title').length !== 1) fail('A database needs one title property.');
  if (value.properties.filter(property => property.type === 'unique_id').length > 1) fail('A database can have one ID property.');
  for (const row of value.rows) if (!plain(row.values)) fail('Invalid row.');
  for (const view of value.views) {
    if (!viewTypes.includes(view.type) || typeof view.name !== 'string' || !view.name.trim()) fail('Invalid view.');
    let ids = own; if (view.sourceId && view.sourceId !== value.id) { const properties = source?.(view.sourceId); ids = properties && new Set(properties.map(property => property.id)); }
    const has = id => !ids || ids.has(id);
    if (view.widths && (!plain(view.widths) || Object.entries(view.widths).some(([id, width]) => !has(id) || !Number.isFinite(width) || width < 40 || width > 2000))) fail('Invalid column widths.');
    if (view.order && (!Array.isArray(view.order) || new Set(view.order).size !== view.order.length || view.order.some(id => !has(id)))) fail('Invalid column order.');
    if (view.wrap !== undefined && typeof view.wrap !== 'boolean') fail('Invalid wrapping option.');
    checkCondition(view.filter, has); checkGrouping(view.group, has); checkGrouping(view.subgroup, has);
    for (const sort of view.sorts || []) if (!['asc', 'desc'].includes(sort.direction) || !has(sort.property)) fail('Invalid sort.');
    for (const color of view.colors || []) { if (!/^(#[0-9a-f]{6}|[a-z][a-z_-]{1,30})$/i.test(color.color)) fail('Invalid conditional color.'); checkCondition(color.filter, has); }
    if (view.calculations && (!plain(view.calculations) || Object.entries(view.calculations).some(([id, name]) => !has(id) || !aggregations.includes(name)))) fail('Invalid calculation.');
    if (view.limit !== undefined && ![10, 25, 50, 100].includes(view.limit)) fail('The load limit is 10, 25, 50 or 100.');
    if (view.chart) { if (!['bar', 'horizontal', 'line', 'donut', 'number'].includes(view.chart.type)) fail('Invalid chart.'); checkGrouping(view.chart.x, has); checkGrouping(view.chart.groupBy, has); if (view.chart.y && (!aggregations.includes(view.chart.y.aggregation) || (view.chart.y.property && !has(view.chart.y.property)))) fail('Invalid chart value.'); }
    if (view.form) for (const question of view.form.questions || []) { if (!has(question.property)) fail('A form question needs a property.'); checkCondition(question.showIf, has); }
    if (view.dashboard && (!Array.isArray(view.dashboard.widgets) || view.dashboard.widgets.length > 12 || view.dashboard.widgets.some(widget => !views.has(widget.viewId) || widget.viewId === view.id))) fail('A dashboard shows up to 12 other views of this database.');
    if (view.custom !== undefined && (!plain(view.custom) || typeof view.custom.code !== 'string' || view.custom.code.length > 200_000 || (view.custom.height !== undefined && (!Number.isFinite(view.custom.height) || view.custom.height < 120 || view.custom.height > 4000)) || (view.custom.edits !== undefined && typeof view.custom.edits !== 'boolean'))) fail('Invalid custom view.');
    if (view.defaultTemplate && view.defaultTemplate !== 'none' && !view.sourceId && !value.templates?.some(template => template.id === view.defaultTemplate)) fail('Invalid default template.');
  }
  if (value.templates) { if (!Array.isArray(value.templates) || value.templates.length > 200) fail('Invalid templates.'); unique(value.templates); for (const template of value.templates) { if (typeof template.name !== 'string' || typeof template.pageId !== 'string' || !plain(template.values)) fail('Invalid template.'); if (template.repeat) checkRepeat(template.repeat); } }
  if (value.defaultTemplate && !value.templates?.some(template => template.id === value.defaultTemplate)) fail('Invalid default template.');
  if (value.automations) {
    if (!Array.isArray(value.automations) || value.automations.length > 100) fail('Invalid automations.'); unique(value.automations);
    for (const automation of value.automations) {
      if (typeof automation.name !== 'string' || typeof automation.enabled !== 'boolean' || !['any', 'all'].includes(automation.match) || !Array.isArray(automation.triggers) || automation.triggers.length > 20) fail('Invalid automation.');
      for (const trigger of automation.triggers) { if (!['page_added', 'property_edited', 'property_value', 'schedule'].includes(trigger?.type)) fail('Invalid automation trigger.'); if (trigger.type === 'property_edited' && trigger.property && !own.has(trigger.property)) fail('Invalid automation trigger.'); if (trigger.type === 'property_value') checkCondition(trigger.condition, id => own.has(id)); if (trigger.type === 'schedule') checkRepeat(trigger.repeat); }
      checkActions(automation.actions);
    }
  }
  for (const key of ['subitems', 'dependencies']) if (value[key]) for (const id of key === 'subitems' ? [value.subitems.parent, value.subitems.children] : [value.dependencies.blockedBy, value.dependencies.blocking]) if (!value.properties.some(property => property.id === id && property.type === 'relation')) fail('Sub-items and dependencies need their two relations.');
  if (value.sprints && (!Number.isInteger(value.sprints.weeks) || value.sprints.weeks < 1 || value.sprints.weeks > 8 || !Number.isInteger(value.sprints.startDay) || value.sprints.startDay < 1 || value.sprints.startDay > 7 || !['next', 'backlog', 'stay'].includes(value.sprints.unfinished))) fail('Sprints last 1 to 8 weeks.');
  short(value.description, 20000, 'This description is too long.');
  if (JSON.stringify(value).length > 50_000_000) fail('Database is too large.');
  return value;
}

// ---------- clean-up ----------
export function cleanCondition(filter, keep) {
  if (!filter) return undefined; if (!filter.filters) return keep(filter.property) ? filter : undefined;
  const filters = filter.filters.map(item => cleanCondition(item, keep)).filter(Boolean); return filters.length || !filter.filters.length ? { ...filter, filters } : undefined;
}
const cleanGroup = (group, keep) => !group || !keep(group.property) ? undefined : group.calculation?.property && !keep(group.calculation.property) ? { ...group, calculation: undefined } : group;
const pick = (object, keep) => Object.fromEntries(Object.entries(object).filter(([id]) => keep(id)));
/** The view without anything that names a missing property. */
export function cleanView(view, keep) {
  const next = { ...view }, set = (key, value) => { if (value === undefined) delete next[key]; else next[key] = value; };
  if (view.filter) set('filter', cleanCondition(view.filter, keep)); if (view.sorts) set('sorts', view.sorts.filter(sort => keep(sort.property)));
  if (view.group) set('group', cleanGroup(view.group, keep)); if (view.subgroup) set('subgroup', cleanGroup(view.subgroup, keep));
  for (const key of ['groupBy', 'dateProperty', 'endProperty', 'frozen']) if (view[key] && !keep(view[key])) delete next[key];
  for (const key of ['visible', 'order']) if (view[key]) set(key, view[key].filter(keep)); for (const key of ['widths', 'wrapped', 'calculations']) if (view[key]) set(key, pick(view[key], keep));
  if (view.colors) set('colors', view.colors.flatMap(rule => { const filter = cleanCondition(rule.filter, keep); return filter && (!rule.property || keep(rule.property)) ? [{ ...rule, filter }] : []; }));
  if (view.card) set('card', { ...view.card, ...(view.card.cover && !['none', 'page_cover', 'content'].includes(view.card.cover) && !keep(view.card.cover) ? { cover: 'none' } : {}), ...(view.card.inline ? { inline: view.card.inline.filter(keep) } : {}) });
  if (view.chart) set('chart', { ...view.chart, x: cleanGroup(view.chart.x, keep), groupBy: cleanGroup(view.chart.groupBy, keep), ...(view.chart.y?.property && !keep(view.chart.y.property) ? { y: { aggregation: 'count' } } : {}) });
  if (view.form?.questions) set('form', { ...view.form, questions: view.form.questions.filter(question => keep(question.property)).map(question => question.showIf ? { ...question, showIf: cleanCondition(question.showIf, keep) } : question) });
  if (view.map?.property && !keep(view.map.property)) set('map', { ...view.map, property: undefined }); if (view.subitems?.column && !keep(view.subitems.column)) set('subitems', { ...view.subitems, column: undefined });
  if (view.timeline?.tableProperties) set('timeline', { ...view.timeline, tableProperties: view.timeline.tableProperties.filter(keep) });
  return next;
}
/** Removes deleted properties from views, templates, automations, layout and features of their database. */
export function cleanDatabase(database, keep) {
  const next = { ...database, views: database.views.map(view => view.sourceId && view.sourceId !== database.id ? view : cleanView(view, keep)) };
  if (next.templates) next.templates = next.templates.map(template => ({ ...template, values: pick(template.values, keep) }));
  if (next.automations) next.automations = next.automations.map(automation => { const triggers = automation.triggers.filter(trigger => trigger.type === 'property_value' ? cleanCondition(trigger.condition, keep) : trigger.type !== 'property_edited' || !trigger.property || keep(trigger.property)); return triggers.length === automation.triggers.length ? automation : { ...automation, triggers, ...(automation.enabled ? { enabled: false, error: 'A property used by this automation was deleted.' } : {}) }; });
  if (next.subitems && ![next.subitems.parent, next.subitems.children].every(keep)) delete next.subitems; if (next.dependencies && ![next.dependencies.blockedBy, next.dependencies.blocking].every(keep)) delete next.dependencies; if (next.sprints && !keep(next.sprints.property)) delete next.sprints;
  if (next.layout) { const list = ids => ids?.filter(keep); next.layout = { ...next.layout, ...(next.layout.pinned ? { pinned: list(next.layout.pinned) } : {}), ...(next.layout.panel ? { panel: list(next.layout.panel) } : {}), ...(next.layout.groups ? { groups: next.layout.groups.map(group => ({ ...group, properties: list(group.properties) })) } : {}), ...(next.layout.modules ? { modules: next.layout.modules.filter(module => keep(module.property)) } : {}) }; }
  return next;
}
const swap = (value, from, to) => Array.isArray(value) ? [...new Set(value.map(item => item === from ? to : item))] : value === from ? to : value;
/** Conditions, bindings and lists of one property with an option renamed. */
export function renameOptionInCondition(filter, property, from, to) { return !filter ? filter : filter.filters ? { ...filter, filters: filter.filters.map(item => renameOptionInCondition(item, property, from, to)) } : filter.property === property && !filter.group ? { ...filter, value: swap(filter.value, from, to) } : filter; }
export function renameOptionInView(view, property, from, to) {
  const next = { ...view }, group = value => value?.property === property ? { ...value, ...Object.fromEntries(['order', 'hidden', 'collapsed'].filter(key => value[key]).map(key => [key, swap(value[key], from, to)])) } : value;
  if (view.filter) next.filter = renameOptionInCondition(view.filter, property, from, to); if (view.group) next.group = group(view.group); if (view.subgroup) next.subgroup = group(view.subgroup);
  if (view.colors) next.colors = view.colors.map(rule => ({ ...rule, filter: renameOptionInCondition(rule.filter, property, from, to) })); if (view.chart) next.chart = { ...view.chart, x: group(view.chart.x), groupBy: group(view.chart.groupBy) };
  if (view.form?.questions) next.form = { ...view.form, questions: view.form.questions.map(question => question.showIf ? { ...question, showIf: renameOptionInCondition(question.showIf, property, from, to) } : question) }; return next;
}
const renameBindings = (values, property, from, to) => Object.fromEntries(Object.entries(values).map(([id, binding]) => [id, id === property && 'value' in binding ? { ...binding, value: swap(binding.value, from, to) } : binding]));
export const renameOptionInActions = (actions, own, database, property, from, to) => actions.map(action => { const target = action.databaseId || (['edit_row', 'archive_pages'].includes(action.type) ? own : undefined); return target !== database ? action : { ...action, values: renameBindings(action.values, property, from, to), ...(action.filter ? { filter: renameOptionInCondition(action.filter, property, from, to) } : {}) }; });
/** An option renamed everywhere inside its own database (rows are done by the store). */
export function renameOption(database, property, from, to) {
  const next = { ...database, views: database.views.map(view => view.sourceId && view.sourceId !== database.id ? view : renameOptionInView(view, property, from, to)) };
  if (next.templates) next.templates = next.templates.map(template => property in template.values ? { ...template, values: { ...template.values, [property]: swap(template.values[property], from, to) } } : template);
  if (next.automations) next.automations = next.automations.map(automation => ({ ...automation, triggers: automation.triggers.map(trigger => trigger.type === 'property_value' ? { ...trigger, condition: renameOptionInCondition(trigger.condition, property, from, to) } : trigger), actions: renameOptionInActions(automation.actions, database.id, database.id, property, from, to) }));
  next.properties = next.properties.map(item => ({ ...item, ...(item.actions ? { actions: renameOptionInActions(item.actions, database.id, database.id, property, from, to) } : {}), ...(item.id === property && 'defaultValue' in item ? { defaultValue: swap(item.defaultValue, from, to) } : {}), ...(item.type === 'formula' && item.expression?.includes(JSON.stringify(from)) && item.expression.includes(JSON.stringify(database.properties.find(value => value.id === property)?.name)) ? { expression: renameTextInFormula(item.expression, from, to) } : {}) }));
  return next;
}
// `prop("Status") == "Done"`: only whole texts equal to the option change, never a property name.
const renameTextInFormula = (expression, from, to) => expression.replace(/(\bprop\(\s*)?("(?:[^"\\]|\\.)*")/g, (full, before, text) => { if (before) return full; try { return JSON.parse(text) === from ? JSON.stringify(to) : full; } catch { return full; } });
/** Formulas follow a renamed property. renames: Map of old name -> new name. */
export const renamePropertiesInFormulas = (properties, renames, linked = false) => properties.map(property => property.type === 'formula' && property.expression ? { ...property, expression: [...renames].reduce((text, [from, to]) => renameInFormula(text, from, to, linked), property.expression) } : property);
