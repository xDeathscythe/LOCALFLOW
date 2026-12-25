// Databases of a Notion export. HTML row pages carry typed properties, CSV files carry the rows, their order and the
// column names. Both describe the same records; a value found in only one of them is still kept.
import { createHash } from 'node:crypto';
import { dateOrder, guessColumn, optionsOf, parseCsv, parseDate, parseNumber } from './import/guess.mjs';
export { parseCsv };

const typeOf = { file: 'files', phone_number: 'phone', auto_increment_id: 'unique_id', location: 'place' };
const known = new Set('title text number select multi_select status date person files checkbox url email phone formula relation rollup created_time created_by last_edited_time last_edited_by unique_id place verification button'.split(' '));
const colorOf = element => [...element.classList].map(name => name.match(/^select-value-color-(\w+)$/)?.[1]).find(Boolean);
const personOf = element => { const copy = element.cloneNode(true); for (const part of copy.querySelectorAll('img,.icon,.user-icon')) part.remove(); return { name: copy.textContent.trim() }; };
const dateOf = (element, text) => {
  const times = [...element.querySelectorAll('time')], stamps = times.map(time => time.getAttribute('datetime')).filter(Boolean);
  if (stamps.length) return { start: stamps[0], end: stamps[1] || null };
  return parseDate(times.length === 2 ? times.map(time => time.textContent).join(' → ') : times[0]?.textContent || text);
};
export function readRowProperties(document, link) {
  return [...document.querySelectorAll('table.properties tr')].map(row => {
    const name = row.querySelector('th')?.textContent.trim(), cell = row.querySelector('td'), text = cell?.textContent.trim() || '';
    const source = [...row.classList].find(name => name.startsWith('property-row-'))?.slice(13) || 'text', type = known.has(typeOf[source] || source) ? typeOf[source] || source : 'text';
    if (!name || !cell) return null;
    const result = { name, type, source, text, value: text || null };
    if (type === 'date' || type === 'created_time' || type === 'last_edited_time') result.value = text ? dateOf(cell, text) : null;
    if (type === 'number') { const number = parseNumber(text); result.value = number ? number.value : null; result.format = number?.format; result.failed = Boolean(text && !number); }
    if (type === 'checkbox') result.value = Boolean(cell.querySelector('.checkbox-on'));
    // A formula or rollup that gives yes or no shows only a box.
    if (['formula', 'rollup'].includes(type) && !text && cell.querySelector('.checkbox')) result.text = result.value = cell.querySelector('.checkbox-on') ? 'Yes' : 'No';
    if (['select', 'status', 'multi_select'].includes(type)) {
      const chips = [...cell.querySelectorAll('.selected-value, .status-value')]; result.options = chips.map(chip => ({ name: chip.textContent.trim(), color: colorOf(chip) }));
      const names = chips.length ? result.options.map(option => option.name) : text ? [text] : []; result.value = type === 'multi_select' ? names : names[0] ?? null;
    }
    if (type === 'relation') { result.links = [...cell.querySelectorAll('a')].map(anchor => ({ id: anchor.getAttribute('data-notion-page-id')?.replace(/-/g, ''), href: anchor.getAttribute('href') || '', title: anchor.textContent.trim() })).map(item => ({ title: item.title, url: item.id ? `localflow-note://notion-${item.id}` : link(item.href) })); result.value = result.links.map(item => item.url.startsWith('localflow-note://') ? item.url.slice(17).split('#')[0] : item.url); }
    if (['person', 'created_by', 'last_edited_by'].includes(type)) { const people = [...cell.querySelectorAll('.user')]; result.value = people.length ? people.map(personOf) : text ? text.split(/,\s*/).map(name => ({ name })) : []; }
    if (type === 'files') result.value = [...cell.querySelectorAll('a, img')].filter(item => !(item.localName === 'img' && item.closest('a'))).map(item => { const url = link(item.getAttribute('href') || item.getAttribute('src') || ''); return { name: item.textContent.trim() || decodeURIComponent((url || '').split('/').at(-1) || 'File'), url }; });
    if (type === 'url') result.value = cell.querySelector('a')?.getAttribute('href') || text || null;
    if (type === 'text' && text) { const outside = [...cell.querySelectorAll('a[href^="http"]')].filter(anchor => anchor.textContent.trim() && !anchor.getAttribute('href').includes(anchor.textContent.trim().replace(/…$/, ''))); for (const anchor of outside) anchor.textContent = `${anchor.textContent.trim()} (${anchor.getAttribute('href')})`; if (outside.length) result.value = cell.textContent.trim(); }
    return result;
  }).filter(Boolean);
}

