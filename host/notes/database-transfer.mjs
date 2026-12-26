// Cells and rows in and out: copy, paste, fill, bulk edits, CSV files and simple tables.
import { randomUUID } from 'node:crypto';
import { coerceValue, computedTypes, displayValue, formatValue, isEmpty, readCheckbox, readDateText, readNumber, safeUrl } from './database-values.mjs';
import { storedResolver } from './stored-page.mjs';
import { withOptions } from './database-rows.mjs';
const listOf = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value], choices = ['select', 'multi_select', 'status'];

/** Rows of a delimited text. Quoted fields may hold separators and line breaks. */
export function parseTable(text, delimiter) {
  const source = String(text).replace(/^\uFEFF/, ''); if (source.length > 50_000_000) throw new Error('This file is too large.');
  if (!delimiter) { const counts = [',', ';', '\t', '|'].map(mark => { let quoted = false, count = 0; for (const char of source.slice(0, 20000)) { if (char === '"') quoted = !quoted; else if (char === mark && !quoted) count++; else if (char === '\n' && !quoted && count) break; } return count; }); delimiter = [',', ';', '\t', '|'][counts.indexOf(Math.max(...counts))]; }
  const rows = []; let row = [], field = '', quoted = false, start = true;
  for (let i = 0; i < source.length; i++) { const char = source[i]; if (quoted) { if (char === '"') { if (source[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += char; } else if (char === '"' && start) { quoted = true; start = false; } else if (char === delimiter) { row.push(field); field = ''; start = true; } else if (char === '\n' || char === '\r') { if (char === '\r' && source[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; start = true; } else { field += char; start = false; } }
  if (quoted) throw new Error('Unclosed CSV field.'); if (field || row.length) { row.push(field); rows.push(row); } return rows;
}
/** Best type for a column of texts. */
export function guessType(values) {
  const filled = values.map(value => String(value ?? '').trim()).filter(Boolean); if (!filled.length) return 'text'; const all = test => filled.every(test);
  if (all(value => /^(yes|no|true|false|✓|☐|☑)$/i.test(value)) || (filled.length === values.length && all(value => /^(yes|no)$/i.test(value)))) return 'checkbox';
  if (all(value => /^[-+(]?[\p{Sc}]?\s?[-+]?[\d][\d.,\s'’]*\)?\s?(%|[\p{Sc}])?$/u.test(value) && !/^0\d/.test(value) && !/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(value) && readNumber(value) !== null)) return 'number';
  if (all(value => readDateText(value))) return 'date'; if (all(value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return 'email'; if (all(value => /^https?:\/\/\S+$/i.test(value))) return 'url'; if (all(value => /^\+?[\d\s()/.-]{7,}$/.test(value) && value.replace(/\D/g, '').length >= 7)) return 'phone';
  const unique = new Set(filled); if (filled.length >= 5 && unique.size <= Math.max(2, Math.min(20, filled.length / 3)) && all(value => value.length <= 40)) return 'select';
  const parts = filled.flatMap(value => value.split(/\s*,\s*/)), tags = new Set(parts); return filled.length >= 5 && parts.length > filled.length * 1.3 && tags.size <= Math.min(20, parts.length / 3) && all(value => value.length <= 120) && parts.every(value => value && value.length <= 30) ? 'multi_select' : 'text';
}

export function createDatabaseTransfer(context, writer, rows, structure) {
  const { storage } = context;
  const editable = (database, id) => { const property = database.properties.find(item => item.id === id); if (!property) throw new Error('Property not found.'); return property; };
  const titleIndex = id => { const map = new Map(); return title => { if (!map.size) { const column = `$.values.${JSON.stringify(rows.titleOf(storage.database.metadata(id)))}`; map.set('', undefined); for (const row of storage.db.prepare("SELECT id,json_extract(payload,'$.pageId') AS page,json_extract(payload,?) AS title FROM database_rows WHERE database_id=? ORDER BY position DESC").all(column, id)) if (typeof row.title === 'string') map.set(row.title.trim().toLocaleLowerCase(), row.page || row.id); } return map.get(title.trim().toLocaleLowerCase()); }; };
  /** Turns values into those of a property and collects new options. */
  function reader(database) {
    const names = new Map(), titles = new Map(), resolver = storedResolver(storage, writer.env());
    return { names, read(property, value, from) {
      if (property.type === 'relation' && !titles.has(property.id)) titles.set(property.id, storage.database.exists(property.target) ? titleIndex(property.target) : () => undefined);
      if (from?.type === 'relation' && property.type === 'relation' && from.target !== property.target) { value = listOf(value).map(id => resolver.label(from.target, id)); from = undefined; }
      const next = coerceValue(property, value, from, { page: titles.get(property.id), label: id => resolver.label(from?.target, id) }); if (choices.includes(property.type)) { if (!names.has(property.id)) names.set(property.id, new Set()); for (const name of listOf(next)) names.get(property.id).add(name); } return next;
    } };
  }
  const write = (database, changes, names, options = {}) => { const properties = names.size && !options.keepOptions ? withOptions(database.properties, names) : database.properties; return writer.write({ id: database.id, revision: database.revision, ...(properties !== database.properties ? { properties } : {}), rows: changes }, { ...options, internal: properties !== database.properties }); };
  const open = (id, revision) => { const database = writer.metadata(id); if (revision !== undefined && revision !== database.revision) throw new Error('This database changed elsewhere. Reload before saving.'); return database; };

  function edit({ id, revision, rowIds, values, mode = 'set' }) {
    const database = open(id, revision), found = rows.readRows(id, rowIds), same = (a, b) => typeof a === 'object' && a ? (a.id && a.id === b?.id) || displayValue(a) === displayValue(b) : a === b; for (const key of Object.keys(values)) if (computedTypes.includes(editable(database, key).type)) throw new Error('This property cannot be edited.');
    const changes = found.map(row => ({ id: row.id, values: Object.fromEntries(Object.entries(values).map(([key, value]) => { const old = row.values[key]; if (mode === 'set' || !['multi_select', 'person', 'files', 'relation'].includes(editable(database, key).type)) return [key, value]; return [key, mode === 'add' ? [...listOf(old), ...listOf(value).filter(item => !listOf(old).some(entry => same(entry, item)))] : listOf(old).filter(entry => !listOf(value).some(item => same(entry, item)))]; })) }));
    return { revision: write(database, changes, new Map()).revision };
  }
  const quoteCell = text => /[\t\n\r"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  function copy({ id, rowIds, properties }) {
    const database = writer.metadata(id), found = rows.readRows(id, rowIds), columns = (properties || database.properties.map(property => property.id)).map(key => editable(database, key)).filter(property => property.type !== 'button'), resolver = storedResolver(storage, writer.env()); resolver.prepare(id, found, columns);
    const cells = found.map(row => { const { values } = resolver.row(id, row, columns); return columns.map(property => values[property.id] ?? null); }), text = cells.map(line => line.map((value, index) => quoteCell(formatValue(columns[index], value, { label: ref => resolver.label(columns[index].target, ref) }))).join('\t')).join('\n');
    return { databaseId: id, columns, cells, rows: found, text };
  }
  function paste({ id, revision, clipboard, text, rowIds, rowId, properties, property, createOptions = true }) {
    const database = open(id, revision), title = rows.titleOf(database), source = clipboard?.cells ? clipboard : { columns: [], cells: parseTable(String(text ?? '').replace(/\r?\n$/, ''), '\t') }; if (!source.cells.length) throw new Error('There is nothing to paste.');
    const all = database.properties.map(item => item.id), columns = properties || (property ? all.slice(Math.max(0, all.indexOf(property))) : null), targets = rowIds || (rowId ? [rowId] : []), { names, read } = reader(database);
    // Whole rows go to the properties with the same names, cells to the columns from the first cell on.
    const slots = columns ? columns.map(key => editable(database, key)) : source.columns.length ? source.columns.map(from => database.properties.find(item => item.id === from.id && item.type === from.type) || database.properties.find(item => item.name === from.name) || (from.type === 'title' ? database.properties.find(item => item.type === 'title') : null)) : [title, ...all.filter(key => key !== title)].map(key => editable(database, key));
    const single = source.cells.length === 1 && source.cells[0].length === 1, height = single ? Math.max(1, targets.length) : targets.length > source.cells.length && targets.length % source.cells.length === 0 ? targets.length : source.cells.length, width = single ? columns ? Math.max(1, properties ? columns.length : 1) : 1 : Math.max(...source.cells.map(line => line.length));
    const changes = [], added = [], found = new Map(rows.readRows(id, targets).flatMap(row => [[row.id, row], [row.pageId, row]]));
    for (let y = 0; y < height; y++) {
      const line = source.cells[y % source.cells.length], values = {}; for (let x = 0; x < width; x++) { const slot = slots[x], index = single ? 0 : x; if (!slot || index >= line.length || computedTypes.includes(slot.type)) continue; const from = source.columns[index]; values[slot.id] = read(slot, from ? line[index] : String(line[index]).trim() === '' ? null : line[index], from); if (slot.type === 'title') values[slot.id] ??= 'Untitled'; }
      const row = found.get(targets[y]); if (row) { if (Object.keys(values).length) changes.push({ id: row.id, values }); } else if (!targets[y]) added.push({ values, label: values[title] });
    }
    if (!createOptions) for (const [key, wanted] of names) { const known = new Set((database.properties.find(item => item.id === key).options || []).map(option => option.name)); for (const change of [...changes, ...added]) if (key in change.values) change.values[key] = Array.isArray(change.values[key]) ? change.values[key].filter(name => known.has(name)) : known.has(change.values[key]) ? change.values[key] : null; wanted.clear(); }
    if (database.locked) names.clear(); write(database, changes, names); const created = added.length ? rows.addRows(id, added.map(entry => ({ ...entry, templateId: 'none' }))).rowIds : []; return { revision: writer.revision(id), rowIds: [...changes.map(change => change.id), ...created], added: created };
  }
  function fill({ id, revision, rowIds, properties, direction }) {
    const database = open(id, revision), found = rows.readRows(id, rowIds), columns = properties.map(key => editable(database, key)), { names, read } = reader(database), resolver = storedResolver(storage, writer.env()), changes = [];
    for (const [index, row] of found.entries()) { if (direction === 'down' && !index) continue; const values = {}; for (const [place, property] of columns.entries()) { if (computedTypes.includes(property.type) || (direction === 'right' && !place)) continue; values[property.id] = direction === 'down' ? found[0].values[property.id] ?? null : read(property, resolver.get(id, row, columns[0].id), resolver.database(id).byId.get(columns[0].id)); if (property.type === 'title') values[property.id] = displayValue(values[property.id]) || 'Untitled'; } if (Object.keys(values).length) changes.push({ id: row.id, values }); }
    return { revision: write(database, changes, names).revision };
  }
  const unguard = text => /^'[=+@\t\r-]/.test(text) ? text.slice(1) : text;
  /** Adds or updates rows from columns of texts. */
  function importTable({ id, revision, parentId, label, headers, lines, mapping = {}, key, preview = false }) {
    if (lines.length > 50000) throw new Error('A database holds at most 50000 rows.'); const width = Math.max(headers.length, ...lines.slice(0, 1000).map(line => line.length)), existing = id ? open(id, revision) : null, used = new Set(), counted = new Map();
    const columns = Array.from({ length: width }, (_, index) => {
      let name = String(headers[index] || '').trim().slice(0, 200) || `Column ${index + 1}`; const times = counted.get(name) || 0; counted.set(name, times + 1); if (times) name = `${name} ${times + 1}`;
      const samples = lines.map(line => unguard(String(line[index] ?? ''))), wish = mapping[index] ?? mapping[headers[index]] ?? mapping[name]; let property;
      if (existing && wish !== 'new' && wish !== 'skip') { property = wish ? existing.properties.find(item => item.id === wish) : existing.properties.find(item => item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase() && !used.has(item.id)); if (wish && !property) throw new Error(`Choose a property for the column "${name}".`); if (property) used.add(property.id); }
      return { index, name, type: property?.type || (!existing && index === 0 ? 'title' : guessType(samples.slice(0, 5000))), property, skip: wish === 'skip' || (property && computedTypes.includes(property.type)), samples: samples.filter(Boolean).slice(0, 5) };
    });
    const describe = () => columns.map(({ index, name, type, property, skip, samples }) => ({ index, name, type, ...(property && !skip ? { property: property.id } : {}), samples }));
    const fresh = columns.filter(column => !column.property && !column.skip), keyColumn = key && columns.find(column => column.property?.id === key), known = new Map();
    if (keyColumn) for (const row of structure.everyRow(id)) { const value = formatValue(keyColumn.property, row.values[key]).trim().toLocaleLowerCase(); if (value && !known.has(value)) known.set(value, row.id); }
    const keyOf = line => { const value = coerceValue(keyColumn.property, unguard(String(line[keyColumn.index] ?? ''))); return isEmpty(value) ? '' : formatValue(keyColumn.property, value).trim().toLocaleLowerCase(); }, filled = lines.filter(line => line.some(cell => String(cell ?? '').trim()));
    if (preview) { let updated = 0; if (keyColumn) for (const line of filled) if (known.has(keyOf(line))) updated++; return { ...(id ? { id, revision: existing.revision } : {}), added: filled.length - updated, updated, columns: describe() }; }
    const names = new Set((existing?.properties || []).map(property => property.name)), make = column => { let name = column.name, n = 2; while (names.has(name)) name = `${column.name} ${n++}`; names.add(name); column.property = { id: column.type === 'title' ? 'title' : randomUUID(), name, type: column.type, ...(choices.includes(column.type) ? { options: [] } : {}) }; return column.property; };
    let database = existing;
    if (!database) { const properties = fresh.map(make); if (!properties.some(property => property.type === 'title')) properties.unshift({ id: 'title', name: names.has('Name') ? 'Title' : 'Name', type: 'title' }); const item = structure.newDatabase(parentId, label || 'Imported table', { properties, views: [{ id: randomUUID(), name: 'Table', type: 'table', sorts: [], colors: [] }], rows: [] }); id = item.id; database = writer.metadata(id); }
    else if (fresh.length) { structure.read(id); structure.save(id, { properties: [...database.properties, ...fresh.map(make)] }); database = writer.metadata(id); }
    const title = rows.titleOf(database), { names: options, read } = reader(database), added = [], changes = new Map(), active = columns.filter(column => column.property && !column.skip);
    for (const line of filled) {
      const values = {}; for (const { index, property } of active) { const text = unguard(String(line[index] ?? '')).trim(); if (!text) continue; const current = database.properties.find(item => item.id === property.id); values[property.id] = property.type === 'checkbox' ? readCheckbox(text) : read(current, property.type === 'url' ? safeUrl(text) || text : text); }
      const match = keyColumn && known.get(keyOf(line)); if (match) changes.set(match, { ...changes.get(match), ...values }); else added.push({ values, label: values[title], templateId: 'none' });
    }
    // What updated rows held before, so that the merge can be undone.
    const previous = changes.size ? new Map(rows.readRows(id, [...changes.keys()]).map(row => [row.id, row.values])) : new Map(), before = [...changes].map(([row, values]) => ({ id: row, values: Object.fromEntries(Object.keys(values).map(key => [key, previous.get(row)?.[key] ?? null])) }));
    const properties = withOptions(database.properties, options); if (properties !== database.properties || changes.size) writer.write({ id, revision: database.revision, ...(properties !== database.properties ? { properties } : {}), rows: [...changes].map(([row, values]) => ({ id: row, values })) }, { internal: true, automations: false });
    const rowIds = added.length ? rows.addRows(id, added, { options: { automations: false } }).rowIds : []; return { id, revision: writer.revision(id), added: added.length, updated: changes.size, columns: describe(), rowIds, before, after: [...changes].map(([row, values]) => ({ id: row, values })) };
  }
  function importCsv({ text, delimiter, ...value }) { const [headers = [], ...lines] = parseTable(text, delimiter); if (!headers.length) throw new Error('This file is empty.'); return importTable({ ...value, headers, lines }); }
  const nodeText = node => node?.type === 'text' ? node.text || '' : node?.type === 'hardBreak' ? '\n' : (node?.content || []).map(nodeText).join(['tableCell', 'tableHeader'].includes(node?.type) ? '\n' : '') || String(node?.attrs?.label || '');
  function fromTable({ parentId, label, header, table }) {
    const cells = Array.isArray(table) ? table.map(line => line.map(cell => String(cell ?? ''))) : (table?.content || []).map(line => (line.content || []).map(nodeText)); if (!cells.length || !cells[0].length) throw new Error('This table is empty.');
    const first = header ?? (Array.isArray(table) || (table.content[0].content || []).every(cell => cell.type === 'tableHeader')), result = importTable({ parentId, label: label || 'Table', headers: first ? cells[0] : cells[0].map((_, index) => index ? `Column ${index + 1}` : 'Name'), lines: first ? cells.slice(1) : cells }); return { id: result.id, rows: result.added };
  }
  return { edit, copy, paste, fill, importCsv, importTable, fromTable };
}
