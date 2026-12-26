// Property types, operators, colours and formats of the database interface. No React here.
import type { Aggregation, Condition, DatabaseRow, DatabaseView, DateValue, Grouping, NotesDatabase, PlaceValue, Property, PropertyOption, PropertyType, PageValue, RichText, VerificationValue, ViewType } from '../../../lib/database';
import { displayValue, isEmpty } from '../../../../host/notes/database-engine.mjs';
import { moments } from '../../../lib/dates';

export const isMac = navigator.platform.startsWith('Mac');
export const modKey = (event: { metaKey: boolean; ctrlKey: boolean }) => isMac ? event.metaKey : event.ctrlKey;
export const keyLabel = (keys: string) => isMac ? keys.replace(/Mod\+/g, '⌘').replace(/Shift\+/g, '⇧').replace(/Alt\+/g, '⌥') : keys.replace(/Mod\+/g, 'Ctrl+');

export const colors = ['default', 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
export const colorLabel = (color: string) => color[0].toUpperCase() + color.slice(1);
export const nextColor = (options: PropertyOption[]) => { const used = colors.slice(1).map(color => options.filter(option => option.color === color).length); return colors[1 + used.indexOf(Math.min(...used))]; };

export const typeLabels: Record<PropertyType, string> = {
  title: 'Name', text: 'Text', number: 'Number', select: 'Select', multi_select: 'Multi-select', status: 'Status', date: 'Date', person: 'Person', files: 'Files & media', checkbox: 'Checkbox', url: 'URL', email: 'Email', phone: 'Phone',
  relation: 'Relation', rollup: 'Rollup', formula: 'Formula', button: 'Button', unique_id: 'ID', place: 'Place', verification: 'Verification', created_time: 'Created time', created_by: 'Created by', last_edited_time: 'Last edited time', last_edited_by: 'Last edited by',
};
export const typeOrder: PropertyType[] = ['text', 'number', 'select', 'multi_select', 'status', 'date', 'person', 'files', 'checkbox', 'url', 'email', 'phone', 'relation', 'rollup', 'formula', 'button', 'unique_id', 'place', 'verification', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by'];
/** Values the program writes; people cannot edit them in a cell. */
export const computedTypes: PropertyType[] = ['formula', 'rollup', 'button', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by', 'unique_id'];
export const editable = (property: Property) => !property.readonly && !computedTypes.includes(property.type);
export const layouts: { type: ViewType; label: string }[] = [
  { type: 'table', label: 'Table' }, { type: 'board', label: 'Board' }, { type: 'gallery', label: 'Gallery' }, { type: 'list', label: 'List' }, { type: 'calendar', label: 'Calendar' }, { type: 'timeline', label: 'Timeline' },
  { type: 'chart', label: 'Chart' }, { type: 'dashboard', label: 'Dashboard' }, { type: 'form', label: 'Form' }, { type: 'feed', label: 'Feed' }, { type: 'map', label: 'Map' }, { type: 'custom', label: 'Custom' },
];

export const statusGroups = [{ id: 'todo', label: 'To-do', color: 'gray' }, { id: 'in_progress', label: 'In progress', color: 'blue' }, { id: 'complete', label: 'Complete', color: 'green' }] as const;
export const defaultStatus = (): PropertyOption[] => [{ name: 'Not started', color: 'gray', group: 'todo' }, { name: 'In progress', color: 'blue', group: 'in_progress' }, { name: 'Done', color: 'green', group: 'complete' }];
export function newProperty(type: PropertyType, database: Pick<NotesDatabase, 'properties'>, name = typeLabels[type]): Property {
  let label = name, count = 1; while (database.properties.some(property => property.name === label)) label = `${name} ${++count}`;
  // A rollup in a database with one relation can only read that one.
  const relations = database.properties.filter(property => property.type === 'relation');
  return { id: crypto.randomUUID(), name: label, type, ...(type === 'status' ? { options: defaultStatus(), defaultValue: 'Not started' } : ['select', 'multi_select'].includes(type) ? { options: [] } : type === 'button' ? { actions: [], buttonLabel: name } : type === 'rollup' && relations.length === 1 ? { relation: relations[0].id } : {}) };
}
export const titleOf = (database: Pick<NotesDatabase, 'properties'>) => database.properties.find(property => property.type === 'title')!;
export const rowTitle = (database: Pick<NotesDatabase, 'properties'>, row: DatabaseRow) => plainText(row.values[titleOf(database).id]);
/** All properties in the order of the view, and those the view shows. */
export function orderedProperties(database: Pick<NotesDatabase, 'properties'>, view: Pick<DatabaseView, 'order'>) {
  return [...new Set([...(view.order || []), ...database.properties.map(property => property.id)])].map(id => database.properties.find(property => property.id === id)).filter((property): property is Property => Boolean(property));
}
export const visibleProperties = (database: Pick<NotesDatabase, 'properties'>, view: DatabaseView) => orderedProperties(database, view).filter(property => property.type === 'title' || (view.visible ? view.visible.includes(property.id) : true));
/** View settings without grouping, for a request: undefined is not sent, so null says it. */
export const ungrouped = { group: null, subgroup: null, groupBy: null } as unknown as Partial<DatabaseView>;
export const groupingOf = (view: DatabaseView): Grouping | undefined => view.group || (view.groupBy ? { property: view.groupBy } : undefined);

/** The type a value behaves like: formula and rollup columns follow their result. */
export type Kind = 'text' | 'number' | 'select' | 'multi_select' | 'status' | 'date' | 'checkbox' | 'person' | 'relation' | 'files' | 'verification' | 'place' | 'list' | 'button';
export function kindOf(property: Property | undefined, results: Record<string, string> = {}): Kind {
  switch (property?.type) {
    case 'number': case 'unique_id': return 'number';
    case 'select': case 'multi_select': case 'status': case 'checkbox': case 'relation': case 'files': case 'verification': case 'place': case 'date': case 'button': case 'person': return property.type;
    case 'created_time': case 'last_edited_time': return 'date';
    case 'created_by': case 'last_edited_by': return 'person';
    case 'formula': case 'rollup': { const type = results[property.id]; return type === 'page' ? 'relation' : type === 'number' || type === 'date' || type === 'checkbox' || type === 'person' || type === 'list' ? type : property.type === 'rollup' && !type && /^(count|percent|sum|average|median|min|max|range|checked|unchecked|empty|not_empty)/.test(String(property.aggregation)) ? 'number' : 'text'; }
    default: return 'text';
  }
}
type Operator = { id: string; label: string; bare?: boolean };
const presence: Operator[] = [{ id: 'empty', label: 'Is empty', bare: true }, { id: 'not_empty', label: 'Is not empty', bare: true }];
const textOperators: Operator[] = [{ id: 'is', label: 'Is' }, { id: 'is_not', label: 'Is not' }, { id: 'contains', label: 'Contains' }, { id: 'not_contains', label: 'Does not contain' }, { id: 'starts_with', label: 'Starts with' }, { id: 'ends_with', label: 'Ends with' }, ...presence];
const containsOperators: Operator[] = [{ id: 'contains', label: 'Contains' }, { id: 'not_contains', label: 'Does not contain' }, ...presence];
export function operatorsOf(kind: Kind): Operator[] {
  switch (kind) {
    case 'number': return [{ id: 'is', label: '=' }, { id: 'is_not', label: '≠' }, { id: 'gt', label: '>' }, { id: 'lt', label: '<' }, { id: 'gte', label: '≥' }, { id: 'lte', label: '≤' }, ...presence];
    case 'select': case 'status': return [{ id: 'is', label: 'Is' }, { id: 'is_not', label: 'Is not' }, ...presence];
    case 'multi_select': case 'person': case 'relation': return containsOperators;
    case 'date': return [{ id: 'is', label: 'Is' }, { id: 'before', label: 'Is before' }, { id: 'after', label: 'Is after' }, { id: 'on_or_before', label: 'Is on or before' }, { id: 'on_or_after', label: 'Is on or after' }, { id: 'between', label: 'Is between' }, { id: 'relative_date', label: 'Is within' }, ...presence];
    case 'checkbox': return [{ id: 'is', label: 'Is' }, { id: 'is_not', label: 'Is not' }];
    case 'files': return presence;
    case 'verification': return [{ id: 'is', label: 'Is' }, { id: 'is_not', label: 'Is not' }];
    default: return textOperators;
  }
}
export const relativeDays = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['yesterday', 'Yesterday'], ['week_ago', 'One week ago'], ['week_from_now', 'One week from now'], ['month_ago', 'One month ago'], ['month_from_now', 'One month from now']] as const;
export const quantifiers = [['any', 'Any'], ['every', 'Every'], ['none', 'None']] as const;
export function defaultCondition(property: Property, results?: Record<string, string>): Condition {
  const kind = kindOf(property, results), operator = operatorsOf(kind)[kind === 'text' ? 2 : 0].id;
  return { property: property.id, operator, ...(kind === 'checkbox' ? { value: true } : kind === 'verification' ? { value: 'verified' } : kind === 'date' ? { value: { relative: 'today' } } : ['select', 'status', 'multi_select', 'person', 'relation'].includes(kind) ? { value: [] } : operatorsOf(kind)[0].bare ? {} : { value: '' }) };
}
/** A rule whose value was not chosen yet does not filter anything. */
export function isComplete(condition: Condition): boolean {
  if (condition.filters) return condition.filters.some(isComplete);
  if (['empty', 'not_empty'].includes(condition.operator)) return true;
  return !(condition.value == null || condition.value === '' || (Array.isArray(condition.value) && !condition.value.length));
}
export function completeFilter(condition?: Condition): Condition | undefined {
  if (!condition) return;
  if (!condition.filters) return isComplete(condition) ? condition : undefined;
  const filters = condition.filters.map(completeFilter).filter((value): value is Condition => Boolean(value));
  return filters.length ? { ...condition, filters } : undefined;
}
/** Top level rules of a view. Older views may hold a single rule or an `or` group at the top. */
export const topRules = (filter?: Condition): Condition[] => !filter ? [] : filter.filters && filter.operator === 'and' ? filter.filters : [filter];
export const fromRules = (filters: Condition[]): Condition | undefined => filters.length ? { operator: 'and', filters } : undefined;
export const usesProperty = (filter: Condition | undefined, id: string): boolean => Boolean(filter && (filter.property === id || filter.filters?.some(value => usesProperty(value, id))));
export function dropProperty(filter: Condition | undefined, id: string): Condition | undefined {
  if (!filter?.filters) return filter?.property === id ? undefined : filter;
  const filters = filter.filters.map(value => dropProperty(value, id)).filter((value): value is Condition => Boolean(value));
  return filters.length ? { ...filter, filters } : undefined;
}
export function cleanView(view: DatabaseView, id: string): DatabaseView {
  const without = (list?: string[]) => list?.filter(value => value !== id), group = (value?: Grouping) => value?.property === id ? undefined : value?.calculation?.property === id ? { ...value, calculation: undefined } : value;
  return { ...view, visible: without(view.visible), order: without(view.order), widths: Object.fromEntries(Object.entries(view.widths || {}).filter(([key]) => key !== id)), wrapped: view.wrapped && Object.fromEntries(Object.entries(view.wrapped).filter(([key]) => key !== id)),
    frozen: view.frozen === id ? undefined : view.frozen, groupBy: view.groupBy === id ? undefined : view.groupBy, group: group(view.group), subgroup: group(view.subgroup), dateProperty: view.dateProperty === id ? undefined : view.dateProperty, endProperty: view.endProperty === id ? undefined : view.endProperty,
    filter: dropProperty(view.filter, id), sorts: view.sorts?.filter(sort => sort.property !== id), calculations: view.calculations && Object.fromEntries(Object.entries(view.calculations).filter(([key]) => key !== id)),
    colors: view.colors?.map(rule => ({ ...rule, property: rule.property === id ? undefined : rule.property, filter: dropProperty(rule.filter, id) })).filter(rule => rule.filter) as DatabaseView['colors'],
    card: view.card && { ...view.card, cover: view.card.cover === id ? 'none' : view.card.cover, inline: without(view.card.inline) }, chart: view.chart && { ...view.chart, x: group(view.chart.x), groupBy: group(view.chart.groupBy), y: view.chart.y?.property === id ? { aggregation: 'count' } : view.chart.y },
    form: view.form && { ...view.form, questions: view.form.questions?.filter(question => question.property !== id) } };
}

export const aggregationLabels: Record<Aggregation, string> = {
  none: 'None', show: 'Show original', show_unique: 'Show unique values', count: 'Count all', count_values: 'Count values', count_unique: 'Count unique values', empty: 'Count empty', not_empty: 'Count not empty', percent_empty: 'Percent empty', percent_not_empty: 'Percent not empty',
  checked: 'Checked', unchecked: 'Unchecked', percent_checked: 'Percent checked', percent_unchecked: 'Percent unchecked', count_per_group: 'Count per group', percent_per_group: 'Percent per group',
  sum: 'Sum', average: 'Average', median: 'Median', min: 'Min', max: 'Max', range: 'Range', earliest: 'Earliest date', latest: 'Latest date', date_range: 'Date range',
};
export const aggregationShort: Partial<Record<Aggregation, string>> = { count: 'Count', count_values: 'Values', count_unique: 'Unique', empty: 'Empty', not_empty: 'Not empty', percent_empty: 'Empty', percent_not_empty: 'Not empty', checked: 'Checked', unchecked: 'Unchecked', percent_checked: 'Checked', percent_unchecked: 'Unchecked', earliest: 'Earliest', latest: 'Latest', date_range: 'Range', count_per_group: 'Count', percent_per_group: 'Percent' };
export function aggregationsFor(kind: Kind, scope: 'column' | 'rollup' | 'chart' = 'column'): Aggregation[] {
  const basic: Aggregation[] = ['count', 'count_values', 'count_unique', 'empty', 'not_empty', 'percent_empty', 'percent_not_empty'];
  const own: Aggregation[] = kind === 'number' ? ['sum', 'average', 'median', 'min', 'max', 'range'] : kind === 'checkbox' ? ['checked', 'unchecked', 'percent_checked', 'percent_unchecked'] : kind === 'date' && scope !== 'chart' ? ['earliest', 'latest', 'date_range'] : [];
  if (scope === 'chart') return [...own.filter(value => kind === 'number' || value.startsWith('percent') || value.endsWith('checked')), 'count', 'count_values', 'count_unique'];
  return [...(scope === 'rollup' ? ['show', 'show_unique'] as Aggregation[] : ['none'] as Aggregation[]), ...basic, ...own, ...(scope === 'rollup' && ['select', 'status', 'multi_select'].includes(kind) ? ['count_per_group', 'percent_per_group'] as Aggregation[] : [])];
}

export const currencies: [string, string][] = [['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'Pound'], ['JPY', 'Yen'], ['CNY', 'Yuan'], ['AUD', 'Australian dollar'], ['CAD', 'Canadian dollar'], ['SGD', 'Singapore dollar'], ['HKD', 'Hong Kong dollar'], ['NZD', 'New Zealand dollar'], ['TWD', 'New Taiwan dollar'], ['KRW', 'Won'], ['RUB', 'Ruble'], ['INR', 'Indian rupee'], ['PKR', 'Pakistani rupee'], ['BRL', 'Real'], ['TRY', 'Turkish lira'], ['IDR', 'Rupiah'], ['CHF', 'Franc'], ['SEK', 'Swedish krona'], ['NOK', 'Norwegian krone'], ['DKK', 'Danish krone'], ['PLN', 'Zloty'], ['HUF', 'Forint'], ['CZK', 'Koruna'], ['RON', 'Leu'], ['RSD', 'Serbian dinar'], ['THB', 'Baht'], ['MYR', 'Ringgit'], ['VND', 'Vietnamese dong'], ['PHP', 'Philippine peso'], ['MXN', 'Mexican peso'], ['CLP', 'Chilean peso'], ['COP', 'Colombian peso'], ['ARS', 'Argentine peso'], ['UYU', 'Uruguayan peso'], ['PEN', 'Peruvian sol'], ['ZAR', 'Rand'], ['NGN', 'Naira'], ['ILS', 'Shekel'], ['AED', 'Dirham'], ['SAR', 'Riyal'], ['BTC', 'Bitcoin']];
export const numberFormats: [string, string][] = [['plain', 'Number'], ['comma', 'Number with commas'], ['percent', 'Percent'], ...currencies.map(([code, name]): [string, string] => [code, `${name} (${code})`])];
const numberFormatters = new Map<string, Intl.NumberFormat>();
export function formatNumber(value: number, format = 'plain', decimals?: number) {
  const key = `${format}|${decimals}`; let formatter = numberFormatters.get(key);
  if (!formatter) {
    const digits = decimals === undefined ? { maximumFractionDigits: 10 } : { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
    const currency = /^[A-Z]{3}$/.test(format);
    formatter = new Intl.NumberFormat(undefined, currency && format !== 'BTC' ? { style: 'currency', currency: format, currencyDisplay: 'narrowSymbol', ...(decimals === undefined ? {} : digits) } : format === 'percent' ? { style: 'percent', ...digits } : { useGrouping: format === 'comma' || currency, ...digits });
    numberFormatters.set(key, formatter);
  }
  return (format === 'BTC' ? '₿' : '') + formatter.format(value);
}
export const parseNumber = (text: string, format?: string): number | null => {
  const clean = text.replace(/[\p{Sc}\s'%A-Za-z]/gu, ''), decimalComma = /,\d{1,2}$/.test(clean) && !/\.\d/.test(clean);
  if (!/\d/.test(clean)) return null;
  const value = Number(decimalComma ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(/,/g, ''));
  return Number.isFinite(value) ? format === 'percent' && text.includes('%') ? value / 100 : value : null;
};

export const dayMs = 86400000, pad = (value: number) => String(value).padStart(2, '0');
export const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const timeKey = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
export const addDays = (date: Date, count: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + count, date.getHours(), date.getMinutes());
export const hasTime = (value?: string | null) => Boolean(value && value.length > 10);
/** A date without a time is that day here, not midnight in London. */
export function parseDay(value?: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value), date = match ? new Date(+match[1], +match[2] - 1, +match[3]) : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}
export const dateValue = (value: unknown): DateValue => value && typeof value === 'object' && !Array.isArray(value) ? value as DateValue : typeof value === 'string' && value ? { start: value } : {};
/** Moves a stored date by whole days and keeps its time of day. */
export const shiftDate = (value: string, days: number) => { const date = parseDay(value)!; const next = addDays(date, days); return hasTime(value) ? `${dateKey(next)}T${timeKey(next)}` : dateKey(next); };
export const toStored = (date: Date, time: boolean) => time ? `${dateKey(date)}T${timeKey(date)}` : dateKey(date);
export const dayDistance = (a: Date, b: Date) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / dayMs);
type DateFormat = Pick<Property, 'dateFormat' | 'timeFormat'>;
export function formatDay(value: string | null | undefined, format: DateFormat = {}) {
  const date = parseDay(value); if (!date) return '';
  const y = date.getFullYear(), m = pad(date.getMonth() + 1), d = pad(date.getDate());
  let text: string; const wanted = moments(), time = format.timeFormat || wanted.time;
  switch (format.dateFormat || (wanted.date === 'long' ? 'full' : wanted.date)) {
    case 'full': text = date.toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' }); break;
    case 'mdy': text = `${m}/${d}/${y}`; break; case 'dmy': text = `${d}/${m}/${y}`; break; case 'ymd': text = `${y}/${m}/${d}`; break;
    case 'relative': {
      const distance = dayDistance(new Date(), date);
      text = distance === 0 ? 'Today' : distance === 1 ? 'Tomorrow' : distance === -1 ? 'Yesterday' : Math.abs(distance) < 7 ? (distance < 0 ? `Last ${date.toLocaleDateString('en', { weekday: 'long' })}` : date.toLocaleDateString('en', { weekday: 'long' })) : date.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }); break;
    }
    default: text = date.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (hasTime(value) && format.timeFormat !== 'hidden') text += ' ' + date.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit', ...(time ? { hourCycle: time === '12' ? 'h12' : 'h23' } : {}) });
  return text;
}
export const formatDate = (value: unknown, format: DateFormat = {}) => { const { start, end } = dateValue(value); return start ? formatDay(start, format) + (end && end !== start ? ` → ${formatDay(end, format)}` : '') : ''; };

export type RichPart = RichText['rich'][number];
export const isRich = (value: unknown): value is RichText => Boolean(value && typeof value === 'object' && Array.isArray((value as RichText).rich));
export const plainText = (value: unknown): string => isRich(value) ? value.rich.map(part => part.text).join('') : displayValue(value);
export const isPage = (value: unknown): value is PageValue => Boolean(value && typeof value === 'object' && typeof (value as PageValue).page === 'string');
export type Person = { id?: string; name: string; color?: string; avatar?: string };
export const people = (value: unknown): Person[] => (Array.isArray(value) ? value : value ? [value] : []).map(item => typeof item === 'object' && item ? { ...item, name: String(item.name || item.id || '') } : { name: String(item) }).filter(person => person.name);
export const list = (value: unknown): string[] => Array.isArray(value) ? value.map(item => typeof item === 'object' && item ? String((item as { page?: string }).page || (item as { id?: string }).id || (item as { name?: string }).name || '') : String(item)).filter(Boolean) : value == null || value === '' ? [] : [String(value)];
export const placeOf = (value: unknown): PlaceValue => typeof value === 'string' ? { name: value } : value && typeof value === 'object' ? value as PlaceValue : {};
export const verificationOf = (value: unknown): VerificationValue & { expired?: boolean } => { const item = (value && typeof value === 'object' ? value : { state: 'unverified' }) as VerificationValue; return { ...item, expired: Boolean(item.state === 'verified' && item.until && (parseDay(item.until)?.getTime() || 0) + (hasTime(item.until) ? 0 : dayMs) < Date.now()) }; };
export const optionOf = (property: Property, name: unknown): PropertyOption => property.options?.find(option => option.name === name) || { name: String(name), color: 'default' };
export const sortedOptions = (property: Property) => property.optionSort && property.optionSort !== 'manual' ? [...(property.options || [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) * (property.optionSort === 'desc' ? -1 : 1)) : property.options || [];

/** What a value looks like as text: copying, tooltips, exports and searches. */
export function valueText(property: Property, value: unknown, related: NotesDatabase[] = []): string {
  if (isEmpty(value)) return '';
  switch (property.type) {
    case 'number': return typeof value === 'number' ? formatNumber(value, property.numberFormat, property.decimals) : displayValue(value);
    case 'date': case 'created_time': case 'last_edited_time': return formatDate(value, property);
    case 'checkbox': return value ? 'Yes' : 'No';
    case 'unique_id': return uniqueIdText(property, value);
    case 'place': { const place = placeOf(value); return [place.name, place.address].filter(Boolean).join(', '); }
    case 'verification': { const state = verificationOf(value); return state.expired ? 'Expired' : state.state === 'verified' ? 'Verified' : ''; }
    case 'person': case 'created_by': case 'last_edited_by': return people(value).map(person => person.name).join(', ');
    case 'files': return (Array.isArray(value) ? value : []).map(file => typeof file === 'object' && file ? file.name || file.url : String(file)).join(', ');
    case 'relation': return list(value).map(id => relatedTitle(property.target, id, related)).join(', ');
    case 'formula': case 'rollup': return typeof value === 'number' ? formatNumber(value, property.numberFormat || (String(property.aggregation).startsWith('percent') ? 'percent' : undefined), property.decimals) : typeof value === 'boolean' ? value ? 'Yes' : 'No' : value && typeof value === 'object' && 'start' in value ? formatDate(value, property) : Array.isArray(value) ? value.map(item => valueText(property, item, related)).join(', ') : isPage(value) ? value.name || 'Untitled' : plainText(value);
    default: return plainText(value);
  }
}
export const uniqueIdText = (property: Property, value: unknown) => value == null || value === '' ? '' : /^\d+$/.test(String(value)) && property.prefix ? `${property.prefix}-${value}` : String(value);
export function relatedTitle(target: string | undefined, id: string, related: NotesDatabase[]) {
  const database = related.find(value => value.id === target), row = database?.rows.find(row => row.id === id || row.pageId === id);
  return database && row ? displayValue(row.values[titleOf(database)?.id || 'title']) || 'Untitled' : row ? 'Untitled' : 'Page';
}

/** Text pasted into a cell, read as the type of its column. undefined: the text does not fit. */
export function parseText(property: Property, text: string, related: NotesDatabase[] = []): unknown {
  const clean = text.trim();
  switch (property.type) {
    case 'title': case 'text': case 'url': case 'email': case 'phone': return property.type === 'text' ? text : clean;
    case 'number': return clean ? parseNumber(clean, property.numberFormat) ?? undefined : null;
    case 'checkbox': return /^(yes|true|1|x|✓|checked|on)$/i.test(clean);
    case 'select': case 'status': return clean;
    case 'multi_select': return clean ? [...new Set(clean.split(/\s*[,;\n]\s*/).filter(Boolean))] : [];
    case 'person': return clean ? clean.split(/\s*[,;\n]\s*/).filter(Boolean).map(name => ({ name })) : [];
    case 'date': return clean ? readDate(clean) : null;
    case 'place': return clean ? { name: clean } : null;
    case 'files': return clean ? clean.split(/[\s,]+/).filter(value => /^https?:\/\//.test(value)).map(url => ({ name: decodeURIComponent(url.split('/').pop() || url), url })) : [];
    case 'relation': {
      const database = related.find(value => value.id === property.target); if (!clean) return []; if (!database) return undefined;
      const ids = clean.split(/\s*,\s*/).map(name => database.rows.find(row => rowTitle(database, row) === name)).filter((row): row is DatabaseRow => Boolean(row)).map(row => row.pageId || row.id);
      return ids.length ? ids : undefined;
    }
    default: return undefined;
  }
}
export function readDate(text: string): DateValue | undefined {
  const [from, to] = text.split(/\s*(?:→|–|\sto\s)\s*/), one = (value?: string): string | undefined => {
    if (!value) return; const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ](\d{1,2}:\d{2}))?$/.exec(value), dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?(?:\s+(\d{1,2}:\d{2}))?$/.exec(value);
    if (iso) return `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}${iso[4] ? 'T' + iso[4].padStart(5, '0') : ''}`;
    if (dotted) return `${dotted[3]}-${pad(+dotted[2])}-${pad(+dotted[1])}${dotted[4] ? 'T' + dotted[4].padStart(5, '0') : ''}`;
    const words: Record<string, number> = { today: 0, tomorrow: 1, yesterday: -1 }; if (value.toLowerCase() in words) return dateKey(addDays(new Date(), words[value.toLowerCase()]));
    const date = /\d/.test(value) ? new Date(value) : new Date(NaN); return Number.isFinite(date.getTime()) ? toStored(date, /\d:\d/.test(value)) : undefined;
  };
  const start = one(from.trim()), end = one(to?.trim()); return start ? { start, ...(end ? { end } : {}) } : undefined;
}
/** Tab separated text as spreadsheets write it, with quoted cells. */
export function parseTable(text: string): string[][] {
  const rows: string[][] = [[]]; let cell = '', quoted = false; const input = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) { if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; } else if (char === '"') quoted = false; else cell += char; }
    else if (char === '"' && !cell) quoted = true;
    else if (char === '\t') { rows.at(-1)!.push(cell); cell = ''; } else if (char === '\n') { rows.at(-1)!.push(cell); rows.push([]); cell = ''; } else cell += char;
  }
  rows.at(-1)!.push(cell); return rows;
}
/** The first table of copied HTML as rows of text, for a table copied from a web page or a document. */
export function htmlTable(html: string): string[][] | null {
  const table = new DOMParser().parseFromString(html, 'text/html').querySelector('table'); if (!table) return null;
  const rows = [...table.querySelectorAll('tr')].map(row => [...row.querySelectorAll('th,td')].map(cell => (cell.textContent || '').replace(/[ \t\r\n]+/g, ' ').trim())).filter(row => row.length);
  return rows.length ? rows : null;
}
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
/** Copied cells as an HTML table too, so that documents and spreadsheets take them as a table. */
export const writeHtmlTable = (rows: string[][]) => `<table>${rows.map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</table>`;
export const writeTable = (rows: string[][]) => rows.map(row => row.map(cell => /[\t\n"]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell).join('\t')).join('\n');
export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Values a new row needs so that an unsaved filter still shows it. */
export function filterValues(filter: Condition | undefined, database: Pick<NotesDatabase, 'properties'>): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const rule of topRules(completeFilter(filter))) {
    const property = database.properties.find(value => value.id === rule.property); if (!property || !editable(property) || rule.filters || !['is', 'contains'].includes(rule.operator)) continue;
    const value = Array.isArray(rule.value) ? rule.value : [rule.value];
    if (['select', 'status'].includes(property.type)) values[property.id] = value[0]; else if (['multi_select', 'relation'].includes(property.type)) values[property.id] = value; else if (['text', 'title', 'number', 'checkbox', 'url', 'email', 'phone'].includes(property.type) && rule.operator === 'is') values[property.id] = value[0];
  }
  return values;
}
