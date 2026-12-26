import type { Aggregation, Property, PropertyOption, StatusGroup, VerificationValue, DateValue } from '../../src/lib/database';
export type FormatOptions = { locale?: string; now?: number; /** title of a linked page */ label?: (id: string) => string | undefined; dateFormat?: Property['dateFormat']; timeFormat?: Property['timeFormat'] };
export const dayMs: number;
/** Plain text of any value, without formats. */
export function displayValue(value: unknown): string;
export function isEmpty(value: unknown): boolean;
export function isRich(value: unknown): value is { rich: { text: string; styles?: string[]; href?: string }[] };
export function plainText(value: { rich: { text: string }[] }): string;
/** Text of a value as its property shows it. */
export function formatValue(property: Partial<Property> | undefined, value: unknown, options?: FormatOptions | string): string;
export function formatCalculation(aggregation: Aggregation | string, value: unknown, property?: Partial<Property>, options?: FormatOptions): string;
export function formatNumber(value: unknown, format?: string, decimals?: number, locale?: string): string;
export const numberFormats: string[];
export function numberFormat(name: unknown): string | null;
/** Filled share of a bar or ring, 0 to 1. */
export function numberShare(property: Partial<Property>, value: unknown): number;
export function roundNumber(value: number, places?: number): number;
export function formatDate(value: DateValue | string | null | undefined, options?: FormatOptions): string;
export function formatPattern(time: number, pattern: string): string;
export function readDate(value: DateValue | string | null | undefined, zone?: string): { time: number; day: boolean; zoned: boolean } | null;
export function readDateText(text: string, format?: Property['dateFormat']): DateValue | null;
export function readNumber(text: unknown): number | null;
export function readCheckbox(value: unknown): boolean;
export function dateText(time: number, day?: boolean): string | null;
export function dayText(date: Date): string;
export function dayKey(value: DateValue | string | null | undefined, part?: 'start' | 'end'): string;
export function dayNumber(key: string): number;
export function shiftDay(key: string, days: number): string;
/** 1 Monday … 7 Sunday */
export function weekday(key: string): number;
export function isoWeek(key: string): { year: number; week: number };
export function daysInMonth(year: number, month: number): number;
export function addDate(text: string, amount: number, unit: string, zone?: string): string | null;
export function dateBetween(a: string, b: string, unit: string, zoneA?: string, zoneB?: string): number | null;
export function validZone(zone: unknown): boolean;
export function uniqueIdText(property: Partial<Property> | undefined, value: unknown): string;
export function verificationState(value: VerificationValue | null | undefined, now?: number): 'verified' | 'expired' | 'none';
export function safeUrl(value: unknown): string;
export function coerceValue(property: Partial<Property>, value: unknown, from?: Partial<Property>, options?: FormatOptions & { page?: (title: string) => string | undefined }): unknown;
export const convertible: Property['type'][];
export const computedTypes: Property['type'][];
export const statusGroups: { key: StatusGroup; label: string }[];
export function statusGroup(property: Partial<Property> | undefined, name: unknown): StatusGroup | '';
export function sortedOptions(property: Partial<Property> | undefined): PropertyOption[];
