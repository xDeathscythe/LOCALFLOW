import type { DatabaseProperty } from './types';

// Only editors with a lossless conversion may write. Future and computed properties are read-only.
const editable = new Set(['title', 'text', 'number', 'select', 'multi_select', 'status', 'date', 'checkbox', 'url', 'email', 'phone']);
export const canWriteProperty = (property: DatabaseProperty): boolean => !property.readonly && editable.has(property.type);
export function writableValues(properties: DatabaseProperty[], values: Record<string, unknown>) {
  return Object.fromEntries(properties.filter(property => canWriteProperty(property) && Object.hasOwn(values, property.id)).map(property => [property.id, values[property.id]]));
}
