// A Notion export (HTML, or Markdown & CSV) to pages, databases and files. Runs in the import worker.
import { createHash } from 'node:crypto';
import { databaseFromExport, connectRelations, readRowProperties, parseCsv } from './notion-database.mjs';
import { decodeURIComponentSafe, documentOf, escapeHtml, markdownOf, markdownToHtml, normalizeHtml } from './import/html.mjs';
import { directoryFiles } from './import/files.mjs';
import { notionIcon } from './import/notion-icons.mjs';
export { resolveAsset } from './asset-path.cjs';
export { htmlToMarkdown } from './import/html.mjs';

const basename = name => name.slice(name.lastIndexOf('/') + 1), dirname = name => name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '', stem = name => basename(name).replace(/\.[^.]*$/, '').replace(/_all$/, '');
// Two flaws of Notion's HTML: a text block with indented blocks below it is a <p> around a <div>, so a parser closes it
// early and makes an empty paragraph of its end; a link to a block keeps the block only in its text, not in its address.
const repair = (name, source) => !/\.html?$/i.test(name) ? source : source.replace(/<\/div>(\s*)<\/p>/g, '</div>$1')
  .replace(/<a\b([^>]*?)\bhref="([^"#]+\.html)"([^>]*)>(https:\/\/(?:www\.)?notion\.so\/[^<#]*#([a-f0-9]{32}))<\/a>/gi, '<a$1href="$2#$5"$3>$4</a>');
const pageId = name => name.match(/(?:^|[ /_-])([a-f0-9]{32})(?=\.|$|\/|_all\b)/i)?.[1]?.toLowerCase();
const shortened = /\s([a-f0-9]{4,})-([a-f0-9]{4,})(?:_all)?\.csv$/i;
export function exportedPage(byId, filename) {
  const full = pageId(basename(filename));
  if (full) return byId.get(full);
  const short = basename(filename).match(shortened); if (!short) return undefined;
  const matches = [...byId].filter(([id]) => id.startsWith(short[1].toLowerCase()) && id.endsWith(short[2].toLowerCase()));
  return matches.length === 1 ? matches[0][1] : undefined;
}
export const isNotionExport = names => names.some(name => /\.(html|md|csv)$/i.test(name) && (pageId(basename(name)) || shortened.test(basename(name))));
export const notionLimits = 'A Notion export never contains the views of a database (only one table of all rows is made, without its filters, sorting and grouping), formulas and rollup settings, automations, page history, sharing and, unless “Include comments” was chosen, comments.';
const key = value => createHash('sha256').update(value).digest('hex').slice(0, 32);
const localId = id => `notion-${id}`;
const notionHost = /(^|\.)(notion\.(so|com|site)|notion\.new)$/i;
const titleOf = name => stem(name).replace(/\s*[a-f0-9]{32}$/i, '').replace(/\s[a-f0-9]{4,}-[a-f0-9]{4,}$/i, '').trim();
const resolvePath = (folder, value) => { const parts = folder ? folder.split('/') : []; for (const part of value.split('/')) { if (part === '..') { if (!parts.length) return null; parts.pop(); } else if (part && part !== '.') parts.push(part); } return parts.join('/'); };
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** files: see import/files.mjs. assetPath(name) is the stored name of an attachment. */
export function readNotionExport(files, sourceId, { assetPath = name => name, progress = () => {}, label = 'Notion import' } = {}) {
  const names = new Set(files.names), lower = new Map(files.names.map(name => [name.toLowerCase(), name]));
  const pageFiles = files.names.filter(name => /\.(html|md|csv)$/i.test(name) && (pageId(basename(name)) || shortened.test(basename(name)))).sort((a, b) => Number(!pageId(basename(a))) - Number(!pageId(basename(b))));
  if (!pageFiles.length) throw new Error('No Notion pages found. Export HTML or Markdown with subpages enabled.');
  const byPath = new Map(), byId = new Map(), folders = new Map(), parents = new Map(), texts = new Map(), usedAssets = new Set();
  const report = { pages: 0, databases: 0, rows: 0, assets: 0, links: 0, mediaLinks: 0, comments: 0, warnings: [], lost: [], missingLinks: [], sourceId };
  const warn = (item, message, lost = false) => { const line = `${item.label}: ${message}`, list = lost ? report.lost : report.warnings; if (list.length < 2000 && !list.includes(line)) list.push(line); };
  const text = name => { if (!texts.has(name)) { if (files.size(name) > 60_000_000) throw new Error(`Page exceeds 60 MB: ${basename(name)}`); texts.set(name, repair(name, files.read(name).toString('utf8').replace(/^\ufeff/, ''))); } return texts.get(name); };
  for (const file of pageFiles) {
    const extension = file.slice(file.lastIndexOf('.') + 1).toLowerCase(); let source = pageId(basename(file)), item = source ? byId.get(source) : exportedPage(byId, file);
    // Two CSV files of one database share the shortened ID; it is not a full one, so the name is the identity.
    if (!source && !item) { source = key(file.replace(/_all\.csv$/i, '.csv')); item = byId.get(source); }
    if (!item) {
      item = { id: localId(source), kind: 'note', label: titleOf(file).slice(0, 300) || 'Untitled', ...(pageId(basename(file)) ? { sourceUrl: `https://www.notion.so/${source}` } : {}), children: [], content: '', file };
      byId.set(source, item);
      for (const folder of new Set([`${dirname(file)}/${stem(file)}`, `${dirname(file)}/${titleOf(file)}`])) { const path = folder.replace(/^\//, '').toLowerCase(); folders.set(path, [...(folders.get(path) || []), item]); }
    }
    byPath.set(file, item);
    if (extension === 'csv') { if (/_all\.csv$/i.test(file)) item.csvFile = file; else item.csvFile ||= file; } else { item.importFile = file; item.file = file; }
  }
  const items = [...byId.values()], local = new Map(items.map(item => [item.id, item]));
  for (const item of items) if (item.csvFile) item.kind = 'database';
  for (const name of files.names) if (!byPath.has(name) && !/^(index|sitemap)\.html$/i.test(basename(name))) report.assets++;

  /** The exported page or file behind an address, seen from `file`. */
  const locate = (value, file) => {
    if (!value) return {};
    if (/^(https?:|\/\/)/i.test(value)) {
      try {
        const url = new URL(value, 'https://www.notion.so'); if (!notionHost.test(url.hostname)) return {};
        const id = (url.searchParams.get('p') || url.pathname).replace(/-/g, '').match(/([a-f0-9]{32})\/?$/i)?.[1]?.toLowerCase();
        return { item: byId.get(id), anchor: url.hash.slice(1).replace(/-/g, ''), notion: Boolean(id) };
      } catch { return {}; }
    }
    if (/^[a-z][a-z\d+.-]*:/i.test(value)) return {};
    if (value.startsWith('/') && pageId(value.split(/[?#]/)[0])) return { item: byId.get(pageId(value.split(/[?#]/)[0])) };
    const [path, anchor = ''] = value.split('#'), folder = dirname(file); if (!path) return { item: byPath.get(file), anchor: anchor.replace(/-/g, '') };
    for (const candidate of [decodeURIComponentSafe(value), decodeURIComponentSafe(path), decodeURIComponentSafe(path.split('?')[0]), path]) {
      const target = resolvePath(folder, candidate.normalize('NFC')); if (!target) continue;
      const name = names.has(target) ? target : lower.get(target.toLowerCase()); if (name) return byPath.has(name) ? { item: byPath.get(name), anchor: anchor.replace(/-/g, '') } : { asset: name };
    }
    const item = exportedPage(byId, decodeURIComponentSafe(path)); return item ? { item, anchor: anchor.replace(/-/g, '') } : { missing: true, id: pageId(decodeURIComponentSafe(path)) };
  };
  const link = (value, file) => {
    if (!value) return ''; const found = locate(value, file);
    if (found.item) { report.links++; return `localflow-note://${found.item.id}${found.anchor && anchors.has(`${found.item.id}#${found.anchor}`) ? `#block-${found.anchor}` : ''}`; }
    if (found.asset) { usedAssets.add(found.asset); return `localflow-asset://${sourceId}/${assetPath(found.asset).split('/').map(encodeURIComponent).join('/')}`; }
    if (/^(https?:|mailto:|tel:)/i.test(value)) return value;
    if (/^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith('#')) return '';
    if (report.missingLinks.length < 2000) report.missingLinks.push({ page: file, target: value }); return found.id ? `https://www.notion.so/${found.id}` : '';
  };

  // First pass: which page names which. It decides between equal folder names, and it is the only hierarchy of flat exports.
  const structure = new Map(), anchors = new Set(), rowLinks = new Map(), shownOn = new Map();
  items.forEach((item, index) => {
    if (!item.importFile) return; if (index % 50 === 0) progress({ phase: 'Reading pages', done: index, total: items.length * 2 });
    const source = text(item.importFile), html = /\.html$/i.test(item.importFile), linked = [];
    const push = (href, strong) => { const { item: target, anchor } = locate(href.replace(/&amp;/g, '&'), item.importFile); if (!target) return; if (anchor && target) anchors.add(`${target.id}#${anchor}`); if (target !== item) linked.push({ id: target.id, strong: strong && !anchor }); };
    if (html) {
      const body = source.indexOf('page-body'), content = body < 0 ? source : source.slice(body);
      for (const match of content.matchAll(/(<figure[^>]*class="[^"]*link[_-]to[_-]page[^"]*"[^>]*>\s*)?<a\b[^>]*\bhref="([^"]+)"/g)) push(match[2], Boolean(match[1]) || /\.csv$/i.test(match[2]));
      for (const match of content.matchAll(/<td class="cell-title"[^>]*>\s*<a\b[^>]*\bhref="([^"]+)"/g)) { const { item: target } = locate(match[1].replace(/&amp;/g, '&'), item.importFile); if (target) { (item.kind === 'database' ? rowLinks : shownOn).set(target.id, item.id); linked.push({ id: target.id, strong: true }); } }
    } else for (const match of source.matchAll(/^(\s*(?:[-*]\s+)?)?(!?)\[((?:[^\]\\]|\\.)*)\]\(((?:[^()\n]|\([^()\n]*\))+)\)([^\n]*)/gm)) if (!match[2]) push(match[4], match[1] !== undefined && !match[5].trim());
    structure.set(item.id, linked);
  });
  const above = (id, target) => { for (let at = id, depth = 0; at && depth < 200; at = parents.get(at)?.id, depth++) if (at === target) return true; return false; };
  const wrapper = (() => { const first = new Set(files.names.map(name => name.split('/')[0])); return first.size === 1 && files.names.every(name => name.includes('/')) && /^export/i.test([...first][0]) ? [...first][0].length + 1 : 0; })();
  for (const item of items) for (let folder = dirname(item.file); folder && !parents.has(item.id); folder = dirname(folder)) {
    let candidates = (folders.get(folder.toLowerCase()) || []).filter(other => other !== item); const id = pageId(basename(folder)); if (!candidates.length && id && byId.has(id) && byId.get(id) !== item) candidates = [byId.get(id)];
    if (candidates.length > 1) { const named = candidates.filter(other => structure.get(other.id)?.some(entry => entry.id === item.id)); if (named.length) candidates = named; else { const databases = candidates.filter(other => other.kind === 'database'); if (databases.length) candidates = databases; } }
    if (candidates.length && !above(candidates[0].id, item.id)) parents.set(item.id, candidates[0]);
  }
  // Flat exports: a page belongs to the first page that lists it, counted from the pages nobody lists.
  const listed = new Set([...structure].flatMap(([from, list]) => list.filter(entry => entry.strong && entry.id !== from).map(entry => entry.id)));
  const queue = items.filter(item => parents.has(item.id) || !listed.has(item.id)), reached = new Set(queue);
  for (let at = 0; ; at++) {
    if (at === queue.length) { const next = items.filter(item => !reached.has(item)).sort((a, b) => (structure.get(b.id)?.filter(entry => entry.strong).length || 0) - (structure.get(a.id)?.filter(entry => entry.strong).length || 0))[0]; if (!next) break; queue.push(next); reached.add(next); }
    const from = queue[at]; for (const { id, strong } of structure.get(from.id) || []) { const child = local.get(id); if (!strong || reached.has(child)) continue; reached.add(child); queue.push(child); if (dirname(child.file) === dirname(from.file) && !above(from.id, id)) parents.set(id, from); }
  }
  // A flat export shows the rows of a database only through the table on its page or through the CSV titles.
  const unowned = items.filter(item => item.kind === 'note' && parents.get(item.id)?.kind !== 'database');
  for (const database of items.filter(item => item.kind === 'database')) {
    if (items.some(item => parents.get(item.id) === database)) continue;
    const [header = [], ...entries] = parseCsv(text(database.csvFile)); if (!entries.length) continue;
    const wanted = new Map(); for (const entry of entries) { const name = entry[0].trim() || 'Untitled'; wanted.set(name, (wanted.get(name) || 0) + 1); }
    for (const item of unowned) {
      if (dirname(item.file) !== dirname(database.csvFile) || above(database.id, item.id)) continue;
      const source = item.importFile && text(item.importFile), name = (/\.md$/i.test(item.importFile || '') ? source.match(/^#[ \t]+([^\n]*)/)?.[1]?.trim() : source && documentOf(source.slice(0, 200_000)).querySelector('.page-title')?.textContent.trim()) || 'Untitled';
      if (!wanted.get(name)) continue; const own = /\.md$/i.test(item.importFile) ? header.slice(1).some(column => source.includes(`\n${column}: `)) : source.includes('class="properties"') && header.slice(1).some(column => source.includes(escapeHtml(column)));
      if (own || rowLinks.get(item.id) === database.id) { wanted.set(name, wanted.get(name) - 1); parents.set(item.id, database); }
    }
  }
  // An inline table names its rows; their database belongs to that page.
  for (const [row, page] of shownOn) { const database = parents.get(row); if (database?.kind === 'database' && !parents.has(database.id) && database.id !== page && !above(page, database.id)) parents.set(database.id, local.get(page)); }

  // Second pass: titles, icons, covers, properties and bodies.
  items.forEach((item, index) => {
    if (index % 25 === 0) progress({ phase: 'Converting pages', done: items.length + index, total: items.length * 2 });
    const file = item.importFile; if (!file) return; const source = text(file), parent = parents.get(item.id);
    let document, body;
    if (/\.md$/i.test(file)) {
      let rest = source.replace(/\r\n?/g, '\n'); const heading = rest.match(/^#[ \t]+([^\n]*)\n*/); if (heading) { item.rowTitle = heading[1].trim(); item.label = item.rowTitle.slice(0, 300) || 'Untitled'; rest = rest.slice(heading[0].length); }
      if (parent?.kind === 'database') {
        const headers = new Set((parent.csvFile ? parseCsv(text(parent.csvFile))[0] : []).map(name => name.trim())); parent.csvHeaders = headers; const list = [], lines = rest.split('\n'); let at = 0;
        for (; at < lines.length && lines[at].trim(); at++) { const split = lines[at].indexOf(': '), name = split > 0 ? lines[at].slice(0, split) : lines[at].replace(/:$/, ''); if (headers.has(name)) list.push({ name, text: split > 0 ? lines[at].slice(split + 2).trim() : '' }); else if (list.length) list.at(-1).text += `\n${lines[at]}`; else break; }
        if (list.length) { item.rowLines = list; rest = lines.slice(at).join('\n').replace(/^\n+/, ''); }
      }
      document = documentOf(markdownToHtml(rest)); body = document.body;
      for (const anchor of [...body.querySelectorAll('a[href]')]) if (/\.csv$/i.test(anchor.getAttribute('href')) && anchor.parentElement.localName === 'p' && anchor.parentElement.childNodes.length === 1) { const { item: target } = locate(anchor.getAttribute('href'), file); if (target?.kind === 'database') { const node = document.createElement('div'); node.setAttribute('data-type', 'database-embed'); node.setAttribute('data-id', target.id); node.setAttribute('data-label', target.label); anchor.parentElement.replaceWith(node); } }
    } else {
      document = documentOf(source); body = document.querySelector('.page-body') || document.querySelector('article') || document.body;
      const title = document.querySelector('.page-title'), cover = document.querySelector('.page-cover-image'), icon = document.querySelector('.page-header-icon img');
      if (title) { item.rowTitle = title.textContent; if (title.textContent.trim()) item.label = title.textContent.trim().slice(0, 300); }
      const own = notionIcon(icon?.getAttribute('src'));
      item.presentation = { wide: Boolean(body.querySelector('.column-list')), cover: link(cover?.getAttribute('src') || '', file), icon: own ? '' : link(icon?.getAttribute('src') || '', file), ...(own ? { iconText: own } : {}), coverPosition: Math.max(0, Math.min(100, parseFloat(cover?.getAttribute('style')?.match(/object-position:\s*\S+\s+([\d.]+)%/)?.[1]) || 50)) };
      if (!icon && !own) item.presentation.iconText = document.querySelector('.page-header-icon')?.textContent.trim().slice(0, 32) || '';
      const article = document.querySelector('article'), font = article && ['serif', 'mono'].find(name => article.classList.contains(name)); if (font) item.presentation.font = font;
      const description = document.querySelector('.page-description')?.textContent.trim(); if (description) item.description = description;
      if (item.kind === 'note') item.rowProperties = readRowProperties(document, value => link(value, file)); if (item.kind === 'note' && parent?.kind !== 'database') {
        // Properties of a page whose database is not in the export stay readable as a table at the top of the page.
        const table = document.querySelector('table.properties');
        if (item.rowProperties.length && table) { const copy = document.createElement('table'), rows = document.createElement('tbody'); copy.append(rows); for (const row of table.querySelectorAll('tr')) { const name = row.querySelector('th'), value = row.querySelector('td'); if (!name || !value) continue; name.querySelector('.property-icon')?.remove(); const line = document.createElement('tr'), head = document.createElement('th'), cell = document.createElement('td'); head.textContent = name.textContent.trim(); cell.append(...value.childNodes); line.append(head, cell); rows.append(line); } body.prepend(copy); report.loosePropertyPages = (report.loosePropertyPages || 0) + 1; }
        delete item.rowProperties;
      }
      for (const table of [...body.querySelectorAll('div.collection-content')]) {
        if (table.querySelector('a[href$=".csv"]')) continue; const title = table.querySelector('.collection-title')?.textContent.trim();
        const row = [...table.querySelectorAll('td.cell-title a, a')].map(anchor => locate(anchor.getAttribute('href') || '', file).item).find(target => parents.get(target?.id)?.kind === 'database');
        const target = row ? parents.get(row.id) : items.find(other => other.kind === 'database' && parents.get(other.id) === item && other.label === title); if (target) table.setAttribute('data-local-database', `localflow-note://${target.id}`);
      }
      const threads = [...document.querySelectorAll('[class*="comment"]')].filter(element => /(^|[\s_-])comments?($|[\s_-])/.test(element.getAttribute('class')) && !element.parentElement?.closest('[class*="comment"]'));
      for (const thread of threads) {
        const leaves = [...thread.querySelectorAll('[class*="comment"]')].filter(element => !element.querySelector('[class*="comment"]') && /(^|[\s_-])comment($|[\s_-])/.test(element.getAttribute('class')));
        for (const entry of leaves.length ? leaves : [thread]) { const author = entry.querySelector('.user')?.textContent.trim(), time = entry.querySelector('time')?.textContent.trim(); entry.querySelector('.user')?.remove(); entry.querySelector('time')?.remove(); const value = entry.textContent.trim().replace(/\s+/g, ' '); if (value) { (item.comments ||= []).push({ text: value, ...(author ? { author } : {}), ...(time ? { time: time.replace(/^@/, '') } : {}) }); report.comments++; } } thread.remove();
      }
    }
    if (item.kind === 'database') { item.description ||= undefined; }
    for (const element of body.querySelectorAll('[id]')) { const id = element.getAttribute('id').replace(/-/g, ''); if (anchors.has(`${item.id}#${id}`)) element.setAttribute('data-block-id', id); }
    if (item.kind === 'note') { normalizeHtml(body, value => link(value, file), report); item.html = body.innerHTML.trim(); item.content = markdownOf(body); }
    if (item.presentation) for (const [name, value] of Object.entries(item.presentation)) if (value === '' || value === false) delete item.presentation[name];
    texts.delete(file);
  });

  // Rows without a page file become pages as well, so that every record can be opened.
  for (const item of items) { const parent = parents.get(item.id); if (parent) parent.children.push(item); }
  const databases = [], extra = new Map();
  for (const item of items) if (item.csvFile) {
    const children = item.children.filter(child => child.kind === 'note');
    for (const child of children) if (child.rowLines) child.rowProperties = undefined;
    const lined = children.map(child => child.rowLines ? { ...child, rowProperties: child.rowLines.map(line => ({ ...line, type: undefined })), source: child } : child);
    // Lines of a Markdown page only tell equal titles apart; the CSV is the record.
    const { database, pages, retitled } = databaseFromExport(item, text(item.csvFile), lined.map(child => child.source ? { id: child.id, label: child.label, rowTitle: child.rowTitle, rowProperties: child.rowLines.map(line => ({ name: line.name, text: line.text })) } : child), { link: value => link(value, item.csvFile), isFile: value => Boolean(locate(value, item.csvFile).asset), warn: (message, lost) => warn(item, message, lost) });
    item.database = database; for (const [id, title] of retitled || []) if (local.get(id)) local.get(id).label = title.slice(0, 300) || 'Untitled'; item.children.push(...pages); for (const page of pages) { parents.set(page.id, item); local.set(page.id, page); extra.set(page.id, page); }
    databases.push(database); report.databases++; report.rows += database.rows.length; texts.delete(item.csvFile);
    if (pages.length && children.length) warn(item, `${pages.length} rows have no page in the export; they were added as empty pages.`);
  }
  connectRelations(databases, id => parents.get(id)?.id);
  report.pages = items.filter(item => item.kind === 'note').length + extra.size;

  // The order of links on the parent page is the order in Notion's sidebar as far as an export shows it.
  const rank = new Map(); for (const list of structure.values()) list.forEach(({ id }, index) => { if (!rank.has(id)) rank.set(id, index); });
  const index = files.names.find(name => /^(index|sitemap)\.html$/i.test(basename(name)) && !byPath.has(name)), order = new Map();
  if (index) [...text(index).matchAll(/href="([^"]+)"/g)].forEach((match, at) => { const { item } = locate(match[1].replace(/&amp;/g, '&'), index); if (item && !order.has(item.id)) order.set(item.id, at); });
  const sort = list => list.sort((a, b) => (order.get(a.id) ?? rank.get(a.id) ?? 1e9) - (order.get(b.id) ?? rank.get(b.id) ?? 1e9) || natural.compare(a.label, b.label));
  const root = { id: `notion-import-${sourceId}`, kind: 'folder', label, children: [] }, groups = new Map([['', root]]);
  const groupOf = folder => { if (groups.has(folder)) return groups.get(folder); const parent = groupOf(dirname(folder)), group = { id: `notion-group-${key(`${sourceId}${folder}`)}`, kind: 'folder', label: basename(folder).slice(0, 300), children: [] }; groups.set(folder, group); parent.children.push(group); return group; };
  for (const item of items) { if (item.kind === 'database') { const position = new Map(item.database.rows.map((row, at) => [row.id, at])); item.children.sort((a, b) => (position.get(a.id) ?? 1e9) - (position.get(b.id) ?? 1e9)); } else sort(item.children); }
  for (const item of items) if (!parents.has(item.id)) groupOf(dirname(item.file).slice(wrapper ? Math.min(wrapper, dirname(item.file).length + 1) : 0)).children.push(item);
  for (const group of groups.values()) sort(group.children);
  const unlinked = files.names.filter(name => !byPath.has(name) && !usedAssets.has(name) && name !== index && !/^(index|sitemap)\.html$/i.test(basename(name)));
  // A file that no page shows is added at the end of the page whose folder holds it, or to a page of its own, so that
  // every file of the export can be found and opened.
  let spare = null;
  for (const name of unlinked) {
    let owner = null; for (let folder = dirname(name); folder && !owner; folder = dirname(folder)) owner = (folders.get(folder.toLowerCase()) || []).find(item => item.kind === 'note' && item.html !== undefined);
    if (!owner) { const beside = items.filter(item => item.kind === 'note' && item.html !== undefined && item.file && dirname(item.file) === dirname(name)); if (beside.length === 1) owner = beside[0]; }
    if (!owner) { if (!spare) { spare = { id: `notion-files-${sourceId}`, kind: 'note', label: 'Files without a page', children: [], html: '<p>These files were in the export but no page showed them.</p>', content: 'These files were in the export but no page showed them.' }; root.children.push(spare); report.pages++; } owner = spare; }
    const href = `localflow-asset://${sourceId}/${assetPath(name).split('/').map(encodeURIComponent).join('/')}`, label = escapeHtml(basename(name)), kind = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(name) ? 'image' : /\.(mp4|mov|webm|m4v)$/i.test(name) ? 'video' : /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(name) ? 'audio' : /\.pdf$/i.test(name) ? 'pdf' : 'file';
    owner.html += kind === 'image' ? `<img src="${href}" alt="${label}">` : `<a data-type="attachment" data-kind="${kind}" href="${href}">${label}</a>`; owner.content += `\n\n${kind === 'image' ? '!' : ''}[${basename(name).replace(/([\\[\]])/g, '\\$1')}](${href})`; usedAssets.add(name);
  }
  if (unlinked.length) report.warnings.push(`${unlinked.length} ${unlinked.length === 1 ? 'file was' : 'files were'} in the export without being shown on any page; ${unlinked.length === 1 ? 'it was' : 'they were'} added at the end of the page of ${unlinked.length === 1 ? 'its' : 'their'} folder${spare ? ' or to “Files without a page”' : ''}: ${unlinked.slice(0, 5).map(basename).join(', ')}`);
  if (report.loosePropertyPages) report.warnings.push(`${report.loosePropertyPages} ${report.loosePropertyPages === 1 ? 'page has' : 'pages have'} properties of a database that is not in this export; they were kept as a table at the top of the page.`);
  if (report.missingLinks.length) report.lost.push(`${report.missingLinks.length} ${report.missingLinks.length === 1 ? 'link points' : 'links point'} to pages or files that are not in this export; ${report.missingLinks.length === 1 ? 'its' : 'their'} text was kept without the link.`);
  report.lost.push(notionLimits);
  for (const item of items) for (const name of ['file', 'importFile', 'csvFile', 'csvHeaders', 'rowProperties', 'rowLines', 'rowTitle', 'description', 'source']) delete item[name];
  return { sourceId, items: [root], report, assets: files.names.filter(name => !byPath.has(name) && name !== index && !/^(index|sitemap)\.html$/i.test(basename(name))) };
}
export function readNotionDirectory(root, sourceId) { return readNotionExport(directoryFiles(root), sourceId); }