/** Notion writes a relation in CSV and Markdown as "Title (address-with-ID), Other (…)". */
const reference = /(.*?)\s*\(((?:https?:\/\/[^\s()]*|[^()]*(?:\([^()]*\)[^()]*)*?)[a-f0-9]{32}[^()]*)\)(?:,\s*|$)/gsy;
export function readReferences(text) {
  const result = []; reference.lastIndex = 0; let end = 0, match;
  while (end < text.length && (match = reference.exec(text))) { result.push({ title: match[1].trim(), href: match[2].trim() }); end = reference.lastIndex; }
  return end >= text.length && result.length ? result : null;
}
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Pairs [entry, page] of CSV titles with "@Month D, YYYY" and page titles that show those days as "@Today", "@Last Monday"… */
export function relativeDates(entries, pages) {
  const mention = /@((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4})/g, day = 86_400_000;
  const dated = entries.map(text => [...text.matchAll(mention)].map(match => Date.parse(`${match[1]} UTC`))); if (!dated.some(list => list.length)) return [];
  const say = (time, today, start) => {
    const diff = Math.round((time - today) / day); if (diff === 0) return 'Today'; if (diff === -1) return 'Yesterday'; if (diff === 1) return 'Tomorrow';
    const week = value => Math.floor((value / day + 4 - start) / 7), name = days[new Date(time).getUTCDay()], gap = week(time) - week(today);
    return gap === 0 ? name : gap === -1 ? `Last ${name}` : gap === 1 ? `Next ${name}` : null;
  };
  let best = [];
  for (const today of new Set(dated.flat())) for (const start of [1, 0]) {
    const open = pages.map((title, index) => [title, index]), pairs = [];
    entries.forEach((text, index) => { let at = 0; const shown = text.replace(mention, full => { const label = say(dated[index][at++], today, start); return label ? `@${label}` : full; }); if (shown === text) return; const found = open.findIndex(([title]) => title === shown); if (found >= 0) pairs.push([index, open.splice(found, 1)[0][1]]); });
    if (pairs.length > best.length) best = pairs;
  }
  return best;
}
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 12);
const groups = { to_do: 'todo', todo: 'todo', in_progress: 'in_progress', complete: 'complete' };

/**
 * item: the database page, csv: its text, children: its row pages {id,label,rowTitle,rowProperties,rowText}.
 * link(value) resolves an address, page(id) returns an exported page. Returns { database, pages } where pages are rows
 * the export has no page file for.
 */
