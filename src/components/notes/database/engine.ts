// The store's own rules, used here for things the interface decides at once: colours, groups and calculations.
import * as module from '../../../../host/notes/database-engine.mjs';
import type { Aggregation, Condition, DatabaseRow, DatabaseView, Grouping, NotesDatabase, Property } from '../../../lib/database';
import { completeFilter, formatDate, formatNumber } from './model';

type Rules = { matches(values: Record<string, unknown>, filter?: Condition, context?: unknown): boolean; groupValue(property: Property, grouping: Grouping, key: string, context?: unknown): unknown; groupCondition(property: Property, grouping: Grouping, key: string, context?: unknown): Condition };
const rules = module as unknown as Rules;
/** What a filter needs to know besides the row. */
export const contextOf = (database: Pick<NotesDatabase, 'properties'>, pageId?: string, me?: { name: string }) => ({ properties: database.properties, property: (id: string) => database.properties.find(property => property.id === id), pageId, me });
export function matches(row: DatabaseRow, filter: Condition | undefined, context: unknown) { const complete = completeFilter(filter); if (!complete) return false; try { return rules.matches(row.values, complete, context); } catch { return false; } }
export const colorOf = (row: DatabaseRow, view: DatabaseView, context: unknown, property?: string) => view.colors?.find(rule => rule.property === property && matches(row, rule.filter, context))?.color;
/** The value a row gets when it moves to a group. undefined: this kind of group cannot be set by moving. */
export function groupValue(property: Property, grouping: Grouping, key: string, from?: string, current?: unknown): unknown {
  if (property.readonly || ['formula', 'rollup', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by', 'unique_id', 'button', 'files'].includes(property.type)) return undefined;
  if (['multi_select', 'relation', 'person'].includes(property.type) && Array.isArray(current)) {
    // A card in several columns only trades the entry of the column it came from.
    const name = (value: unknown) => typeof value === 'object' && value ? String((value as { name?: string }).name || (value as { id?: string }).id) : String(value), rest = current.filter(value => name(value) !== from && name(value) !== key), next = key === '' ? [] : rules.groupValue(property, grouping, key); return key === '' ? rest : [...rest, ...(Array.isArray(next) ? next : [key])];
  }
  if (key === '') return property.type === 'checkbox' ? false : ['multi_select', 'relation', 'person'].includes(property.type) ? [] : null;
  return rules.groupValue(property, grouping, key);
}
export function calculationText(aggregation: Aggregation | string | undefined, value: unknown, property?: Property): string {
  if (value == null || value === '') return aggregation && ['sum', 'average', 'median', 'min', 'max', 'range'].includes(aggregation) ? '–' : '';
  if (String(aggregation).startsWith('percent')) return formatNumber(Number(value), 'percent', Math.abs(Number(value) * 100 % 1) > .05 ? 1 : 0);
  if (aggregation === 'date_range') return `${formatNumber(Number(value), 'comma')} ${Number(value) === 1 ? 'day' : 'days'}`;
  if (aggregation === 'earliest' || aggregation === 'latest') return formatDate(value, property);
  // A sum is written like the numbers it adds (the format of the property); only an average or median is cut to two decimals.
  if (typeof value === 'number') return ['sum', 'average', 'median', 'min', 'max', 'range'].includes(String(aggregation)) ? formatNumber(value, property?.numberFormat, property?.decimals ?? (Number.isInteger(value) || !['average', 'median'].includes(String(aggregation)) ? undefined : 2)) : formatNumber(value, 'comma');
  return String(value);
}
/** The rows of one group as a filter. */
export const groupCondition = (property: Property, grouping: Grouping, key: string) => rules.groupCondition(property, grouping, key);
