import { displayValue } from '../database-engine.mjs';

// Values travel by property name in plain form; the store keeps them by property id in its own form.
const writable = new Set(['title', 'text', 'number', 'select', 'multi_select', 'status', 'date', 'checkbox', 'url', 'email', 'phone', 'person', 'relation', 'place', 'files']);
export const canWrite = property => writable.has(property.type) && !property.readonly;
const list = value => (Array.isArray(value) ? value : value === null || value === undefined || value === '' ? [] : String(value).split(',')).map(item => typeof item === 'string' ? item.trim() : item).filter(item => item !== '');
const same = (left, right) => String(left).localeCompare(String(right), undefined, { sensitivity: 'accent' }) === 0;

export function findProperty(database, name) {
  const property = database.properties.find(item => item.id === name) || database.properties.find(item => item.name === name) || database.properties.find(item => same(item.name, name));
  if (!property) throw new Error(`There is no property “${name}”. Properties: ${database.properties.map(item => item.name).join(', ')}.`);
  return property;
}

/** Converts named values. New select options are added to `properties`, which then has to be saved too. */
export async function toStored(database, values, relationTitles = async () => []) {
  const result = {}; let properties = database.properties, added = false;
  for (const [name, input] of Object.entries(values || {})) {
    const property = findProperty({ properties }, name);
    if (!canWrite(property)) throw new Error(`“${property.name}” is calculated and cannot be written.`);
    const option = value => {
      const known = (property.options || []).find(item => same(typeof item === 'string' ? item : item.name, value));
      if (known) return typeof known === 'string' ? known : known.name;
      const text = String(value).slice(0, 200); added = true;
      const current = properties.find(item => item.id === property.id), next = { ...current, options: [...(current.options || []), { name: text }] };
      if (!(current.options || []).some(item => same(item.name ?? item, text))) properties = properties.map(item => item.id === property.id ? next : item);
      return text;
    };
    let value = input;
    if (input === null || input === '') value = property.type === 'checkbox' ? false : ['multi_select', 'relation', 'person', 'files'].includes(property.type) ? [] : null;
    else if (property.type === 'number') { value = Number(String(input).replace(/[\s,](?=\d{3}\b)/g, '')); if (!Number.isFinite(value)) throw new Error(`“${property.name}” needs a number.`); }
    else if (property.type === 'checkbox') value = input === true || /^(true|yes|1|done|checked)$/i.test(String(input));
    else if (['select', 'status'].includes(property.type)) value = option(Array.isArray(input) ? input[0] : input);
    else if (property.type === 'multi_select') value = list(input).map(option);
    else if (property.type === 'person') value = list(input);
    else if (property.type === 'date') {
      const range = typeof input === 'object' ? input : { start: String(input).split(/\s*(?:→|\.\.|\/)\s*/)[0], end: String(input).split(/\s*(?:→|\.\.|\/)\s*/)[1] };
      const valid = text => /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(text) && !Number.isNaN(Date.parse(text));
      if (!valid(range.start || '') || (range.end && !valid(range.end))) throw new Error(`“${property.name}” needs a date such as 2026-12-25 or 2026-12-25T10:30.`);
      value = { ...(typeof input === 'object' ? input : {}), start: range.start, ...(range.end ? { end: range.end } : {}) };
    } else if (property.type === 'relation') {
      const options = await relationTitles(property.target);
      value = list(input).map(item => { const found = options.find(entry => entry.value === item) || options.find(entry => same(entry.label, item)); if (!found) throw new Error(`No page “${item}” for “${property.name}”.`); return found.value; });
    } else if (!['place', 'files'].includes(property.type)) value = typeof input === 'string' ? input : displayValue(input);
    result[property.id] = value;
  }
  return { values: result, properties: added ? properties : undefined };
}

export function fromStored(database, row, related = []) {
  const titles = new Map(related.flatMap(target => { const title = target.properties.find(property => property.type === 'title')?.id; return target.rows.map(item => [item.pageId || item.id, displayValue(item.values[title]) || 'Untitled']); }));
  const values = {};
  for (const property of database.properties) {
    const value = row.values[property.id];
    if (value === undefined || value === null || value === '' || property.type === 'button') continue;
    values[property.name] = property.type === 'relation' ? list(value).map(id => titles.get(id) || id)
      : property.type === 'date' && value?.start ? value.end ? `${value.start} → ${value.end}` : value.start
      : typeof value === 'number' || typeof value === 'boolean' || Array.isArray(value) && value.every(item => typeof item !== 'object') ? value : displayValue(value);
  }
  return { pageId: row.pageId || row.id, rowId: row.id, title: displayValue(row.values[database.properties.find(property => property.type === 'title').id]) || 'Untitled', properties: values };
}