export function databaseFromExport(item, csv, children, { link = value => value, isFile = () => false, warn = () => {} } = {}) {
  let [headers = [], ...entries] = csv ? parseCsv(csv) : [[]];
  headers = headers.map((name, index) => name.trim() || (index ? `Column ${index + 1}` : 'Name'));
  const typed = new Map(); for (const child of children) for (const property of child.rowProperties || []) if (!typed.has(property.name)) typed.set(property.name, property.type);
  const titles = children.map(child => child.rowTitle ?? child.label), normal = value => String(value ?? '').trim().replace(/\s+/g, ' ');
  // The title is the one column that row pages do not repeat as a property; without row pages it is the first one.
  let title = 0;
  if (children.length && headers.length > 1) {
    const names = new Set(titles.map(normal)), score = headers.map((name, index) => typed.has(name) ? -1 : entries.reduce((sum, entry) => sum + (names.has(normal(entry[index]) || 'Untitled') ? 1 : 0), 0));
    title = Math.max(0, score.indexOf(Math.max(...score)));
  }
  if (!headers.length) headers = ['Name'];
  // Rows and pages are matched by title; equal titles by the property values they share.
  const open = new Map(); children.forEach((child, index) => { const name = normal(titles[index]); open.set(name, [...(open.get(name) || []), child]); });
  const rows = [], pages = [], seen = new Map();
  for (const entry of entries) {
    if (entry.length === 1 && !entry[0] && headers.length > 1) continue;
    const name = normal(entry[title]), list = open.get(name) || open.get(name || 'Untitled') || [];
    let at = 0;
    if (list.length > 1) { const cells = new Map(headers.map((header, index) => [header, normal(entry[index])])); const score = list.map(child => (child.rowProperties || []).reduce((sum, property) => sum + (normal(property.text) === cells.get(property.name) || (property.type === 'date' && JSON.stringify(parseDate(cells.get(property.name) || '')) === JSON.stringify(property.value)) ? 1 : 0), 0)); at = score.indexOf(Math.max(...score)); }
    const child = list.splice(at, 1)[0];
    rows.push({ child, entry, name });
  }
  // Markdown names a page by its title as Notion showed it on the day of the export: "@Today" where the CSV has the date.
  const retitled = new Map(), waiting = rows.filter(row => !row.child), left = children.filter(child => !rows.some(row => row.child === child));
  if (waiting.length && left.length) for (const [row, child] of relativeDates(waiting.map(row => row.name), left.map((child, index) => normal(titles[children.indexOf(child)])))) { waiting[row].child = left[child]; retitled.set(left[child].id, waiting[row].name); }
  for (const row of rows) {
    if (row.child) continue; const name = row.name, count = (seen.get(name) || 0) + 1; seen.set(name, count);
    row.child = { id: `${item.id}-row-${hash(`${name}\0${count}`)}`, kind: 'note', label: (name || 'Untitled').slice(0, 300), children: [], content: '' }; row.only = true; pages.push(row.child);
  }
  for (const child of children) if (!rows.some(row => row.child === child)) rows.push({ child, entry: null });

  const spilled = [], spill = (name, list) => { let key = `${hash(name)}-text`; while (spilled.some(item => item.id === key)) key += '1'; spilled.push({ id: key, name, type: 'text' }); list.forEach((value, at) => { if (value) values[at][key] = value; }); };
  const names = [...headers]; for (const name of typed.keys()) if (!names.includes(name)) names.push(name);
  const properties = [], values = rows.map(() => ({})), used = new Set(); let nextUniqueId;
  names.forEach((name, index) => {
    const id = `p${index}`; let label = name; for (let count = 2; used.has(label); count++) label = `${name} ${count}`; used.add(label);
    if (index === title) { properties.push({ id, name: label, type: 'title' }); rows.forEach((row, at) => { values[at][id] = (retitled.get(row.child.id) ?? row.child.rowTitle ?? row.entry?.[title] ?? row.child.label) || 'Untitled'; }); return; }
    const cells = rows.map(row => row.child.rowProperties?.find(property => property.name === name)), texts = rows.map((row, at) => (typed.get(name) ? cells[at]?.text : row.entry?.[index]) ?? row.entry?.[index] ?? cells[at]?.text ?? '');
    let type = typed.get(name), property = { id, name: label, type: type || 'text' }; const put = list => list.forEach((value, at) => { values[at][id] = value; });
    if (type) property.source = { type: cells.find(Boolean)?.source || type };
    if (type === 'number' && cells.some(cell => cell?.failed)) type = 'text';
    if (!type || ['formula', 'rollup', 'button'].includes(type)) {
      // Relations and files are recognised by the addresses in the cell, everything else by its form.
      const filled = texts.filter(text => text.trim()), references = type ? null : filled.map(readReferences);
      if (references?.length && references.every(Boolean)) {
        property.type = 'relation'; const missing = [];
        put(texts.map(text => (text.trim() ? readReferences(text) : []).flatMap(item => { const url = link(item.href); if (url.startsWith('localflow-note://')) return [url.slice(17).split('#')[0]]; missing.push(item.title); return []; })));
        if (missing.length && missing.length === references.flat().length) { property = { id, name: label, type: 'text' }; put(texts.map(text => text ? readReferences(text).map(item => item.title).join(', ') : null)); warn(`“${name}” links to pages outside this export; their titles were kept as text.`, true); }
        else if (missing.length) warn(`“${name}”: ${missing.length} linked ${missing.length === 1 ? 'page is' : 'pages are'} not in this export: ${[...new Set(missing)].slice(0, 5).join(', ')}`, true);
      } else if (!type && filled.length && filled.every(text => text.split(/,\s*/).every(isFile))) {
        property.type = 'files'; put(texts.map(text => text.split(/,\s*/).filter(Boolean).map(part => ({ name: decodeURIComponent(part.split('/').at(-1)), url: link(part) }))));
      } else {
        const { values: list, unclear, ...guess } = guessColumn(name, texts); Object.assign(property, guess); put(list);
        if (unclear) warn(`“${name}”: day and month of its dates cannot be told apart; month first was assumed.`);
      }
      if (type === 'formula') { property.warning = 'Notion does not export formulas. The results were kept as values.'; warn(`“${name}” was a formula. Notion does not export the formula itself; its results were kept as values.`, true); }
      if (type === 'rollup') { property.warning = 'Notion does not export rollup settings. The results were kept as values.'; warn(`“${name}” was a rollup. Its results were kept as values; it can be set up again from the relation.`, true); }
      if (type === 'button') { property.type = 'button'; property.actions = []; property.buttonLabel = name; property.warning = 'Notion does not export what a button does.'; put(rows.map(() => null)); warn(`“${name}” is a button. Notion does not export what it does.`, true); }
    } else if (type === 'text' && typed.get(name) === 'number') { property.type = 'text'; put(texts.map(text => text || null)); }
    else {
      const order = dateOrder(texts);
      put(rows.map((row, at) => {
        const cell = cells[at]; if (cell) return cell.value;
        const text = texts[at]; if (!text) return type === 'multi_select' || type === 'relation' || type === 'person' || type === 'files' ? [] : type === 'checkbox' ? false : null;
        if (type === 'number') return parseNumber(text)?.value ?? null; if (type === 'checkbox') return /^yes$/i.test(text); if (/date|_time/.test(type)) return parseDate(text, order.order);
        if (type === 'multi_select') return text.split(/,\s*/); if (type === 'person' || type.endsWith('_by')) return text.split(/,\s*/).map(name => ({ name }));
        if (type === 'relation') return (readReferences(text) || []).map(item => link(item.href)).filter(url => url.startsWith('localflow-note://')).map(url => url.slice(17)); return text;
      }));
      // What a column cannot hold is kept beside it as text, so that no value is lost.
      if (['date', 'created_time', 'last_edited_time'].includes(type)) { const unread = rows.map((row, at) => !values[at][id] && (cells[at]?.text || texts[at] || '').trim() ? (cells[at]?.text || texts[at]).trim() : null); if (unread.some(Boolean)) { spill(`${label} (as written)`, unread); warn(`“${name}”: ${unread.filter(Boolean).length} dates have a form that could not be read; they were kept as text in “${label} (as written)”.`, true); } }
      if (['select', 'status', 'multi_select'].includes(type)) {
        const colors = new Map(); for (const cell of cells) for (const option of cell?.options || []) if (option.color && !colors.has(option.name)) colors.set(option.name, option.color);
        property.options = optionsOf(values.flatMap(row => row[id] ?? []).map(String)).map(option => ({ ...option, color: colors.get(option.name) || (colors.size ? 'default' : option.color) }));
        if (type === 'status') { const guess = guessColumn('status', property.options.map(option => option.name)); property.options = property.options.map((option, at) => ({ ...option, group: groups[guess.options?.[at]?.group] || guess.options?.find(other => other.name === option.name)?.group || 'todo' })); }
      }
      if (type === 'number') { const formats = [...new Set(cells.map(cell => cell?.format).filter(Boolean))].filter(format => format !== 'number'); property.numberFormat = formats.length === 1 ? formats[0] : 'number'; }
      if (type === 'unique_id') {
        const parts = values.map(row => String(row[id] ?? '').match(/^(?:(.+)-)?(\d+)$/)); property.prefix = parts.find(Boolean)?.[1];
        values.forEach((row, at) => { row[id] = parts[at] ? Number(parts[at][2]) : null; }); nextUniqueId = Math.max(0, ...values.map(row => row[id] || 0)) + 1;
      }
      if (type === 'relation') { const outside = cells.flatMap(cell => cell?.links || []).filter(item => !item.url.startsWith('localflow-note://')); if (outside.length) { spill(`${label} (not in export)`, cells.map(cell => (cell?.links || []).filter(item => !item.url.startsWith('localflow-note://')).map(item => item.title).join(', ') || null)); values.forEach(row => { row[id] = (row[id] || []).filter(value => !/^https?:/.test(value) && value); }); warn(`“${name}”: ${outside.length} linked ${outside.length === 1 ? 'page is' : 'pages are'} not in this export: ${[...new Set(outside.map(item => item.title))].slice(0, 5).join(', ')}`, true); } }
    }
    properties.push(property, ...spilled.splice(0));
  });
  const stamp = (at, type) => { const property = properties.find(property => property.type === type), value = property && values[at][property.id]; return value?.start ? new Date(value.start).toISOString() : undefined; };
  const person = (at, type) => { const property = properties.find(property => property.type === type); return property && values[at][property.id]?.[0]?.name; };
  const database = {
    id: item.id, properties, views: [{ id: 'all', name: 'All', type: 'table', sorts: [], colors: [] }], source: { format: 'notion-export' }, ...(item.description ? { description: item.description } : {}), ...(nextUniqueId ? { nextUniqueId } : {}),
    rows: rows.map((row, at) => ({ id: row.child.id, pageId: row.child.id, values: values[at], ...Object.fromEntries([['createdAt', stamp(at, 'created_time')], ['editedAt', stamp(at, 'last_edited_time')], ['createdBy', person(at, 'created_by')], ['editedBy', person(at, 'last_edited_by')]].filter(entry => entry[1])) })),
  };
  return { database, pages, retitled };
}

