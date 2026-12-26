// Everything that is not a Notion export: Markdown (also Obsidian and other apps), text, HTML (also Confluence), Word,
// tables, EPUB, OPML, Evernote .enex, Trello and Google Keep JSON. Folders stay folders.
import { createHash } from 'node:crypto';
import { csvDelimiter, guessTable, optionsOf, parseCsv } from './guess.mjs';
import { decodeURIComponentSafe, documentOf, escapeHtml, markdownOf, markdownToHtml, normalizeHtml, picture } from './html.mjs';
import { readBook, readExcel, readOpenSheet, readWord } from './office.mjs';
import { safePath, storedPath } from './files.mjs';
import { child, children, find, findAll, parseXml, textOf } from './xml.mjs';
import { evernoteNote, titleKey } from './evernote.mjs';
import { isKeepNote, keepNote } from './keep.mjs';
import { isGoogleDocs, prepareGoogleDocs } from './google-docs.mjs';
import { isConfluence, prepareChecklists, prepareConfluence } from './confluence.mjs';

const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 32), extensionOf = name => name.match(/\.([^./]+)$/)?.[1].toLowerCase() || '', basename = name => name.slice(name.lastIndexOf('/') + 1), dirname = name => name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '', stem = name => basename(name).replace(/\.[^.]*$/, '');
const markdown = new Set(['md', 'markdown', 'mdown', 'mkdn', 'mkd', 'rmd', 'mdx']), tables = new Set(['csv', 'tsv', 'dsv', 'xlsx', 'xlsm', 'ods']);
export const importExtensions = ['zip', ...markdown, 'txt', 'text', 'html', 'htm', 'xhtml', 'docx', ...tables, 'epub', 'opml', 'enex', 'json', 'pdf'];
export const readable = name => importExtensions.includes(extensionOf(name)) && extensionOf(name) !== 'zip';
const decode = bytes => { if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes); if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes); try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); } };
const stamp = value => { const date = value ? new Date(value) : null; return date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined; };
const mimeExtension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/mp4': 'm4a', 'video/mp4': 'mp4', 'text/plain': 'txt' };

