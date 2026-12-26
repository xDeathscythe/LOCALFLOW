import type { Aggregation, ChartData, ChartSettings, Condition, DatabaseRow, DatabaseView, Grouping, NotesDatabase, Property, Sort } from '../../src/lib/database';
import type { FormulaType } from './formula-language.mjs';
export { displayValue, isEmpty } from './database-values.mjs';
export type FilterContext = { properties?: Property[]; now?: number; me?: { name: string }; pageId?: string; variables?: Record<string, unknown>; label?: (database: string | undefined, id: string) => string };
type Get = (row: DatabaseRow, property: string) => unknown;
export function matches(values: Record<string, unknown>, filter?: Condition, context?: FilterContext): boolean;
/** Faster than matches() for many rows. */
export function compileFilter(filter?: Condition, context?: FilterContext): (values: Record<string, unknown>) => boolean;
export function filterFields(filter?: Condition): string[];
/** Operators to offer for a property; resultType is DatabasePageResult.result of a formula or rollup. */
export function operatorsFor(property: Property, resultType?: string): string[];
export function relativeRange(value: unknown, now?: number): [string, string];
export function calculate(aggregation: Aggregation | string | undefined, values: unknown[], property?: Property, options?: { groupValues?: string[] }): unknown;
export function uniqueValues(values: unknown[]): unknown[];
export function formula(expression: string, values: Record<string, unknown>): unknown;
export function propertyType(property: Property | undefined, database: NotesDatabase, find?: (id?: string) => NotesDatabase | undefined): FormulaType | undefined;
export function formulaTypes(database: NotesDatabase, find?: (id?: string) => NotesDatabase | undefined): { type(name: string, db?: string): FormulaType | undefined };
export function computedRows(database: NotesDatabase, databases?: NotesDatabase[], options?: FilterContext): DatabaseRow[];
export function queryRows(database: NotesDatabase, view?: Partial<DatabaseView>, databases?: NotesDatabase[], options?: FilterContext): DatabaseRow[];
export function sortRows(rows: DatabaseRow[], sorts?: Sort[], options?: FilterContext & { get?: Get }): DatabaseRow[];
export function viewGrouping(view?: Partial<DatabaseView>): Grouping | undefined;
export function groupsOf(property: Property | undefined, grouping: Partial<Grouping>, value: unknown, context?: FilterContext): { key: string; label: string; color?: string }[];
export function groupRows(rows: DatabaseRow[], property: Property, grouping: Partial<Grouping>, get: Get, context?: FilterContext): { key: string; label: string; color?: string; hidden: boolean; rows: DatabaseRow[] }[];
export function groupCondition(property: Property, grouping: Partial<Grouping>, key: string, context?: FilterContext): Condition;
/** The value to store when a row is dropped on a group; undefined when the group does not say. */
export function groupValue(property: Property | undefined, grouping: Partial<Grouping>, key: string, context?: FilterContext): unknown;
export function valuesFromFilter(filter: Condition | undefined, properties: Property[], context?: FilterContext): Record<string, unknown>;
export function chartData(rows: DatabaseRow[], database: NotesDatabase, chart: ChartSettings, get: Get, context?: FilterContext): ChartData;
