// One HTML form for everything that is imported: the elements the page editor understands, and readable Markdown beside it.
import { parseHTML } from 'linkedom';
import { marked } from 'marked';
import { parseDate } from './guess.mjs';
import { notionIcon } from './notion-icons.mjs';

const colors = { gray: '#9b9a97', brown: '#a27763', orange: '#d9730d', yellow: '#cb912f', green: '#448361', blue: '#337ea9', purple: '#9065b0', pink: '#c14c8a', red: '#d44c47' };
const backgrounds = { gray: '#80808030', brown: '#a2776333', orange: '#d9730d33', yellow: '#cb912f33', green: '#44836133', blue: '#337ea933', purple: '#9065b033', pink: '#c14c8a33', red: '#d44c4733', teal: '#33888833' };
const blocks = new Set('p h1 h2 h3 h4 h5 h6 ul ol pre blockquote table hr figure details aside div nav section'.split(' '));
const media = /\.(mp4|mov|webm|m4v|mp3|m4a|wav|ogg|flac|aac)(?:$|[?#])/i, picture = /\.(png|jpe?g|gif|webp|avif|svg|bmp)(?:$|[?#])/i;
const escapeText = value => value.replace(/([\\`*_[\]])/g, '\\$1');
export const escapeHtml = value => String(value ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
export const documentOf = html => parseHTML(/<body|<html/i.test(html) ? html : `<!doctype html><html><head></head><body>${html}</body></html>`).document;

export function htmlToMarkdown(node) {
  if (node.nodeType === 3) return escapeText(node.textContent.replace(/\ufeff/g, ''));
  if (node.nodeType !== 1) return '';
  const tag = node.localName, type = node.getAttribute('data-type'), children = () => [...node.childNodes].map(htmlToMarkdown).join('');
  const wrap = mark => { const text = children(), inner = text.trim(); return inner ? text.replace(inner, () => `${mark}${inner}${mark}`) : text; };
  const container = name => `\n\n<${tag} data-type="${name}"${node.getAttribute('data-icon') ? ` data-icon="${node.getAttribute('data-icon')}"` : ''}${node.getAttribute('data-column-width') ? ` data-column-width="${node.getAttribute('data-column-width')}"` : ''}>\n\n${children().trim()}\n\n</${tag}>\n\n`;
  if (type === 'inline-math') return `$${node.getAttribute('data-latex')}$`;
  if (['bookmark', 'embed', 'page-link'].includes(type)) return `\n\n${children()}\n\n`;
  if (type === 'block-math') return `\n\n$$\n${node.getAttribute('data-latex')}\n$$\n\n`;
  if (type === 'database-embed') return `\n\n[${escapeText(node.getAttribute('data-label') || 'Database')}](localflow-note://${node.getAttribute('data-id')})\n\n`;
  if (/^h[1-6]$/.test(tag)) return `\n\n${'#'.repeat(Number(tag[1]))} ${children().trim().replace(/\n+/g, ' ')}\n\n`;
  if (['strong', 'b'].includes(tag)) return wrap('**');
  if (['em', 'i'].includes(tag)) return wrap('*');
  if (['s', 'del', 'strike'].includes(tag)) return wrap('~~');
  if (tag === 'br') return '\n';
  if (tag === 'hr') return '\n\n---\n\n';
  if (tag === 'a') { const link = `[${children()}](${(node.getAttribute('href') || '').replace(/\)/g, '%29')})`; return type === 'attachment' ? `\n\n${link}\n\n` : link; }
  if (tag === 'img') return `![${escapeText(node.getAttribute('alt') || '')}](${node.getAttribute('src') || ''})`;
  if (tag === 'pre') {
    const text = node.textContent.replace(/\n$/, ''), fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(match => match[0].length + 1)));
    return `\n\n${fence}${node.querySelector('code')?.getAttribute('class')?.match(/language-(\S+)/)?.[1] || ''}\n${text}\n${fence}\n\n`;
  }
  if (tag === 'code') { const text = node.textContent, fence = '`'.repeat(Math.max(1, ...[...text.matchAll(/`+/g)].map(match => match[0].length + 1))); return `${fence}${fence.length > 1 ? ` ${text} ` : text}${fence}`; }
  if (tag === 'blockquote') return `\n\n${children().trim().replace(/^/gm, '> ')}\n\n`;
  if (tag === 'li') {
    const todo = node.getAttribute('data-checked'), list = node.parentElement, start = Number(list?.getAttribute('start')) || 1;
    const prefix = todo !== null ? `- [${todo === 'true' ? 'x' : ' '}]` : list?.localName === 'ol' ? `${[...list.children].indexOf(node) + start}.` : '-';
    return `${prefix} ${children().trim().replace(/\n{3,}/g, '\n\n').replace(/\n\n(?=(?:-|\d+\.) )/g, '\n').replace(/\n(?=.)/g, '\n    ')}\n`;
  }
  if (tag === 'ul' || tag === 'ol') return `\n\n${[...node.children].map(htmlToMarkdown).join('')}\n\n`;
  if (tag === 'table') {
    const rows = [...node.querySelectorAll('tr')].map(row => [...row.children].map(cell => htmlToMarkdown(cell).trim().replace(/\|/g, '\\|').replace(/\n+/g, '<br>'))); if (!rows.length) return '';
    const width = Math.max(...rows.map(row => row.length)); for (const row of rows) while (row.length < width) row.push('');
    return '\n\n' + [rows[0], rows[0].map(() => '---'), ...rows.slice(1)].map(row => `| ${row.join(' | ')} |`).join('\n') + '\n\n';
  }
  if (tag === 'details') { const summary = [...node.children].find(child => child.localName === 'summary'); return `\n\n<details>\n<summary>${summary ? [...summary.childNodes].map(htmlToMarkdown).join('').trim() : ''}</summary>\n\n${[...node.childNodes].filter(child => child !== summary).map(htmlToMarkdown).join('').trim()}\n\n</details>\n\n`; }
  if (tag === 'aside') return container('callout');
  if (type === 'columns' || type === 'column') return container(type);
  if (['p', 'div', 'section', 'figure', 'figcaption', 'article', 'main', 'header', 'footer'].includes(tag)) return `\n\n${children()}\n\n`;
  return children();
}
export const markdownOf = root => { const list = root.nodeType === 9 ? root.body : root; return [...list.childNodes].map(htmlToMarkdown).join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); };

const latexOf = element => element.querySelector('annotation[encoding="application/x-tex"]')?.textContent.trim() || element.getAttribute('data-latex') || '';
const rename = (element, tag, attributes = {}) => {
  const next = element.ownerDocument.createElement(tag);
  for (const { name, value } of [...element.attributes]) if (['style', 'data-type', 'data-block-tone', 'data-checked'].includes(name)) next.setAttribute(name, value);
  for (const [name, value] of Object.entries(attributes)) next.setAttribute(name, value);
  next.append(...element.childNodes); element.replaceWith(next); return next;
};
const toneOf = element => [...element.classList].map(name => name.match(/^(?:block-color|highlight|callout-color)-(\w+?)(_background)?$/)).find(match => match && (colors[match[1]] || match[1] === 'teal'));

/** Cleans an imported page in place. `link` turns an address of the export into one of LocalFlow, or returns ''. */
export function normalizeHtml(root, link, report = { mediaLinks: 0 }) {
  const document = root.ownerDocument || root, all = selector => [...root.querySelectorAll(selector)];
  const box = (type, values, href, text) => { const node = document.createElement('div'), anchor = document.createElement('a'); node.setAttribute('data-type', type); for (const [name, value] of Object.entries(values)) if (value) node.setAttribute(`data-${name}`, value); anchor.setAttribute('href', href); anchor.textContent = text || href; node.append(anchor); return node; };
  const attachment = (href, title, extra = {}) => { const anchor = document.createElement('a'); anchor.setAttribute('data-type', 'attachment'); anchor.setAttribute('href', href); for (const [name, value] of Object.entries(extra)) if (value) anchor.setAttribute(name, value); anchor.textContent = title || href || 'File'; return anchor; };
  // Notion (2025) wraps every block in a <div style="display:contents">, also rows of tables; it has no meaning.
  for (const element of all('div[style*="display:contents"], div[style*="display: contents"]').reverse()) element.replaceWith(...element.childNodes);
  // Google Docs, Keep and other editors write bold, italic, underline and strike only as a style of a <span>.
  for (const element of all('span[style]')) {
    const style = element.getAttribute('style'), weight = style.match(/font-weight:\s*(bold|[6-9]00)/i), marks = [weight && 'strong', /font-style:\s*italic/i.test(style) && 'em', /text-decoration[^;]*underline/i.test(style) && 'u', /text-decoration[^;]*line-through/i.test(style) && 's'].filter(Boolean);
    if (!marks.length || element.closest('pre, code, h1, h2, h3, h4, h5, h6') && marks.length === 1 && marks[0] === 'strong') continue;
    let inner = element; for (const mark of marks) { const node = document.createElement(mark); node.append(...inner.childNodes); inner.append(node); inner = node; }
  }
  // Equations: the source is kept, the drawing is made again by the editor.
  for (const element of all('figure.equation, .notion-text-equation-token')) {
    const latex = latexOf(element); if (!latex) continue;
    const block = element.localName === 'figure', node = document.createElement(block ? 'div' : 'span');
    node.setAttribute('data-type', block ? 'block-math' : 'inline-math'); node.setAttribute('data-latex', latex); element.replaceWith(node);
  }
  for (const element of all('.katex-display, .katex')) { const latex = latexOf(element); if (!latex || !element.isConnected) continue; const node = document.createElement('span'); node.setAttribute('data-type', 'inline-math'); node.setAttribute('data-latex', latex); element.replaceWith(node); }
  for (const element of all('script,style,link,meta,object,form,input,button,noscript,template,svg')) element.remove();
  for (const element of all('nav.table_of_contents')) { const node = document.createElement('div'); node.setAttribute('data-type', 'table-of-contents'); element.replaceWith(node); }
  // Bookmarks, files, video, sound and embeds.
  for (const element of all('a.bookmark')) {
    const title = element.querySelector('.bookmark-title')?.textContent.trim(), href = element.getAttribute('href') || '', card = box('bookmark', { url: href, title: title || href, description: element.querySelector('.bookmark-description')?.textContent.trim(), image: element.querySelector('img.bookmark-image')?.getAttribute('src') }, href, title);
    const figure = element.closest('figure'), caption = figure?.querySelector('figcaption'); (figure || element).replaceWith(card); if (caption?.textContent.trim()) card.after(rename(caption, 'p'));
  }
  for (const element of all('iframe,video,audio,embed')) {
    const href = element.getAttribute('src') || element.querySelector('source')?.getAttribute('src') || ''; if (!href) { element.remove(); continue; }
const frame = element.localName === 'iframe' || element.localName === 'embed', name = element.getAttribute('title') || element.textContent.trim() || decodeURIComponentSafe(href.split('/').at(-1)); element.replaceWith(frame && /^https?:/i.test(href) ? box('embed', { url: href }, href, element.getAttribute('title') || href) : attachment(href, name, { 'data-kind': frame ? 'file' : element.localName })); report.mediaLinks++;
  }
  for (const element of all('figure > .source')) {
    const anchor = element.querySelector('a'), figure = element.parentElement; if (!anchor) { figure.replaceWith(...element.childNodes); continue; }
    const href = anchor.getAttribute('href') || '', caption = figure.querySelector('figcaption'), card = /^https?:/i.test(href) && !media.test(href) && !/\.pdf($|[?#])/i.test(href) ? box('embed', { url: href }, href, anchor.textContent.trim()) : attachment(href, anchor.textContent.trim() || href, { 'data-kind': media.test(href) ? (/\.(mp3|m4a|wav|ogg|flac|aac)/i.test(href) ? 'audio' : 'video') : /\.pdf($|[?#])/i.test(href) ? 'pdf' : 'file' });
    if (caption?.textContent.trim()) card.setAttribute('data-caption', caption.textContent.trim()); figure.replaceWith(card); report.mediaLinks++;
  }
  // Pictures: the link around a picture only repeats its own address.
  for (const element of all('figure.image')) {
    const image = element.querySelector('img'), anchor = element.querySelector('a'), caption = element.querySelector('figcaption'); if (!image) continue;
    const text = caption?.textContent.trim(); if (text) { image.setAttribute('alt', text); image.setAttribute('title', text); image.setAttribute('data-caption', text); }
    const width = parseFloat(image.getAttribute('style')?.match(/width:\s*([\d.]+)px/)?.[1]); if (width) image.setAttribute('width', String(Math.round(width)));
    const href = anchor?.getAttribute('href'); if (href && href !== image.getAttribute('src')) image.setAttribute('data-link', href);
    element.replaceWith(image);
  }
  for (const element of all('figure.link_to_page, figure.link-to-page')) { const anchor = element.querySelector('a'), target = anchor && link(anchor.getAttribute('href') || ''); if (!target?.startsWith('localflow-note://')) { rename(element, 'p'); continue; } anchor.querySelector('.icon')?.remove(); const label = anchor.textContent.trim(); element.replaceWith(box('page-link', { id: target.slice(17).split('#')[0], label }, target, label)); }
  for (const element of all('figure.callout, aside, .callout')) {
    const block = element.localName === 'aside' ? element : rename(element, 'aside', { 'data-type': 'callout', ...(toneOf(element) ? { 'data-block-tone': toneOf(element)[1] } : {}) });
    block.setAttribute('data-type', 'callout');
    const icon = [...block.children].find(child => child.localName === 'div' && child.querySelector(':scope > .icon, :scope > img.icon'));
    if (icon) { const image = icon.querySelector('img.icon'), text = icon.textContent.trim(), src = image?.getAttribute('src') || '', picture = image && (notionIcon(src) || link(src)); if (text) block.setAttribute('data-icon', text); else if (picture) block.setAttribute('data-icon', picture); icon.remove(); }
    // Markdown writes the icon as the first characters of the text.
    const start = block.getAttribute('data-icon') ? null : [...block.childNodes].find(child => child.textContent.trim()), found = start && /^\s*(\p{Extended_Pictographic}[\p{Emoji_Modifier}\ufe0f\u200d\p{Extended_Pictographic}]*)\s*/u.exec(start.textContent), text = found && (function first(node) { return node.nodeType === 3 ? node : [...node.childNodes].map(first).find(Boolean); })(start);
    if (text?.textContent.startsWith(found[0])) { block.setAttribute('data-icon', found[1]); text.textContent = text.textContent.slice(found[0].length); }
    for (const child of [...block.children]) if (child.localName === 'div' && !child.getAttribute('data-type') && !child.classList.contains('column-list')) child.replaceWith(...wrapInline(child));
  }
  // Toggles: Notion wraps each one in a list of its own.
  for (const element of all('ul.toggle')) element.replaceWith(...[...element.children].flatMap(item => [...item.childNodes]));
  for (const element of all('summary')) { const heading = element.querySelector('h1,h2,h3,h4') || (element.style.fontSize && element); if (heading) { const size = heading.localName !== 'summary' ? Number(heading.localName[1]) : { '1.875em': 1, '1.5em': 2, '1.25em': 3 }[element.style.fontSize]; if (size) element.setAttribute('data-heading-level', String(size)); if (heading !== element) heading.replaceWith(...heading.childNodes); } }
  for (const element of all('details')) if (![...element.children].some(child => child.localName === 'summary')) { const summary = document.createElement('summary'); summary.textContent = 'Details'; element.prepend(summary); }
  for (const element of all('.to-do-list')) element.setAttribute('data-type', 'taskList');
  for (const element of all('.to-do-list > li')) {
    const box = element.querySelector('.checkbox'); element.setAttribute('data-type', 'taskItem'); element.setAttribute('data-checked', String(Boolean(box?.classList.contains('checkbox-on')))); box?.remove();
    for (const label of element.querySelectorAll(':scope > .to-do-children-checked, :scope > .to-do-children-unchecked')) label.replaceWith(...label.childNodes);
    const first = element.firstChild; if (first?.nodeType === 3) first.textContent = first.textContent.replace(/^\s+/, '');
  }
  for (const element of all('.collection-content')) {
    if (element.localName !== 'div') continue;
    const heading = element.querySelector('.collection-title'), title = heading?.querySelector('a') || heading, href = [...element.querySelectorAll('a')].map(anchor => anchor.getAttribute('href')).find(value => /\.csv(?:$|[?#])/i.test(value || '')) || heading?.querySelector('a')?.getAttribute('href') || '';
    const target = link(href) || element.getAttribute('data-local-database') || ''; if (!target.startsWith('localflow-note://')) continue;
    const node = document.createElement('div'); node.setAttribute('data-type', 'database-embed'); node.setAttribute('data-id', target.slice(17)); node.setAttribute('data-label', title?.textContent.trim() || 'Database'); element.replaceWith(node);
  }
  for (const element of all('time')) { const text = document.createElement('span'), label = element.textContent.trim(), date = parseDate(label); text.textContent = date ? label.replace(/^@/, '') : label; if (date) { text.setAttribute('data-type', 'mention'); text.setAttribute('data-kind', 'date'); text.setAttribute('data-value', JSON.stringify(date)); } element.replaceWith(text); }
  for (const element of all('.user')) { for (const part of element.querySelectorAll('img,.icon,.user-icon')) part.remove(); element.replaceWith(document.createTextNode(element.textContent.trim())); }
  for (const element of all('*')) {
    const tone = toneOf(element), styles = [];
    if (element.classList.contains('column-list')) element.setAttribute('data-type', 'columns');
    if (element.classList.contains('column')) { element.setAttribute('data-type', 'column'); const width = Number(element.getAttribute('data-notion-column-ratio')) * 100 || parseFloat(element.style.width); if (Number.isFinite(width) && width > 0 && width <= 100) element.setAttribute('data-column-width', String(width)); }
    if (tone) {
      if (blocks.has(element.localName) || element.localName === 'li') { if (tone[2]) element.setAttribute('data-block-tone', tone[1]); else if (colors[tone[1]]) styles.push(`color: ${colors[tone[1]]}`); }
      else styles.push(tone[2] ? `background-color: ${backgrounds[tone[1]]}` : `color: ${colors[tone[1]]}`);
    }
    for (const { name, value } of [...element.attributes]) {
      if (/^on/i.test(name) || ['srcdoc', 'srcset', 'contenteditable'].includes(name)) element.removeAttribute(name);
      if (name === 'style') styles.push(...value.split(';').filter(style => /^\s*(color|background-color|text-align)\s*:\s*[#\w(),.%\s-]+$/i.test(style)));
      if (['href', 'src', 'data-link', 'data-image'].includes(name) && !value.startsWith('localflow-note://')) { const next = link(value); if (next) element.setAttribute(name, next); else element.removeAttribute(name); }
      if (name === 'id' || (name === 'class' && !/language-|\bicon\b/.test(value))) element.removeAttribute(name);
    }
    if (styles.length) element.setAttribute('style', styles.map(style => style.trim()).join('; ')); else element.removeAttribute('style');
    if (element.localName === 'mark') rename(element, 'span');
  }
  // Notion writes every list item as a list of its own; neighbours of one kind belong together.
  for (const element of all('ul,ol')) {
    const before = element.previousSibling?.nodeType === 3 && !element.previousSibling.textContent.trim() ? element.previousSibling.previousSibling : element.previousSibling;
    if (before?.nodeType !== 1 || before.localName !== element.localName || before.getAttribute('data-type') !== element.getAttribute('data-type') || before.getAttribute('data-block-tone') !== element.getAttribute('data-block-tone')) continue;
    if (element.localName === 'ol') { const start = Number(element.getAttribute('start')) || 1; if (start !== (Number(before.getAttribute('start')) || 1) + before.children.length) continue; }
    element.prepend(...before.childNodes); if (before.getAttribute('start')) element.setAttribute('start', before.getAttribute('start')); before.remove();
  }
  for (const element of all('div')) if (!element.getAttribute('data-type') && !element.getAttribute('data-block-id')) element.replaceWith(...(element.closest('li,td,th,p') && !element.querySelector('p,ul,ol,div,table,pre,blockquote,h1,h2,h3') ? element.childNodes : wrapInline(element)));
  for (const element of all('code[class*="language-"]')) element.setAttribute('class', `language-${element.getAttribute('class').match(/language-(\S+)/)[1].toLowerCase()}`);
  // A line that is only a link to an attached file is a file block.
  for (const element of all('p > a[href^="localflow-asset:"]')) if (element.parentElement.textContent.trim() === element.textContent.trim() && !element.querySelector('img')) { const href = element.getAttribute('href'), kind = media.test(href) ? (/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(href) ? 'audio' : 'video') : /\.pdf$/i.test(href) ? 'pdf' : 'file'; element.parentElement.replaceWith(attachment(href, element.textContent.trim(), { 'data-kind': kind })); report.mediaLinks++; }
  for (const element of all('span')) if (!element.attributes.length) element.replaceWith(...element.childNodes);
  for (const element of all('p > img:only-child')) if (!element.classList.contains('icon') && element.parentElement.childNodes.length === 1) element.parentElement.replaceWith(element);
  return root;
}
function wrapInline(element) {
  const document = element.ownerDocument, result = []; let line;
  for (const child of [...element.childNodes]) {
    if (child.nodeType === 1 && blocks.has(child.localName)) { line = null; result.push(child); continue; }
    if (!line) { if (child.nodeType === 3 && !child.textContent.trim()) continue; line = document.createElement('p'); result.push(line); }
    line.append(child);
  }
  return result;
}
export function decodeURIComponentSafe(value) { try { return decodeURIComponent(value); } catch { return value; } }

/** Markdown of other apps, including Notion's callouts (<aside>), toggles (a list item with indented content) and equations. */
export function markdownToHtml(source) {
  const math = [], keep = (latex, block) => { math.push([latex.trim(), block]); return block ? `\n\n@@MATH${math.length - 1}@@\n\n` : `@@MATH${math.length - 1}@@`; };
  const text = source.replace(/\r\n?/g, '\n').split(/(^ *(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ *\2 *$)/m).map((part, index, parts) => {
    if (index % 3 === 1) return part; if (index % 3 === 2) return '';
    return part.replace(/^([ \t]*)\$\$\n?([\s\S]+?)\n?[ \t]*\$\$[ \t]*$/gm, (_, indent, latex) => `${indent}${keep(latex, true).trim()}`)
      .replace(/(^|[^\\$`\w])\$(?=[^\s$])((?:\\.|[^$\n\\])+?)(?<=\S)\$(?![\d$])/g, (full, before, latex) => /[\\^_{}=+*/<>]|^[a-zA-Z]$/.test(latex) ? before + keep(latex, false) : full)
      .replace(/^<aside>[ \t]*\n([\s\S]*?)\n[ \t]*<\/aside>/gm, (_, inner) => `<aside data-type="callout">\n\n${inner.trim()}\n\n</aside>`)
      .replace(/\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]+))?\]\]/g, (_, target, label) => `[${label || target}](wiki:${encodeURIComponent(target.trim())})`);
  }).join('');
  const html = marked.parse(text, { gfm: true, breaks: false, async: false });
  const document = documentOf(html);
  for (const box of [...document.querySelectorAll('li > input[type=checkbox], li > p > input[type=checkbox]')]) { const item = box.closest('li'); item.setAttribute('data-type', 'taskItem'); item.setAttribute('data-checked', String(box.hasAttribute('checked'))); item.parentElement.setAttribute('data-type', 'taskList'); box.remove(); }
  let result = document.body.innerHTML;
  result = result.replace(/(?:<p>)?@@MATH(\d+)@@(?:<\/p>)?/g, (full, index) => { const [latex, block] = math[Number(index)]; return block ? `<div data-type="block-math" data-latex="${escapeHtml(latex)}"></div>` : `${full.startsWith('<p>') ? '<p>' : ''}<span data-type="inline-math" data-latex="${escapeHtml(latex)}"></span>${full.endsWith('</p>') ? '</p>' : ''}`; });
  return result;
}
export { picture };