/** files: see files.mjs; readPdf(bytes) -> pages of text. Returns the same bundle as a Notion import. */
export async function readDocuments(files, sourceId, { label = 'Import', assetPath = name => name, progress = () => {}, readPdf, single = false, attachPdf = false } = {}) {
  const report = { pages: 0, databases: 0, rows: 0, assets: 0, links: 0, mediaLinks: 0, comments: 0, warnings: [], lost: [], missingLinks: [], sourceId }, extra = new Map(), usedAssets = new Set(), noteTitles = new Map();
  const lose = message => { if (report.lost.length < 2000 && !report.lost.includes(message)) report.lost.push(message); };
  const names = new Set(files.names), pages = (list => {
    // Files a Confluence page lists (attachments/<page id>/<file id>) belong to that page, also PDFs and Word files.
    if (list.some(name => /(^|\/)index\.html$/i.test(name))) list = list.filter(name => !/(^|\/)attachments\/\d+\/[^/]+$/.test(name)); const others = attachPdf ? list.filter(name => extensionOf(name) !== 'pdf') : list; return others.length ? others : list; })(files.names.filter(readable)), converted = new Set(pages), byName = new Map(), byTitle = new Map(), items = new Map(), wait = [];
  const warn = (name, message) => { if (report.warnings.length < 2000) report.warnings.push(`${basename(name)}: ${message}`); };
  const id = value => `import-${hash(`${sourceId}\0${value}`)}`;
  const store = (raw, data) => { const name = storedPath(String(raw).replace(/[/\\]/g, '_'), 120); let path = `_embedded/${name}`; for (let count = 2; extra.has(path) && !extra.get(path).equals(data); count++) path = `_embedded/${count}-${name}`; extra.set(path, data); return `localflow-asset://${sourceId}/${path.split('/').map(encodeURIComponent).join('/')}`; };
  const address = name => { usedAssets.add(name); return `localflow-asset://${sourceId}/${assetPath(name).split('/').map(encodeURIComponent).join('/')}`; };
  // Google Takeout writes every Keep note twice, as .json and as .html; the JSON one is complete.
  for (const name of [...pages]) if (/\.html?$/i.test(name)) { const twin = name.replace(/\.html?$/i, '.json'); if (names.has(twin)) { try { if (isKeepNote(JSON.parse(decode(files.read(twin))))) { pages.splice(pages.indexOf(name), 1); } } catch {} } }
  const crumbs = new Map();
  // Dropbox Paper keeps documents as .paper files that only Dropbox can open.
  const paper = files.names.filter(name => extensionOf(name) === 'paper'); if (paper.length) lose(`${paper.length} Dropbox Paper ${paper.length === 1 ? 'file (.paper) is' : 'files (.paper) are'} not readable outside Dropbox: open ${paper.length === 1 ? 'it' : 'each'} in Dropbox and choose Export → Markdown or Word, then import that file.`);
  const byId = new Map(); const make = (name, title, kind = 'note') => { const item = { id: id(name), kind, label: String(title || '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'Untitled', children: [], ...(kind === 'note' ? { content: '', html: '' } : {}) }; byId.set(item.id, item); return item; };
  for (const name of pages) { byName.set(name.toLowerCase(), name); const title = stem(name).toLowerCase(); if (!byTitle.has(title)) byTitle.set(title, name); items.set(name, make(name, stem(name), tables.has(extensionOf(name)) ? 'database' : 'note')); }
  const resolve = (from, value) => { const parts = dirname(from).split('/').filter(Boolean); for (const part of value.split('/')) if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part); return parts.join('/').normalize('NFC'); };
  const link = (value, from) => {
    if (!value) return ''; if (/^wiki:/.test(value)) { const target = decodeURIComponentSafe(value.slice(5)), name = byName.get(`${target.toLowerCase()}.md`) || byTitle.get(basename(target).toLowerCase()); if (name) { report.links++; return `localflow-note://${items.get(name).id}`; } const file = files.names.find(entry => basename(entry).toLowerCase() === basename(target).toLowerCase()); if (file) return address(file); report.missingLinks.push({ page: from, target }); return ''; }
    if (/^data:image\/([\w+.-]+);base64,/i.test(value)) { const type = value.slice(5, value.indexOf(';')); return store(`${hash(value).slice(0, 12)}.${mimeExtension[type] || 'png'}`, Buffer.from(value.slice(value.indexOf(',') + 1), 'base64')); }
    if (value.startsWith('//')) return `https:${value}`;
    if (/^(https?:|mailto:|tel:|localflow-asset:|localflow-note:)/i.test(value)) return value; if (/^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith('#')) return '';
    for (const candidate of [decodeURIComponentSafe(value), decodeURIComponentSafe(value.split(/[?#]/)[0]), value]) { const target = resolve(from, candidate), page = byName.get(target.toLowerCase()) || byName.get(`${target.toLowerCase()}.md`); if (page) { report.links++; return `localflow-note://${items.get(page).id}`; } if (names.has(target)) return address(target); const near = files.names.find(name => basename(name) === basename(target)); if (near && !converted.has(near)) return address(near); }
    report.missingLinks.push({ page: from, target: value }); return '';
  };
  const setHtml = (item, html, from, convert = value => link(value, from)) => { const document = documentOf(html); normalizeHtml(document.body, convert, report); for (const anchor of [...document.querySelectorAll('a:not([href])')]) anchor.replaceWith(...anchor.childNodes); item.html = document.body.innerHTML.trim(); item.content = markdownOf(document.body); };
  const table = (item, rows, name) => {
    let filled = rows.filter(row => row.some(value => String(value).trim()));
    // monday.com and similar: a title line, then per group its name, the column names again and its items.
    const width = row => row.filter(value => String(value ?? '').trim()).length, line = row => row.map(value => String(value ?? '').trim()).join('\u0001'), start = filled.findIndex(row => width(row) > 1); let groups = false;
    if (start > 0 || (start >= 0 && filled.some((row, at) => at > start && line(row) === line(filled[start])))) {
      const header = filled[start], list = [header]; let group = start >= 2 && width(filled[start - 1]) === 1 ? String(filled[start - 1].find(value => String(value ?? '').trim())).trim() : '', grouped = Boolean(group);
      for (let at = start + 1; at < filled.length; at++) { const row = filled[at]; if (line(row) === line(header)) continue; if (width(row) === 1 && line(filled[at + 1] || []) === line(header)) { group = String(row.find(value => String(value ?? '').trim())).trim(); grouped = true; continue; } list.push([...row, ...Array(Math.max(0, header.length - row.length)).fill(''), group]); }
      groups = grouped; filled = grouped ? [[...header, 'Group'], ...list.slice(1)] : [header, ...list.slice(1).map(row => row.slice(0, -1))];
    }
    const [headers = ['Name'], ...entries] = filled; if (entries.length > 50_000) throw new Error('A table may have at most 50,000 rows.');
    const { properties, rows: list, unclear } = guessTable(headers, entries);
    if (groups) { const property = properties.at(-1), values = list.map(row => row.values[property.id]); Object.assign(property, { type: 'select', options: optionsOf(values.filter(Boolean)) }); delete property.numberFormat; list.forEach((row, at) => { row.values[property.id] = values[at] ? String(values[at]) : null; }); } if (unclear.length) warn(name, `day and month in ${unclear.map(value => `“${value}”`).join(', ')} cannot be told apart; month first was assumed.`);
    item.kind = 'database'; delete item.content; delete item.html; item.children = list.map((row, at) => make(`${name}\0row${at}`, row.values.p0));
    item.database = { id: item.id, properties, views: [{ id: 'all', name: 'All', type: 'table', sorts: [], colors: [] }], rows: list.map((row, at) => ({ id: item.children[at].id, pageId: item.children[at].id, values: { ...row.values, p0: String(row.values.p0 || '').trim() || 'Untitled' } })), source: { format: 'table' } };
    return item;
  };
  const sheets = (item, list, name) => { const filled = list.filter(sheet => sheet.rows.some(row => row.some(Boolean))); if (filled.length < 2) return table(item, filled[0]?.rows || [], name); item.kind = 'folder'; delete item.content; delete item.html; item.children = filled.map(sheet => table(make(`${name}\0${sheet.name}`, sheet.name, 'database'), sheet.rows, `${name}\0${sheet.name}`)); return item; };

  const read = {
    markdown(item, name) {
      let text = decode(files.read(name)).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), before = ''; const matter = text.match(/^---\n([\s\S]*?)\n(?:---|\.\.\.)\n?/);
      if (matter) {
        const fields = []; for (const line of matter[1].split('\n')) { const pair = line.match(/^([\w -]+):\s*(.*)$/), entry = line.match(/^\s*-\s+(.*)$/); if (pair) fields.push([pair[1].trim(), pair[2].replace(/^\[(.*)\]$/, '$1').replace(/^(["'])(.*)\1$/, '$2')]); else if (entry && fields.length) fields.at(-1)[1] = [fields.at(-1)[1], entry[1].replace(/^(["'])(.*)\1$/, '$2')].filter(Boolean).join(', '); }
        text = text.slice(matter[0].length); const at = fields.findIndex(([key]) => key.toLowerCase() === 'title'); if (at >= 0) { item.label = fields[at][1].slice(0, 300) || item.label; fields.splice(at, 1); }
        const created = fields.find(([key]) => /^(created|date|created_at|creation date)$/i.test(key)); item.createdAt = stamp(created?.[1]); if (fields.length) before = `<table><tbody>${fields.map(([key, value]) => `<tr><td>${escapeHtml(key)}</td><td>${escapeHtml(value)}</td></tr>`).join('')}</tbody></table>`;
      }
      // The first heading is the title when the file name is that title, also shortened or numbered by an export.
      const heading = text.match(/^\s*#[ \t]+(?:(\p{Extended_Pictographic}[\p{Emoji_Modifier}\ufe0f\u200d\p{Extended_Pictographic}]*)[ \t]+)?([^\n]+)\n*/u), form = value => safePath(value.replace(/\//g, ' ')).toLowerCase().replace(/\s+/g, ' ').trim(), file = form(stem(name)).replace(/ \(\d+\)$/, '');
      if (heading && (single || form(heading[2]) === form(item.label) || (file.length > 2 && (form(heading[2]) === file || (file.length > 40 && form(heading[2]).startsWith(file)))))) { item.label = heading[2].trim().slice(0, 300); if (heading[1]) item.presentation = { iconText: heading[1] }; text = text.slice(heading[0].length); }
      text = text.replace(/!\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g, (_, target) => /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(target) ? `![](wiki:${encodeURIComponent(target)})` : `[[${target}]]`).replace(/^>\s*\[!(\w+)\][-+]?[ \t]*(.*)\n((?:>.*\n?)*)/gm, (_, kind, title, rest) => `<aside>\n**${title || kind}**\n\n${rest.replace(/^> ?/gm, '')}\n</aside>\n`);
      setHtml(item, before + markdownToHtml(text), name);
    },
    text(item, name) {
      const value = decode(files.read(name)).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), lines = value.split('\n').filter(line => line.trim());
      // An outline as text (WorkFlowy's plain text export and others): every line a bullet, nested by its spaces.
      if (lines.length > 1 && lines.filter(line => /^\s*[-*•◦] /.test(line)).length >= lines.length * 0.8) { setHtml(item, markdownToHtml(value.replace(/^(\s*)[•◦] /gm, '$1- ')), name); return; }
      setHtml(item, value.split(/\n{2,}/).map(part => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`).join(''), name);
    },
    html(item, name) {
      const document = documentOf(decode(files.read(name))), title = document.querySelector('#title-text')?.textContent.trim().split(' : ').at(-1) || document.querySelector('title')?.textContent.trim() || document.querySelector('h1')?.textContent.trim(); if (title) item.label = title.replace(/\s+/g, ' ').slice(0, 300);
      if (isGoogleDocs(document)) prepareGoogleDocs(document);
      // Confluence: macros become blocks, the breadcrumbs name the parent page, listed attachments join the page.
      let body = document.querySelector('#main-content') || document.body, extra = '';
      if (isConfluence(document)) { const page = prepareConfluence(document); body = page.body; if (page.parent) crumbs.set(name, page.parent); extra = page.attachments.map(file => `<a data-type="attachment" href="${escapeHtml(file.href)}">${escapeHtml(file.name || basename(file.href))}</a>`).join(''); }
      else prepareChecklists(body);
      const first = body.querySelector('h1'); if (first && first.textContent.trim() === item.label) first.remove();
      setHtml(item, body.innerHTML + extra, name);
    },
    word(item, name) { const value = readWord(files.read(name), (file, data) => store(file, data)); if (value.title) item.label = value.title.slice(0, 300); setHtml(item, value.html, name); if (value.comments.length) { item.comments = value.comments; report.comments += value.comments.length; } },
    csv(item, name) { const text = decode(files.read(name)); table(item, parseCsv(text, extensionOf(name) === 'tsv' ? '\t' : csvDelimiter(text)), name); },
    excel(item, name) { sheets(item, readExcel(files.read(name)), name); }, ods(item, name) { sheets(item, readOpenSheet(files.read(name)), name); },
    book(item, name) {
      const book = readBook(files.read(name)), chapters = new Map(book.chapters.map((chapter, at) => [chapter.name, make(`${name}\0${chapter.name}`, `Chapter ${at + 1}`)])); if (book.title) item.label = book.title.slice(0, 300);
      for (const chapter of book.chapters) { const page = chapters.get(chapter.name), document = documentOf(chapter.html), heading = document.querySelector('h1,h2,title')?.textContent.trim(); if (heading) page.label = heading.replace(/\s+/g, ' ').slice(0, 300); setHtml(page, document.body.innerHTML, name, value => { if (/^(https?:|mailto:)/i.test(value)) return value; if (value.startsWith('#')) return ''; const found = book.resolve(chapter.name, value); return !found ? '' : chapters.has(found.name) ? `localflow-note://${chapters.get(found.name).id}` : store(basename(found.name), found.bytes()); }); item.children.push(page); }
    },
    outline(item, name) { const root = parseXml(decode(files.read(name))), title = textOf(find(find(root, 'head'), 'title')).trim(); if (title) item.label = title.slice(0, 300); const list = nodes => nodes.length ? `<ul>${nodes.map(node => { const href = node.attrs.url || node.attrs.htmlUrl || node.attrs.xmlUrl, text = documentOf(node.attrs.text || node.attrs.title || '').body.innerHTML; const shown = node.attrs._complete === 'true' ? `<s>${text}</s>` : text; return `<li><p>${href ? `<a href="${escapeHtml(href)}">${shown}</a>` : shown}</p>${node.attrs._note ? `<p>${escapeHtml(node.attrs._note)}</p>` : ''}${list(children(node, 'outline'))}</li>`; }).join('')}</ul>` : ''; setHtml(item, list(children(find(root, 'body'), 'outline')), name); },
    evernote(item, name) {
      item.kind = 'folder'; delete item.content; delete item.html;
      findAll(parseXml(decode(files.read(name))), 'note').forEach((note, at) => {
        const title = textOf(child(note, 'title')), page = make(`${name}\0${at}\0${title}`, title), value = evernoteNote(note, store);
        setHtml(page, value.html, name); page.createdAt = value.createdAt; page.updatedAt = value.updatedAt || page.createdAt; item.children.push(page);
        if (!noteTitles.has(titleKey(title))) noteTitles.set(titleKey(title), page.id); for (const what of value.lost) lose(`${basename(name)}: “${page.label}”: ${what}.`);
      });
    },
    json(item, name) {
      const value = JSON.parse(decode(files.read(name)));
      if (Array.isArray(value?.cards) && Array.isArray(value?.lists)) {
        const lists = new Map(value.lists.map(list => [list.id, list.name])), members = new Map((value.members || []).map(member => [member.id, member.fullName || member.username])), checks = new Map(), cards = value.cards; for (const list of value.checklists || []) checks.set(list.idCard, [...(checks.get(list.idCard) || []), list]);
        item.kind = 'database'; delete item.content; delete item.html; item.label = String(value.name || item.label).slice(0, 300);
        const labels = card => (card.labels || []).map(label => label.name || label.color).filter(Boolean), pick = cards.map(card => ({ p0: card.name || 'Untitled', p1: lists.get(card.idList) || null, p2: labels(card), p3: card.due ? { start: card.due, end: null } : null, p4: Boolean(card.dueComplete), p5: (card.idMembers || []).map(member => ({ name: members.get(member) || member })), p6: card.shortUrl || card.url || null, p7: Boolean(card.closed) }));
        item.children = cards.map(card => { const page = make(`${name}\0${card.id}`, card.name), comments = (value.actions || []).filter(action => action.type === 'commentCard' && action.data?.card?.id === card.id); setHtml(page, markdownToHtml(card.desc || '') + (checks.get(card.id) || []).map(list => `<h3>${escapeHtml(list.name)}</h3><ul data-type="taskList">${[...list.checkItems].sort((a, b) => a.pos - b.pos).map(entry => `<li data-type="taskItem" data-checked="${entry.state === 'complete'}">${escapeHtml(entry.name)}</li>`).join('')}</ul>`).join('') + (card.attachments || []).map(file => `<a data-type="attachment" href="${escapeHtml(file.url)}">${escapeHtml(file.name || file.url)}</a>`).join(''), name); if (comments.length) { page.comments = comments.reverse().map(action => ({ text: action.data.text, author: action.memberCreator?.fullName, time: action.date })); report.comments += comments.length; } page.updatedAt = stamp(card.dateLastActivity); return page; });
        item.database = { id: item.id, properties: [{ id: 'p0', name: 'Name', type: 'title' }, { id: 'p1', name: 'List', type: 'select', options: optionsOf(value.lists.map(list => list.name)) }, { id: 'p2', name: 'Labels', type: 'multi_select', options: optionsOf(cards.flatMap(labels)) }, { id: 'p3', name: 'Due', type: 'date' }, { id: 'p4', name: 'Due complete', type: 'checkbox' }, { id: 'p5', name: 'Members', type: 'person' }, { id: 'p6', name: 'Trello link', type: 'url' }, { id: 'p7', name: 'Archived', type: 'checkbox' }],
          views: [{ id: 'board', name: 'Board', type: 'board', groupBy: 'p1', sorts: [], colors: [], filter: { operator: 'and', filters: [{ property: 'p7', operator: 'is', value: false }] } }, { id: 'all', name: 'All cards', type: 'table', sorts: [], colors: [] }], rows: item.children.map((page, at) => ({ id: page.id, pageId: page.id, values: pick[at] })), source: { format: 'trello' } };
        // Start dates and custom fields of the board; uploaded files need a Trello sign-in to download.
        const extra = item.database.properties; if (cards.some(card => card.start)) { extra.push({ id: 'p8', name: 'Start', type: 'date' }); cards.forEach((card, at) => { pick[at].p8 = card.start ? { start: card.start, end: null } : null; }); }
        for (const [index, field] of (value.customFields || []).entries()) {
          const key = `f${index}`, type = { number: 'number', date: 'date', checkbox: 'checkbox', list: 'select' }[field.type] || 'text', options = (field.options || []).map(option => ({ id: option.id, name: option.value?.text || '', color: option.color && option.color !== 'none' ? option.color : 'gray' }));
          extra.push({ id: key, name: String(field.name || `Field ${index + 1}`).slice(0, 200), type, ...(type === 'select' ? { options: optionsOf(options.map(option => option.name)).map((option, at) => ({ ...option, color: ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'].includes(options[at]?.color) ? options[at].color : option.color })) } : {}) });
          cards.forEach((card, at) => { const entry = (card.customFieldItems || []).find(entry => entry.idCustomField === field.id), raw = entry?.value || {}; pick[at][key] = !entry ? (type === 'checkbox' ? false : null) : type === 'select' ? options.find(option => option.id === entry.idValue)?.name || null : type === 'number' ? Number(raw.number) : type === 'date' ? (raw.date ? { start: raw.date, end: null } : null) : type === 'checkbox' ? raw.checked === 'true' : raw.text ?? null; });
        }
        const uploads = cards.reduce((sum, card) => sum + (card.attachments || []).filter(file => file.isUpload).length, 0); if (uploads) lose(`${basename(name)}: ${uploads} ${uploads === 1 ? 'file' : 'files'} uploaded to Trello stay on Trello; the links on the cards open them after signing in there. Trello's JSON export does not contain the files.`);
        return;
      }
      if (isKeepNote(value)) {
        const folder = dirname(name), note = keepNote(value, (path, type) => {
          const exact = [folder ? `${folder}/${path}` : path].find(entry => names.has(entry)), loose = exact || files.names.find(entry => dirname(entry) === folder && stem(entry) === path.replace(/\.[^.]*$/, '') && entry !== name);
          return loose ? { url: address(loose), name: basename(loose) } : null;
        });
        item.label = note.title.slice(0, 300) || item.label; item.createdAt = note.createdAt; item.updatedAt = note.updatedAt || note.createdAt;
        setHtml(item, note.html, name); for (const what of note.lost) lose(`${basename(name)}: ${what}.`); return;
      }
      item.html = `<pre><code class="language-json">${escapeHtml(JSON.stringify(value, null, 2).slice(0, 1_500_000))}</code></pre>`; item.content = `\`\`\`json\n${JSON.stringify(value, null, 2).slice(0, 1_500_000)}\n\`\`\``;
    },
    async pdf(item, name) {
      const bytes = files.read(name), url = address(name), parts = readPdf ? await readPdf(bytes) : []; if (!parts.some(part => part.trim())) warn(name, 'no text could be read from this PDF; the file itself is on the page.');
      setHtml(item, `<a data-type="attachment" data-kind="pdf" href="${url}">${escapeHtml(basename(name))}</a>${parts.map(part => part.split(/\n{2,}/).map(text => text.trim() ? `<p>${escapeHtml(text.trim()).replace(/\n/g, '<br>')}</p>` : '').join('')).join('<hr>')}`, name);
    },
  };
  const readerOf = extension => markdown.has(extension) ? 'markdown' : { txt: 'text', text: 'text', html: 'html', htm: 'html', xhtml: 'html', docx: 'word', csv: 'csv', tsv: 'csv', dsv: 'csv', xlsx: 'excel', xlsm: 'excel', ods: 'ods', epub: 'book', opml: 'outline', enex: 'evernote', json: 'json', pdf: 'pdf' }[extension];
  let done = 0; const failed = new Set();
  for (const name of pages) {
    if (done++ % 20 === 0) { progress({ phase: 'Converting files', done, total: pages.length, label: basename(name) }); await null; }
    try { if (files.size(name) > 200_000_000) throw new Error('The file is larger than 200 MB.'); await read[readerOf(extensionOf(name))](items.get(name), name); }
    catch (error) { failed.add(name); report.warnings.push(`${basename(name)} was not imported: ${error.message}`); }
  }
  if (failed.size === pages.length) throw new Error(report.warnings[0] || 'There is no file LocalFlow can import.');
  // Links between Evernote notes, now that every note is known.
  for (const item of byId.values()) if (item.html?.includes('localflow-note://enote-')) {
    const document = documentOf(item.html);
    for (const anchor of [...document.querySelectorAll('a[href^="localflow-note://enote-"]')]) { const target = noteTitles.get(anchor.getAttribute('href').slice(17)), before = anchor.getAttribute('data-evernote') || ''; anchor.removeAttribute('data-evernote'); if (target) { anchor.setAttribute('href', `localflow-note://${target}`); report.links++; } else { report.missingLinks.push({ page: item.label, target: before }); if (/^https?:/i.test(before)) anchor.setAttribute('href', before); else anchor.replaceWith(...anchor.childNodes); } }
    item.html = document.body.innerHTML; item.content = markdownOf(document.body);
  }
  // A table with a folder of the same name: the files in it are the pages of its rows.
  const placed = new Set();
  for (const name of pages) {
    const item = items.get(name); if (failed.has(name) || item.kind !== 'database' || !/\.(csv|tsv)$/i.test(name)) continue; const inside = pages.filter(other => dirname(other).toLowerCase() === name.replace(/\.[^.]*$/, '').toLowerCase() && items.get(other).kind === 'note' && !failed.has(other)), columns = item.database.properties.slice(1).map(property => property.name);
    item.children.forEach((child, at) => {
      const found = inside.findIndex(other => !placed.has(other) && items.get(other).label.replace(/^\p{Extended_Pictographic}\ufe0f?\s+/u, '') === child.label); if (found < 0) return; const page = items.get(inside[found]); placed.add(inside[found]); page.label = child.label; item.children[at] = page; item.database.rows[at].id = item.database.rows[at].pageId = page.id;
      const document = documentOf(page.html), first = document.body.firstElementChild; if (first?.localName === 'p' && first.innerHTML.split(/<br\/?>\n?/).every(line => columns.some(column => line.startsWith(`${escapeHtml(column)}: `)))) { first.remove(); page.html = document.body.innerHTML.trim(); page.content = markdownOf(document.body); }
    });
  }
  // Folders of the source; a page beside a folder of the same name owns its content, as in several note apps.
  const root = { id: id('\0root'), kind: 'folder', label: label.slice(0, 300) || 'Import', children: [] }, groups = new Map([['', root]]), index = files.names.find(name => /^index\.html$/i.test(basename(name))), tree = new Map();
  if (index && !failed.has(index)) { const document = documentOf(decode(files.read(index))); if (files.names.some(name => /\.html$/i.test(name) && name !== index) && document.querySelector('.pageSection, ul ul a')) { for (const anchor of document.querySelectorAll('li a[href]')) { const own = byName.get(resolve(index, decodeURIComponentSafe(anchor.getAttribute('href'))).toLowerCase()), above = anchor.closest('li')?.parentElement?.closest('li')?.querySelector('a[href]'), parent = above && byName.get(resolve(index, decodeURIComponentSafe(above.getAttribute('href'))).toLowerCase()); if (own && parent && own !== parent) tree.set(own, parent); } } }
  // Confluence pages also name their parent in the breadcrumbs, also when index.html has no tree (an export of a few pages).
  for (const [name, href] of crumbs) { if (tree.has(name)) continue; const parent = byName.get(resolve(name, decodeURIComponentSafe(href.split(/[?#]/)[0])).toLowerCase()); if (parent && parent !== name && parent !== index && !failed.has(parent)) tree.set(name, parent); }
  const group = folder => { if (groups.has(folder)) return groups.get(folder); const beside = [...markdown, 'html', 'csv'].map(extension => byName.get(`${folder}.${extension}`.toLowerCase())).find(name => name && !failed.has(name) && items.get(name).kind !== 'database'), value = beside ? items.get(beside) : { id: id(`${folder}/`), kind: 'folder', label: basename(folder).slice(0, 300), children: [] }; groups.set(folder, value); if (!beside) group(dirname(folder)).children.push(value); return value; };
  for (const name of pages) if (!failed.has(name) && !placed.has(name)) { const above = tree.get(name), target = above && !failed.has(above) ? items.get(above) : group(dirname(name)); if (target !== items.get(name)) target.children.push(items.get(name)); else root.children.push(items.get(name)); }
  const count = list => list.forEach(item => { if (item.kind === 'note') report.pages++; if (item.kind === 'database') { report.databases++; report.rows += item.database.rows.length; } count(item.children || []); }); count(root.children);
  const assets = files.names.filter(name => !converted.has(name) || extensionOf(name) === 'pdf'); report.assets = assets.length + extra.size;
  // A file that no page shows is added to the page beside it, or to a page of its own; files of a site's look are left out.
  // A file named in a table cell or in front matter is in use too, only not as a link.
  let named = null; const mentioned = name => { if (named === null) { named = ''; for (const page of pages) if (/\.(md|markdown|csv|tsv|txt)$/i.test(page) && named.length < 50_000_000 && files.size(page) < 20_000_000) named += decode(files.read(page)); } return named.includes(basename(name)) || named.includes(encodeURIComponent(basename(name))); };
  const unused = assets.filter(name => !usedAssets.has(name) && !converted.has(name) && !/\.(css|js|mjs|map|woff2?|ttf|otf|eot)$/i.test(name) && !/(^|\/)(styles|images\/icons|_resources\/icons)\//i.test(name) && !mentioned(name)); let spare = null;
  for (const name of unused) {
    const beside = pages.filter(other => !failed.has(other) && dirname(other) === dirname(name) && items.get(other).kind === 'note'); let owner = beside.length === 1 ? items.get(beside[0]) : null;
    // Otherwise the page that owns the folder, as "Page.md" beside "Page/", also further up.
    for (let folder = dirname(name); !owner && folder; folder = dirname(folder)) { const page = [...markdown, 'html', 'htm', 'txt', 'docx'].map(extension => byName.get(`${folder}.${extension}`.toLowerCase())).find(entry => entry && !failed.has(entry) && items.get(entry).kind === 'note'); if (page) owner = items.get(page); }
    // An import with a single top page keeps such files on that page.
    const tops = root.children.filter(child => child.kind === 'note' && child !== spare); if (!owner && tops.length === 1 && root.children.filter(child => child !== spare).length === 1) owner = tops[0];
    if (!owner) { if (!spare) { spare = make('\0files', 'Files without a page'); spare.html = '<p>These files were in the import but no page showed them.</p>'; spare.content = 'These files were in the import but no page showed them.'; root.children.push(spare); report.pages++; } owner = spare; }
    const href = address(name), label = escapeHtml(basename(name)), kind = picture.test(name) ? 'image' : /\.(mp4|mov|webm|m4v)$/i.test(name) ? 'video' : /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(name) ? 'audio' : /\.pdf$/i.test(name) ? 'pdf' : 'file';
    owner.html += kind === 'image' ? `<img src="${href}" alt="${label}">` : `<a data-type="attachment" data-kind="${kind}" href="${href}">${label}</a>`; owner.content += `\n\n${kind === 'image' ? '!' : ''}[${basename(name).replace(/([\\[\]])/g, '\\$1')}](${href})`;
  }
  if (unused.length) report.warnings.push(`${unused.length} ${unused.length === 1 ? 'file was' : 'files were'} not shown on any page; ${unused.length === 1 ? 'it was' : 'they were'} added at the end of the page beside ${unused.length === 1 ? 'it' : 'them'} or of the page that holds their folder${spare ? ' or to “Files without a page”' : ''}: ${unused.slice(0, 5).map(basename).join(', ')}`);
  if (report.missingLinks.length) lose(`${report.missingLinks.length} ${report.missingLinks.length === 1 ? 'link points' : 'links point'} to pages or files that are not part of this import; ${report.missingLinks.length === 1 ? 'its' : 'their'} text was kept without the link.`);
  let list = [root]; if (root.children.length === 1 && pages.length === 1) list = root.children; else if (root.children.length === 1 && root.children[0].kind === 'folder') list = root.children;
  return { sourceId, items: list, report, assets, extra };
}