/** Targets, mirrored relations, sub-items and dependencies, once every database is known. `parentOf(rowId)` is its database. */
export function connectRelations(databases, parentOf) {
  const byId = new Map(databases.map(database => [database.id, database]));
  const pairs = (database, property) => new Set(database.rows.flatMap(row => (row.values[property.id] || []).map(target => `${row.id}\0${target}`)));
  for (const database of databases) for (const property of database.properties) if (property.type === 'relation') {
    const count = new Map(); for (const row of database.rows) for (const id of row.values[property.id] || []) { const target = parentOf(id); if (target && byId.has(target)) count.set(target, (count.get(target) || 0) + 1); }
    const [target] = [...count].sort((a, b) => b[1] - a[1])[0] || []; if (target) property.target = target;
  }
  for (const database of databases) for (const property of database.properties) if (property.type === 'relation' && property.target && !property.inverse) {
    const own = pairs(database, property), target = byId.get(property.target);
    const mirror = target.properties.find(other => other !== property && other.type === 'relation' && other.target === database.id && !other.inverse && (() => { const back = pairs(target, other); return back.size === own.size && own.size > 0 && [...own].every(pair => back.has(pair.split('\0').reverse().join('\0'))); })());
    if (mirror) { property.inverse = mirror.id; mirror.inverse = property.id; }
  }
  for (const database of databases) {
    const pair = (first, second) => { const a = database.properties.find(property => property.type === 'relation' && property.target === database.id && first.test(property.name)); const b = a?.inverse && database.properties.find(property => property.id === a.inverse && second.test(property.name)); return b ? [a.id, b.id] : null; };
    const tree = pair(/^parent[ -](item|task)/i, /^sub-?[ -]?(items?|tasks?)/i), blocks = pair(/^blocked by/i, /^blocking/i);
    if (tree) database.subitems = { parent: tree[0], children: tree[1] }; if (blocks) database.dependencies = { blockedBy: blocks[0], blocking: blocks[1] };
  }
}
