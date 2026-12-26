export class FormulaError extends Error { position?: number; end?: number; }
export type FormulaType = { kind: 'text' | 'number' | 'checkbox' | 'date' | 'person' | 'page' | 'list' | 'any' | 'empty'; of?: FormulaType; db?: string };
/** `=>` marks a value that is worked out per entry (current, index), `?` an optional and `…` a repeated one. */
export const formulaFunctions: { name: string; params: string[]; result: string }[];
export function evaluateFormula(expression: string, scope: { prop(name: string): unknown; has?(name: string): boolean; page?: unknown; me?: unknown; now?: number; variables?: Record<string, unknown> }): unknown;
export function checkFormula(expression: string, scope?: { type?(name: string, db?: string): FormulaType | undefined; variables?: string[] }): { type: FormulaType['kind']; of?: FormulaType['kind']; detail?: FormulaType; error?: string; position?: number; end?: number };
export function renameInFormula(expression: string, from: string, to: string, linked?: boolean): string;
