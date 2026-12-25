// Made-up workspace written the way Notion writes its two exports. The form follows public descriptions of the format:
// names cut near 50 characters with a 32-digit ID, sub-pages in a folder named like the page, "X ID.csv" (the current
// view) beside "X ID_all.csv" (everything), and parts as ZIP files inside the ZIP.
import { createHash } from 'node:crypto';
import { createZip } from '../../host/notes/zip.mjs';

const uid = name => createHash('md5').update(name).digest('hex');
const esc = value => String(value ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
const cut = title => (title.replace(/[/\\:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled').slice(0, 50).trim();
const cell = value => /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
export const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** The workspace: { title, icon, blocks, children, database }. A database has columns [name, type] and rows. */
export function sampleWorkspace() {
  const people = ['Mira Example', 'Jon Sample'];
  const projects = { key: 'projects', title: 'Projects', icon: '🗂️', description: 'Everything we work on', columns: [['Name', 'title'], ['Status', 'status'], ['Tags', 'multi_select'], ['Budget', 'number'], ['Due', 'date'], ['Owner', 'person'], ['Tasks', 'relation'], ['Link', 'url'], ['Done', 'checkbox'], ['Files', 'file'], ['Score', 'formula'], ['Note', 'text']], rows: [
    { title: 'Website', values: { Status: ['Done', 'green'], Tags: [['web', 'blue'], ['design', 'pink']], Budget: '$1,200.50', Due: 'December 25, 2026', Owner: [people[0]], Tasks: ['tasks/Write copy', 'tasks/Write copy#2'], Link: 'https://example.com/site?a=1&b=2', Done: true, Files: ['spec.pdf'], Score: '42', Note: 'First line\nSecond line, with comma' }, blocks: [['p', 'Body of the website project.'], ['image', 'shot one.png', 'Start page']] },
    { title: 'Веб сајт, друга фаза', values: { Status: ['In progress', 'blue'], Tags: [['web', 'blue']], Budget: '$80.00', Due: 'January 5, 2027 10:30 AM → January 6, 2027 4:00 PM', Owner: people, Tasks: ['tasks/Пробај'], Link: '', Done: false, Files: [], Score: '7', Note: '' }, blocks: [['p', 'Страница на ћирилици.']] },
    { title: '予算 (2027)', values: { Status: ['Not started', 'default'], Tags: [], Budget: '', Due: '', Owner: [], Tasks: [], Link: 'https://example.com/日本', Done: false, Files: [], Score: '0', Note: 'メモ' }, blocks: [] },
    { title: '', values: { Status: ['Done', 'green'], Tags: [['design', 'pink']], Budget: '-$3.00', Due: '', Owner: [], Tasks: [], Link: '', Done: true, Files: [], Score: '1', Note: 'untitled row' }, blocks: [] },
  ] };
  const tasks = { key: 'tasks', title: 'Tasks', inline: true, columns: [['Task', 'title'], ['Project', 'relation'], ['Priority', 'select'], ['Hours', 'number'], ['Created', 'created_time'], ['Parent item', 'relation'], ['Sub-item', 'relation'], ['ID', 'auto_increment_id']], rows: [
    { title: 'Write copy', values: { Project: ['projects/Website'], Priority: ['High', 'red'], Hours: '3.5', Created: 'November 1, 2026 9:00 AM', 'Parent item': [], 'Sub-item': ['tasks/Write copy#2'], ID: 'TASK-1' }, blocks: [['p', 'First page with this title.']] },
    { title: 'Write copy', values: { Project: ['projects/Website'], Priority: ['Low', 'gray'], Hours: '1', Created: 'November 2, 2026 9:00 AM', 'Parent item': ['tasks/Write copy'], 'Sub-item': [], ID: 'TASK-2' }, blocks: [['p', 'Second page with this title.']] },
    { title: 'Пробај', values: { Project: ['projects/Веб сајт, друга фаза'], Priority: ['High', 'red'], Hours: '12', Created: 'November 3, 2026 9:00 AM', 'Parent item': [], 'Sub-item': [], ID: 'TASK-3' }, blocks: [] },
  ] };
  const long = 'A very long page title that goes on and on, far beyond the length of any file name that the export would write';
  return [
    { group: 'Private & Shared', key: 'home', title: 'Home base', icon: '🏠', cover: 'cover.png', wide: true, blocks: [
      ['h1', 'Heading one'], ['h2', 'Heading two'], ['h3', 'Heading three'], ['p', 'Text with **bold**, *italic*, ~~gone~~, `code` and [a link](https://example.com/x_(y)).'],
      ['color', 'red', 'Red words', 'blue_background', 'on blue'], ['ul', ['One', ['Two', ['Nested']], 'Three']], ['ol', ['First', 'Second']], ['todo', [['Open task', false], ['Closed task', true]]], ['toggle', 'More to read', [['p', 'Hidden text']]], ['toggleHeading', 2, 'Folded heading', [['p', 'Under the heading']]],
      ['callout', '💡', 'gray_background', 'Remember **this**'], ['quote', 'Quoted words'], ['code', 'python', 'def f(x):\n    return "$x$ <b>"'], ['code', 'mermaid', 'graph TD\n  A-->B'], ['equation', 'E = mc^2 \\cdot \\frac{a}{b}'], ['inlineEquation', 'Where ', 'x^2 + y_1', ' holds.'], ['divider'],
      ['bookmark', 'https://example.com/article', 'An article', 'What it is about'], ['embed', 'https://www.youtube.com/watch?v=abc123'], ['file', 'spec.pdf'], ['file', 'звук.mp3'], ['image', 'photo ü.png', 'A caption'], ['table', [['Kind', 'Count'], ['Apple|Pear', '3'], ['Fig', '4']]],
      ['columns', [['p', 'Left column']], [['p', 'Right column'], ['todo', [['In a column', true]]]]], ['synced', [['p', 'Shared text']]], ['toc'], ['mentionDate', 'Meet on ', 'December 24, 2026 6:00 PM'], ['mentionPerson', 'Ask ', people[0]], ['mentionPage', 'See ', 'notes/日記'], ['comment', people[1], 'Please check this'],
      ['page', 'long'], ['page', 'dup-a'], ['page', 'dup-b'], ['database', 'projects'], ['inlineDatabase', 'tasks'],
    ], children: [
      { key: 'long', title: long, blocks: [['p', 'Reached the end of the long title.']], children: [{ key: 'deep', title: 'Deep page', blocks: [['p', 'Level three']], children: [{ key: 'deeper', title: 'Deeper page', blocks: [['p', 'Level four'], ['anchor', 'home', 'Back to the heading']], children: [] }] }] },
      { key: 'dup-a', title: 'Notes', blocks: [['p', 'First of two pages named Notes'], ['page', 'dup-a-child']], children: [{ key: 'dup-a-child', title: 'Child of the first', blocks: [['p', 'child a']], children: [] }] },
      { key: 'dup-b', title: 'Notes', blocks: [['p', 'Second of two pages named Notes'], ['page', 'dup-b-child']], children: [{ key: 'dup-b-child', title: 'Child of the second', blocks: [['p', 'child b']], children: [] }] },
      { database: projects }, { database: tasks },
    ] },
    { group: 'Team space', key: 'notes/日記', title: '日記', icon: '📔', blocks: [['p', '今日は晴れです。東京タワーに行きました。'], ['p', 'اللغة العربية هنا']], children: [] },
  ];
}

const inlineHtml = text => esc(text).replace(/\[([^\]]+)\]\((\S+)\)/g, '<a href="$2">$1</a>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/~~(.+?)~~/g, '<del>$1</del>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`(.+?)`/g, '<code>$1</code>');
const katex = latex => `<span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">${esc(latex)}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="base">drawn</span></span></span>`;

/** Returns { files: Map(name -> Buffer), expected } for one form of the export. */
export function notionExport(form = 'html', { workspace = sampleWorkspace(), folders = true, all = true } = {}) {
  const html = form === 'html', extension = html ? 'html' : 'md', files = new Map(), entries = new Map(), expected = { pages: 0, databases: 0, rows: 0, files: 0, titles: [] };
  const place = (node, folder, parent) => {
    const database = node.database, key = database?.key || node.key, title = database?.title || node.title, id = uid(key), base = `${cut(title)} ${id}`;
    const entry = { key, id, title, folder, node, database, parent, base, inside: folders ? `${folder}${html ? cut(title) : base}/` : folder }; entries.set(key, entry);
    if (database) { expected.databases++; const seen = new Map(); for (const row of database.rows) { const count = (seen.get(row.title) || 0) + 1; seen.set(row.title, count); expected.rows++; place({ ...row, key: `${key}/${row.title}${count > 1 ? `#${count}` : ''}`, row, children: [] }, entry.inside, entry); } }
    else { expected.pages++; expected.titles.push(title || 'Untitled'); for (const child of node.children || []) place(child, entry.inside, entry); }
  };
  for (const page of workspace) place(page, `${page.group}/`, null);
  const relative = (from, to) => { const a = from.split('/').slice(0, -1), b = to.split('/'); while (a.length && b.length > 1 && a[0] === b[0]) { a.shift(); b.shift(); } return [...a.map(() => '..'), ...b].map(encodeURIComponent).join('/'); };
  const pathOf = (entry, kind = extension) => `${entry.folder}${entry.base}.${kind}`;
  const attach = (entry, name) => { const path = `${entry.inside}${name}`; if (!files.has(path)) { files.set(path, /\.png$/.test(name) ? pixel : Buffer.from(`content of ${name}`)); expected.files++; } return path; };
  const anchorId = 'c0ffee00-1234-4abc-8def-0123456789ab';

  const block = (entry, value, from) => {
    const [type, ...args] = value, inner = list => list.map(child => block(entry, child, from)).join(html ? '' : '\n\n'), indent = (text, by = '    ') => text.replace(/^(?=.)/gm, by), page = key => entries.get(key), to = (key, kind) => relative(from, pathOf(page(key), kind));
    if (!html) switch (type) {
      case 'h1': case 'h2': case 'h3': return `${'#'.repeat(Number(type[1]))} ${args[0]}`;
      case 'p': return args[0]; case 'color': return `${args[1]} ${args[3]}`; case 'divider': return '---'; case 'quote': return `> ${args[0]}`; case 'toc': return ''; case 'comment': return ''; case 'synced': return inner(args[0]);
      case 'ul': return args[0].map(item => Array.isArray(item) ? `- ${item[0]}\n${item[1].map(child => `    - ${child}`).join('\n')}` : `- ${item}`).join('\n');
      case 'ol': return args[0].map((item, at) => `${at + 1}. ${item}`).join('\n'); case 'todo': return args[0].map(([text, done]) => `- [${done ? 'x' : ' '}]  ${text}`).join('\n');
      case 'toggle': return `- ${args[0]}\n    \n${indent(inner(args[1]))}`; case 'toggleHeading': return `${'#'.repeat(args[0])} ${args[1]}\n\n${inner(args[2])}`;
      case 'callout': return `<aside>\n${args[0]} ${args[2]}\n\n</aside>`; case 'code': return `\`\`\`${args[0]}\n${args[1]}\n\`\`\``; case 'equation': return `$$\n${args[0]}\n$$`; case 'inlineEquation': return `${args[0]}$${args[1]}$${args[2]}`;
      case 'bookmark': return `[${args[1]}](${args[0]})`; case 'embed': return `[${args[0]}](${args[0]})`; case 'file': return `[${args[0]}](${relative(from, attach(entry, args[0]))})`; case 'image': return `![${args[1]}](${relative(from, attach(entry, args[0]))})\n\n${args[1]}`;
      case 'table': return [args[0][0], args[0][0].map(() => '---'), ...args[0].slice(1)].map(row => `| ${row.map(text => text.replace(/\|/g, '\\|')).join(' | ')} |`).join('\n');
      case 'columns': return args.map(column => inner(column)).join('\n\n'); case 'mentionDate': return `${args[0]}@${args[1]}`; case 'mentionPerson': return `${args[0]}@${args[1]}`; case 'mentionPage': return `${args[0]}[${page(args[1]).title}](${to(args[1])})`;
      case 'page': return `[${page(args[0]).title}](${to(args[0])})`; case 'database': case 'inlineDatabase': return `[${page(args[0]).title}](${to(args[0], 'csv')})`; case 'anchor': return `[${args[1]}](${to(args[0])}#${anchorId})`;
    }
    const id = () => uid(JSON.stringify(value)).replace(/^(.{8})(.{4})(.{4})(.{4})(.*)$/, '$1-$2-$3-$4-$5'), icon = entry => entry.node.icon || entry.database?.icon ? `<span class="icon">${entry.node.icon || entry.database.icon}</span>` : '';
    switch (type) {
      case 'h1': case 'h2': case 'h3': return `<${type} id="${args[0] === 'Heading two' ? anchorId : id()}">${esc(args[0])}</${type}>`; case 'p': return `<p id="${id()}" class="">${inlineHtml(args[0])}</p>`;
      case 'color': return `<p id="${id()}" class=""><mark class="highlight-${args[0]}">${esc(args[1])}</mark> <mark class="highlight-${args[2]}">${esc(args[3])}</mark></p>`; case 'divider': return `<hr id="${id()}"/>`; case 'quote': return `<blockquote id="${id()}" class="">${esc(args[0])}</blockquote>`;
      case 'ul': return args[0].map(item => `<ul id="${id()}" class="bulleted_list"><li style="list-style-type:disc">${Array.isArray(item) ? `${esc(item[0])}${item[1].map(child => `<ul id="${id()}" class="bulleted_list"><li style="list-style-type:circle">${esc(child)}</li></ul>`).join('')}` : esc(item)}</li></ul>`).join('');
      case 'ol': return args[0].map((item, at) => `<ol type="1" id="${id()}" class="numbered_list" start="${at + 1}"><li>${esc(item)}</li></ol>`).join('');
      case 'todo': return args[0].map(([text, done]) => `<ul id="${id()}" class="to-do-list"><li><div class="checkbox checkbox-${done ? 'on' : 'off'}"></div><span class="to-do-children-${done ? 'checked' : 'unchecked'}">${esc(text)}<div class="indented"></div></span></li></ul>`).join('');
      case 'toggle': return `<ul id="${id()}" class="toggle"><li><details open=""><summary>${esc(args[0])}</summary>${inner(args[1])}</details></li></ul>`; case 'toggleHeading': return `<details open=""><summary style="font-weight:600;font-size:${{ 1: '1.875em', 2: '1.5em', 3: '1.25em' }[args[0]]};line-height:1.3;margin:0">${esc(args[1])}</summary><div class="indented">${inner(args[2])}</div></details>`;
      case 'callout': return `<figure class="block-color-${args[1]} callout" style="white-space:pre-wrap;display:flex" id="${id()}"><div style="font-size:1.5em"><span class="icon">${args[0]}</span></div><div style="width:100%">${inlineHtml(args[2])}</div></figure>`;
      case 'code': return `<script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js"></script><pre id="${id()}" class="code"><code class="language-${args[0][0].toUpperCase()}${args[0].slice(1)}" style="white-space:pre-wrap;word-break:break-all">${esc(args[1])}</code></pre>`;
      case 'equation': return `<figure id="${id()}" class="equation"><style>@import url('https://cdn.example.com/katex.css')</style><div class="equation-container"><span class="katex-display">${katex(args[0])}</span></div></figure>`; case 'inlineEquation': return `<p id="${id()}" class="">${esc(args[0])}<style>@import url('https://cdn.example.com/katex.css')</style><span data-token-index="0" contenteditable="false" class="notion-text-equation-token" style="user-select:all"><span></span><span>${katex(args[1])}<span>﻿</span></span></span><span>﻿</span>${esc(args[2])}</p>`;
      case 'bookmark': return `<figure id="${id()}"><a href="${esc(args[0])}" class="bookmark source"><div class="bookmark-info"><div class="bookmark-text"><div class="bookmark-title">${esc(args[1])}</div><div class="bookmark-description">${esc(args[2])}</div></div><div class="bookmark-href"><img src="https://example.com/favicon.ico" class="icon bookmark-icon"/>${esc(args[0])}</div></div><img src="https://example.com/og.png" class="bookmark-image"/></a></figure>`;
      case 'embed': return `<figure id="${id()}"><div class="source"><a href="${esc(args[0])}">${esc(args[0])}</a></div></figure>`; case 'file': return `<figure id="${id()}"><div class="source"><a href="${relative(from, attach(entry, args[0]))}">${esc(args[0])}</a></div></figure>`;
      case 'image': { const src = relative(from, attach(entry, args[0])); return `<figure id="${id()}" class="image" style="text-align:center"><a href="${src}"><img style="width:528px" src="${src}"/></a><figcaption>${esc(args[1])}</figcaption></figure>`; }
      case 'table': return `<table id="${id()}" class="simple-table"><tbody>${args[0].map((row, at) => `<tr id="r${at}">${row.map(text => at ? `<td id="c" class="">${esc(text)}</td>` : `<th id="c" class="simple-table-header-color simple-table-header">${esc(text)}</th>`).join('')}</tr>`).join('')}</tbody></table>`;
      case 'columns': return `<div id="${id()}" class="column-list">${args.map(column => `<div id="${id()}" style="width:${100 / args.length}%" class="column">${inner(column)}</div>`).join('')}</div>`; case 'synced': return `<div class="synced_block">${inner(args[0])}</div>`;
      case 'toc': return `<nav id="${id()}" class="block-color-gray table_of_contents"><div class="table_of_contents-item table_of_contents-indent-0"><a class="table_of_contents-link" href="#${anchorId}">Heading two</a></div></nav>`;
      case 'mentionDate': return `<p id="${id()}" class="">${esc(args[0])}<time>@${args[1]}</time> </p>`; case 'mentionPerson': return `<p id="${id()}" class="">${esc(args[0])}<span class="user">@${esc(args[1])}</span> </p>`;
      case 'mentionPage': return `<p id="${id()}" class="">${esc(args[0])}<a href="${to(args[1])}">${icon(page(args[1]))}${esc(page(args[1]).title)}</a> </p>`; case 'comment': return `<div class="comments"><div class="comment"><span class="user">${esc(args[0])}</span><time>@December 1, 2026</time><p>${esc(args[1])}</p></div></div>`;
      case 'page': return `<figure class="link_to_page" id="${id()}"><a href="${to(args[0])}">${icon(page(args[0]))}${esc(page(args[0]).title)}</a></figure>`; case 'anchor': return `<p id="${id()}" class=""><a href="${to(args[0])}#${anchorId}">${esc(args[1])}</a></p>`;
      case 'database': return `<figure class="link_to_page" id="${id()}"><a href="${to(args[0])}">${icon(page(args[0]))}${esc(page(args[0]).title)}</a></figure>`;
      case 'inlineDatabase': return `<div id="${id()}" class="collection-content"><h4 class="collection-title">${esc(page(args[0]).title)}</h4>${rowTable(page(args[0]), from)}</div>`;
    }
  };
  const rowsOf = database => [...entries.values()].filter(entry => entry.parent === database);
  const plain = (entry, value, type, from) => type === 'relation' ? (value || []).map(key => `${entries.get(key).title || 'Untitled'} (${relative(from, pathOf(entries.get(key)))})`).join(', ') : type === 'file' ? (value || []).map(name => relative(from, attach(entry, name))).join(', ') : type === 'multi_select' ? value.map(([name]) => name).join(', ') : type === 'select' || type === 'status' ? value[0] : type === 'person' ? value.join(', ') : type === 'checkbox' ? (value ? 'Yes' : 'No') : value;
  const cellHtml = (entry, value, type, from) => type === 'relation' ? (value || []).map(key => `<a href="${relative(from, pathOf(entries.get(key)))}">${esc(entries.get(key).title || 'Untitled')}</a>`).join(', ') : type === 'file' ? (value || []).map(name => `<span style="margin-right:6px"><a href="${relative(from, attach(entry, name))}">${esc(name)}</a></span>`).join('')
    : type === 'multi_select' ? value.map(([name, color]) => `<span class="selected-value select-value-color-${color}">${esc(name)}</span>`).join('') : type === 'select' ? `<span class="selected-value select-value-color-${value[1]}">${esc(value[0])}</span>` : type === 'status' ? `<span class="status-value select-value-color-${value[1]}"><div class="status-dot status-dot-color-${value[1]}"></div>${esc(value[0])}</span>`
    : type === 'person' ? value.map(name => `<span class="user"><img src="https://example.com/${encodeURIComponent(name)}.png" class="icon user-icon"/>${esc(name)}</span>`).join(' ') : type === 'checkbox' ? `<div class="checkbox checkbox-${value ? 'on' : 'off'}"></div>` : ['date', 'created_time'].includes(type) ? value ? `<time>@${value}</time>` : '' : type === 'url' ? value ? `<a href="${esc(value)}" class="url-value">${esc(value)}</a>` : '' : esc(value);
  const rowTable = (database, from) => `<table class="collection-content"><thead><tr>${database.database.columns.map(([name]) => `<th><span class="icon property-icon"><svg role="graphics-symbol" viewBox="0 0 16 16"><path d="M0,0"></path></svg></span>${esc(name)}</th>`).join('')}</tr></thead><tbody>${rowsOf(database).map(row => `<tr id="${row.id}">${database.database.columns.map(([name, type], at) => at ? `<td class="cell-c${at}">${cellHtml(row, row.node.values[name], type, from)}</td>` : `<td class="cell-title"><a href="${relative(from, pathOf(row))}">${esc(row.title || 'Untitled')}</a></td>`).join('')}</tr>`).join('')}</tbody></table>`;

  for (const entry of entries.values()) {
    const { node, database, title } = entry, path = pathOf(entry), icon = node.icon || database?.icon, values = entry.parent?.database;
    if (database) {
      for (const suffix of all ? ['.csv', '_all.csv'] : ['.csv']) {
        // The plain file is the current view: one column and one row fewer.
        const view = all && suffix === '.csv', columns = view ? database.columns.slice(0, -1) : database.columns, rows = view ? rowsOf(entry).slice(0, -1) : rowsOf(entry), name = `${entry.folder}${entry.base}${suffix}`;
        files.set(name, Buffer.from('\ufeff' + [columns.map(([name]) => cell(name)).join(','), ...rows.map(row => columns.map(([column, type], at) => cell(at ? plain(row, row.node.values[column], type, name) : row.title)).join(','))].join('\n')));
      }
      if (!html) continue;
    }
    const blocks = (node.blocks || []).map(value => block(entry, value, path));
    if (!html) {
      const lines = values ? values.columns.slice(1).map(([name, type]) => [name, plain(entry, node.values[name], type, path)]).filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`) : [];
      files.set(path, Buffer.from(`# ${title || 'Untitled'}\n\n${lines.length ? `${lines.join('\n')}\n\n` : ''}${blocks.filter(Boolean).join('\n\n')}`)); continue;
    }
    const cover = node.cover ? `<img class="page-cover-image" src="${relative(path, attach(entry, node.cover))}" style="object-position:center 30%"/>` : '';
    const table = values ? `<table class="properties"><tbody>${values.columns.slice(1).map(([name, type]) => `<tr class="property-row property-row-${type}"><th><span class="icon property-icon"><svg role="graphics-symbol" viewBox="0 0 16 16"><path d="M0,0"></path></svg></span>${esc(name)}</th><td>${cellHtml(entry, node.values[name], type, path)}</td></tr>`).join('')}</tbody></table>` : '';
    files.set(path, Buffer.from(`<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"/><title>${esc(title || 'Untitled')}</title><style>/* cspell:disable-file */ .icon{display:inline-block}</style></head><body><article id="${entry.id}" class="page sans"><header>${cover}${icon ? `<div class="page-header-icon${cover ? ' page-header-icon-with-cover' : ''}"><span class="icon">${icon}</span></div>` : ''}<h1 class="page-title">${esc(title || 'Untitled')}</h1><p class="page-description">${esc(database?.description || '')}</p>${table}</header><div class="page-body">${database ? rowTable(entry, path) : blocks.join('')}</div></article><span class="sans" style="font-size:14px;padding-top:2em"></span></body></html>`));
  }
  return { files, expected, ids: key => `notion-${uid(key)}` };
}
/** Writes the export as Notion downloads it. parts > 1 packs it as ZIP files inside the ZIP. */
export async function writeNotionZip(target, files, { parts = 1 } = {}) {
  const list = [...files];
  if (parts === 1) { const zip = createZip(target); for (const [name, data] of list) await zip.add(name, data); return zip.close(); }
  const { readFileSync, rmSync } = await import('node:fs'), outer = createZip(target);
  for (let part = 0; part < parts; part++) { const path = `${target}.part${part}`, zip = createZip(path); for (const [name, data] of list.filter((_, at) => at % parts === part)) await zip.add(name, data); await zip.close(); await outer.add(`Export-0a1b2c3d-Part-${part + 1}.zip`, readFileSync(path)); rmSync(path); }
  return outer.close();
}
