// Saved pages to plain HTML and Markdown for other programs. `address(url)` turns LocalFlow links and files into the
// paths of the export.
import katex from 'katex';
import { decodeURIComponentSafe, documentOf, escapeHtml, markdownOf, markdownToHtml } from '../import/html.mjs';

const tags = { doc: '', paragraph: 'p', bulletList: 'ul', orderedList: 'ol', listItem: 'li', blockquote: 'blockquote', table: 'table', tableRow: 'tr', tableHeader: 'th', tableCell: 'td', detailsContent: 'div' };
const marks = { bold: 'strong', italic: 'em', strike: 's', code: 'code', underline: 'u', subscript: 'sub', superscript: 'sup', highlight: 'mark', insertion: 'ins', deletion: 'del' };
// An exported page is opened in a browser: a link may lead somewhere, never run code there.
export const safeLink = (value, picture = false) => { const plain = String(value || '').replace(/[\x00-\x20]/g, ''); return /^(javascript|vbscript|data|blob):/i.test(plain) && !(picture && /^data:image\/(png|jpe?g|gif|webp|avif);/i.test(plain)) ? '' : value; };
const safeStyle = value => /^[#\w\s%.,()'"-]+$/.test(String(value)) ? String(value) : '';
const attribute = (name, value) => value === null || value === undefined || value === '' || value === false ? '' : ` ${name}="${escapeHtml(value)}"`;
export function math(latex, block) { try { return `<span class="math${block ? ' mathBlock' : ''}">${katex.renderToString(String(latex || ''), { displayMode: block, output: 'mathml', throwOnError: false, trust: false })}</span>`; } catch { return `<code>${escapeHtml(latex)}</code>`; } }
/** The editor's document to HTML. A block this file does not know keeps its text, link and content. */
export function documentHtml(node, title = id => id) {
  const a = node.attrs || {}, inner = () => (node.content || []).map(child => documentHtml(child, title)).join(''), look = `${a.tone && a.tone !== 'default' ? ` data-block-tone="${escapeHtml(a.tone)}"` : ''}${a.blockId ? ` id="block-${escapeHtml(a.blockId)}"` : ''}${a.textAlign && /^(center|right|justify)$/.test(a.textAlign) ? ` style="text-align:${a.textAlign}"` : ''}`;
  if (node.type === 'text') return (node.marks || []).reduceRight((html, mark) => {
    const m = mark.attrs || {}; if (mark.type === 'link') return `<a href="${escapeHtml(m.href)}">${html}</a>`; if (marks[mark.type]) return `<${marks[mark.type]}${mark.type === 'highlight' && safeStyle(m.color) ? ` style="background-color:${safeStyle(m.color)}"` : ''}>${html}</${marks[mark.type]}>`;
    const style = [['color', m.color], ['background-color', m.backgroundColor], ['font-family', m.fontFamily], ['font-size', m.fontSize]].filter(([, value]) => value && safeStyle(value)).map(([name, value]) => `${name}:${safeStyle(value)}`).join(';'); return style ? `<span style="${escapeHtml(style)}">${html}</span>` : html;
  }, escapeHtml(node.text));
  switch (node.type) {
    case 'heading': { const level = Math.min(6, Math.max(1, Number(a.level) || 1)); return `<h${level}${look}>${inner()}</h${level}>`; }
    case 'hardBreak': return '<br>'; case 'horizontalRule': return '<hr>'; case 'codeBlock': return `<pre${look}><code${a.language ? ` class="language-${escapeHtml(a.language)}"` : ''}>${inner()}</code></pre>${a.caption ? `<p class="caption">${escapeHtml(a.caption)}</p>` : ''}`;
    case 'orderedList': return `<ol${attribute('start', a.start > 1 ? a.start : '')}${look}>${inner()}</ol>`; case 'taskList': return `<ul data-type="taskList"${look}>${inner()}</ul>`; case 'taskItem': return `<li data-type="taskItem" data-checked="${Boolean(a.checked)}"${look}>${inner()}</li>`;
    case 'image': { const image = `<img src="${escapeHtml(a.src)}" alt="${escapeHtml(a.alt || '')}"${attribute('width', Number(a.width) || '')}>`, body = a.href ? `<a href="${escapeHtml(a.href)}">${image}</a>` : image; return a.caption || a.title ? `<figure>${body}<figcaption>${escapeHtml(a.caption || a.title)}</figcaption></figure>` : body; }
    case 'details': return `<details${a.open ? ' open' : ''}${look}>${inner()}</details>`; case 'detailsSummary': return `<summary${a.level ? ` data-heading-level="${Number(a.level)}"` : ''}>${inner()}</summary>`;
    case 'callout': return `<aside data-type="callout"${look}>${a.icon && typeof a.icon === 'string' && !a.icon.includes(':') ? `<p>${escapeHtml(a.icon)}</p>` : ''}${inner()}</aside>`; case 'columns': return `<div data-type="columns">${inner()}</div>`; case 'column': return `<div data-type="column"${a.width ? ` data-column-width="${Number(a.width)}" style="flex:${Number(a.width)} 1 0%"` : ''}>${inner()}</div>`;
    case 'tabs': return `<div data-type="tabs">${inner()}</div>`; case 'tab': return `<section data-type="tab"><h4>${escapeHtml([a.icon && !/[:/]/.test(a.icon) ? a.icon : '', a.title || 'Tab'].filter(Boolean).join(' '))}</h4>${inner()}</section>`; case 'buttonBlock': case 'breadcrumb': return ''; case 'tableOfContents': return '<nav data-type="table-of-contents"></nav>';
    case 'bookmark': return `<a data-type="attachment" href="${escapeHtml(a.url)}">${escapeHtml(a.title || a.url)}${a.description ? `<br><small>${escapeHtml(a.description)}</small>` : ''}</a>${a.caption ? `<p class="caption">${escapeHtml(a.caption)}</p>` : ''}`;
    case 'mention': { const date = a.value?.start && [a.value.start, a.value.end].filter(Boolean).map(value => String(value).replace('T', ' ')).join(' → '); return a.kind === 'page' && a.id ? `<a href="localflow-note://${escapeHtml(a.id)}">${escapeHtml(title(String(a.id).split(/[?#]/)[0]) || a.label || 'Page')}</a>` : a.url ? `<a href="${escapeHtml(a.url)}">${escapeHtml(a.label || a.url)}</a>` : date ? escapeHtml(date) : a.label ? `${a.kind === 'person' ? '@' : ''}${escapeHtml(a.label)}` : ''; }
    case 'attachment': return `<a data-type="attachment" href="${escapeHtml(a.href)}">${escapeHtml(a.title || 'File')}</a>${a.caption ? `<p class="caption">${escapeHtml(a.caption)}</p>` : ''}`; case 'pageIcon': return `<img data-type="page-icon" src="${escapeHtml(a.src)}" alt="${escapeHtml(a.alt || '')}">`;
    case 'inlineMath': return `<span data-type="inline-math" data-latex="${escapeHtml(a.latex)}"></span>`; case 'blockMath': return `<div data-type="block-math" data-latex="${escapeHtml(a.latex)}"></div>`;
    case 'databaseEmbed': return `<div data-type="database-embed" data-id="${escapeHtml(a.id)}" data-label="${escapeHtml(a.label || 'Database')}"></div>`; case 'syncedBlock': return node.content?.length ? inner() : `<div data-type="synced-block" data-source-id="${escapeHtml(a.sourceId)}"></div>`;
    case 'tableHeader': case 'tableCell': return `<${tags[node.type]}${attribute('colspan', a.colspan > 1 ? a.colspan : '')}${attribute('rowspan', a.rowspan > 1 ? a.rowspan : '')}${look}>${inner()}</${tags[node.type]}>`;
  }
  if (tags[node.type] !== undefined) return tags[node.type] ? `<${tags[node.type]}${look}>${inner()}</${tags[node.type]}>` : inner();
  const href = [a.href, a.url, a.src].find(value => typeof value === 'string' && /^(https?:|localflow-|mailto:)/.test(value)), page = [a.pageId, a.id, a.noteId].find(value => typeof value === 'string' && title(value)), label = a.title || a.label || a.name || a.text || (page && title(page)) || href;
  if (node.content?.length) return `<div data-type="${escapeHtml(node.type)}"${look}>${inner()}</div>`; if (page) return `<a href="localflow-note://${escapeHtml(page)}">${escapeHtml(label)}</a>`; if (href) return `<a data-type="attachment" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
  return label && typeof label === 'string' ? escapeHtml(label) : a.value?.start ? escapeHtml([a.value.start, a.value.end].filter(Boolean).join(' → ')) : a.start ? escapeHtml(a.start) : '';
}
/** One page as an HTML fragment with its links rewritten. `embed(id,label)` draws a database inside the page. */
export function pageHtml(note, { address = value => value, embed = (id, label) => `<p><a href="${escapeHtml(address(`localflow-note://${id}`))}">${escapeHtml(label)}</a></p>`, synced = () => '', title, drawMath = true } = {}) {
  const document = documentOf(note.document ? documentHtml(note.document, title) : note.html || markdownToHtml(note.content || ''));
  for (const element of [...document.querySelectorAll('script,style,iframe,object,link,meta')]) element.remove();
  const place = (element, html) => { const holder = document.createElement('div'); holder.innerHTML = html; element.replaceWith(...holder.childNodes); };
  for (const element of [...document.querySelectorAll('[data-type="synced-block"]')]) place(element, synced(element.getAttribute('data-source-id')) || '');
  for (const element of [...document.querySelectorAll('[data-type="database-embed"]')]) place(element, embed(element.getAttribute('data-id'), element.getAttribute('data-label') || 'Database'));
  const headings = [...document.querySelectorAll('h1,h2,h3,h4')]; for (const element of [...document.querySelectorAll('[data-type="table-of-contents"]')]) { headings.forEach((heading, at) => { if (!heading.getAttribute('id')) heading.setAttribute('id', `h-${at}`); }); place(element, headings.length ? `<ul class="pages">${headings.map(heading => `<li style="margin-left:${(Number(heading.localName[1]) - 1) * 16}px"><a href="#${heading.getAttribute('id')}">${escapeHtml(heading.textContent)}</a></li>`).join('')}</ul>` : ''); }
  // An imported callout keeps its icon beside the text.
  for (const element of document.querySelectorAll('aside[data-icon]')) { const icon = element.getAttribute('data-icon'); if (!/[:/]/.test(icon)) { const line = document.createElement('p'); line.textContent = icon; element.prepend(line); } }
  if (drawMath) for (const element of [...document.querySelectorAll('[data-type="inline-math"],[data-type="block-math"]')]) place(element, math(element.getAttribute('data-latex'), element.getAttribute('data-type') === 'block-math'));
  for (const element of [...document.querySelectorAll('*')]) {
    for (const { name, value } of [...element.attributes]) { if (/^on|^srcdoc$|^srcset$/i.test(name)) element.removeAttribute(name); if (['href', 'src'].includes(name)) { const next = safeLink(address(value), name === 'src' && element.localName === 'img'); if (next) element.setAttribute(name, next); else element.removeAttribute(name); } }
    if (element.getAttribute('data-type') === 'column' && element.getAttribute('data-column-width') && !element.getAttribute('style')) element.setAttribute('style', `flex:${Number(element.getAttribute('data-column-width')) || 1} 1 0%`);
    if (element.localName === 'li' && element.getAttribute('data-type') === 'taskItem') { const box = document.createElement('input'); box.setAttribute('type', 'checkbox'); box.setAttribute('disabled', ''); if (element.getAttribute('data-checked') === 'true') box.setAttribute('checked', ''); element.prepend(box); }
  }
  return document.body.innerHTML;
}
export function pageMarkdown(note, { address = value => value, title } = {}) {
  const document = documentOf(note.document ? documentHtml(note.document, title) : note.html || ''), body = note.document || note.html ? (() => { for (const element of document.querySelectorAll('[href],[src]')) for (const name of ['href', 'src']) if (element.getAttribute(name)) element.setAttribute(name, address(element.getAttribute(name)) || ''); for (const element of document.querySelectorAll('[data-type="database-embed"]')) { const anchor = document.createElement('a'); anchor.setAttribute('href', address(`localflow-note://${element.getAttribute('data-id')}`)); anchor.textContent = element.getAttribute('data-label'); element.replaceWith(anchor); } return markdownOf(document.body); })() : (note.content || '').replace(/(localflow-(?:note|asset):\/\/[^\s)"'<>]+)/g, value => address(value) || value);
  return body;
}
/** Emoji of a page. App icons ("i:Rocket:blue") are drawn by the app only. */
export const emojiOf = look => look?.iconText && !/^i:/.test(look.iconText) ? look.iconText : '';
export const cellText = (value, property, title = id => id) => {
  if (value === null || value === undefined || value === '') return ''; if (property.type === 'checkbox') return value === true ? 'Yes' : 'No'; if (property.type === 'relation') return (Array.isArray(value) ? value : [value]).map(id => title(id) || '').filter(Boolean).join(', ');
  if (property.type === 'unique_id') return property.prefix ? `${property.prefix}-${value}` : String(value); if (typeof value === 'object' && !Array.isArray(value) && ('start' in value || 'end' in value)) return [value.start, value.end].filter(Boolean).map(part => String(part).replace('T', ' ')).join(' → ');
  if (property.type === 'place') return [value.name, value.address].filter(Boolean).join(', '); if (property.type === 'verification') return value.state || '';
  if (typeof value === 'number' && property.numberFormat === 'percent') return `${Number((value * 100).toPrecision(12))}%`; if (typeof value === 'number' && /^[A-Z]{3}$/.test(property.numberFormat || '')) { try { return new Intl.NumberFormat('en', { style: 'currency', currency: property.numberFormat }).format(value); } catch { return String(value); } }
  if (Array.isArray(value)) return value.map(item => item && typeof item === 'object' ? item.name || item.url || item.start || '' : String(item)).filter(Boolean).join(', '); if (typeof value === 'object') return value.name || value.url || value.text || ''; return String(value);
};
export const csvLine = values => values.map(value => /[",\r\n]|^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value).join(',');
export function cellHtml(value, property, { address, title = id => id }) {
  if (value === null || value === undefined || value === '') return ''; const text = cellText(value, property, title), color = name => property.options?.find(option => option.name === name)?.color || 'default', chip = name => `<span class="chip" data-color="${escapeHtml(color(name))}">${escapeHtml(name)}</span>`;
  switch (property.type) {
    case 'select': case 'status': return chip(String(value)); case 'multi_select': return (Array.isArray(value) ? value : [value]).map(chip).join(' '); case 'checkbox': return `<input type="checkbox" disabled${value === true ? ' checked' : ''}>`;
    case 'relation': return (Array.isArray(value) ? value : [value]).filter(id => title(id)).map(id => { const href = address(`localflow-note://${id}`); return href ? `<a href="${escapeHtml(href)}">${escapeHtml(title(id))}</a>` : escapeHtml(title(id)); }).join(', ');
    case 'url': return /^https?:/i.test(value) ? `<a href="${escapeHtml(value)}">${escapeHtml(value)}</a>` : escapeHtml(text); case 'email': return `<a href="mailto:${escapeHtml(value)}">${escapeHtml(value)}</a>`; case 'phone': return `<a href="tel:${escapeHtml(value)}">${escapeHtml(value)}</a>`;
    case 'files': return (Array.isArray(value) ? value : []).map(file => { const href = safeLink(address(file.url || '')); return href && /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(decodeURIComponentSafe(href)) ? `<a href="${escapeHtml(href)}"><img class="thumb" src="${escapeHtml(href)}" alt="${escapeHtml(file.name)}"></a>` : `<a href="${escapeHtml(href || '')}">${escapeHtml(file.name)}</a>`; }).join(' ');
  }
  return escapeHtml(text).replace(/\n/g, '<br>');
}
/** Open discussions of a page as a section at its end. */
export function commentsHtml(threads = []) {
  const open = threads.filter(thread => !thread.resolved); if (!open.length) return '';
  return `<section class="comments"><h3>Comments</h3>${open.map(thread => `<div class="thread">${thread.quote ? `<blockquote>${escapeHtml(thread.quote)}</blockquote>` : ''}${thread.comments.map(comment => `<p><strong>${escapeHtml(comment.by)}</strong> <small>${escapeHtml(new Date(comment.createdAt).toLocaleString())}</small><br>${escapeHtml(comment.text).replace(/\n/g, '<br>')}</p>`).join('')}</div>`).join('')}</section>`;
}
