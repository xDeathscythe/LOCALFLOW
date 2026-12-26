// Word, Excel, OpenDocument sheets and EPUB: ZIP files with XML inside. Text, structure, pictures and links are read;
// page layout, macros and drawings are not.
import { openZip } from '../zip.mjs';
import { child, children, find, findAll, parseXml, textOf } from './xml.mjs';
import { escapeHtml } from './html.mjs';

const archive = data => { const zip = openZip(data), entries = new Map(zip.entries.map(entry => [entry.name, entry])); return { names: [...entries.keys()], bytes: name => entries.has(name) ? zip.read(entries.get(name)) : null, xml: name => entries.has(name) ? parseXml(zip.read(entries.get(name)).toString('utf8')) : null }; };
const join = (folder, value) => { const parts = value.startsWith('/') ? [] : folder.split('/').filter(Boolean); for (const part of value.split('/')) if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part); return parts.join('/'); };
const relations = (zip, name) => new Map(children(find(zip.xml(name), 'Relationships'), 'Relationship').map(item => [item.attrs.Id, item.attrs]));

/** { title, html, files: [{name,data}], warnings }. `file(name, data)` stores a picture and returns its address. */
export function readWord(data, file) {
  const zip = archive(data), body = find(zip.xml('word/document.xml'), 'w:body'); if (!body) throw new Error('This Word file has no text.');
  const links = relations(zip, 'word/_rels/document.xml.rels'), styles = new Map(findAll(zip.xml('word/styles.xml'), 'w:style').map(style => [style.attrs['w:styleId'], { name: child(style, 'w:name')?.attrs['w:val'] || '', based: child(style, 'w:basedOn')?.attrs['w:val'] }]));
  const numbering = zip.xml('word/numbering.xml'), formats = new Map(findAll(numbering, 'w:abstractNum').map(item => [item.attrs['w:abstractNumId'], new Map(children(item, 'w:lvl').map(level => [level.attrs['w:ilvl'], child(level, 'w:numFmt')?.attrs['w:val']]))])), numbers = new Map(findAll(numbering, 'w:num').map(item => [item.attrs['w:numId'], formats.get(child(item, 'w:abstractNumId')?.attrs['w:val'])]));
  const heading = id => { for (let depth = 0; id && depth < 10; depth++) { const style = styles.get(id), match = (style?.name || id).match(/^heading\s*(\d)/i); if (match) return Number(match[1]); if (/^title$/i.test(style?.name || '')) return 'title'; id = style?.based; } return 0; };
  const comments = new Map(findAll(zip.xml('word/comments.xml'), 'w:comment').map(item => [item.attrs['w:id'], { author: item.attrs['w:author'], text: textOf(item).trim() }])), notes = new Map(findAll(zip.xml('word/footnotes.xml'), 'w:footnote').map(item => [item.attrs['w:id'], textOf(item).trim()])), used = [], remarks = [];
  let title = '';
  const run = node => {
    const style = child(node, 'w:rPr'), on = name => { const item = child(style, name); return item && !['0', 'false', 'none'].includes(item.attrs['w:val']); };
    let text = ''; for (const item of node.children || []) {
      if (item.name === 'w:t') text += escapeHtml(textOf(item)); else if (item.name === 'w:tab') text += '\u2003'; else if (item.name === 'w:br' || item.name === 'w:cr') text += '<br>'; else if (item.name === 'w:noBreakHyphen') text += '\u2011';
      else if (item.name === 'w:footnoteReference') { used.push(item.attrs['w:id']); text += ` [${used.length}]`; } else if (item.name === 'w:commentReference') { const comment = comments.get(item.attrs['w:id']); if (comment) remarks.push(comment); }
      else if (item.name === 'w:drawing' || item.name === 'w:pict' || item.name === 'mc:AlternateContent') { const id = find(item, 'a:blip')?.attrs['r:embed'] || find(item, 'v:imagedata')?.attrs['r:id'], target = links.get(id)?.Target, name = target && join('word', target), bytes = name && zip.bytes(name); if (bytes) text += `<img src="${file(name.split('/').at(-1), bytes)}" alt="${escapeHtml(find(item, 'wp:docPr')?.attrs.descr || '')}">`; }
    }
    if (!text) return ''; const plain = text.replace(/<img[^>]*>/g, ''); if (!plain) return text;
    if (/mono|consolas|courier/i.test(child(style, 'w:rFonts')?.attrs['w:ascii'] || '')) text = `<code>${text}</code>`; if (on('w:b')) text = `<strong>${text}</strong>`; if (on('w:i')) text = `<em>${text}</em>`; if (on('w:strike')) text = `<del>${text}</del>`; if (on('w:u') && !on('w:color')) text = `<u>${text}</u>`;
    const color = child(style, 'w:color')?.attrs['w:val']; if (/^[\da-f]{6}$/i.test(color || '') && !/^(000000|auto)$/i.test(color)) text = `<span style="color: #${color}">${text}</span>`; return text;
  };
  const inline = node => (node.children || []).map(item => {
    if (item.name === 'w:r') return run(item); if (item.name === 'w:hyperlink') { const href = links.get(item.attrs['r:id'])?.Target; return href ? `<a href="${escapeHtml(href)}">${inline(item)}</a>` : inline(item); }
    if (['w:ins', 'w:smartTag', 'w:sdt', 'w:sdtContent', 'w:fldSimple'].includes(item.name)) return inline(item); if (item.name === 'm:oMath' || item.name === 'm:oMathPara') return `<span data-type="inline-math" data-latex="${escapeHtml(findAll(item, 'm:t').map(textOf).join(''))}"></span>`; return '';
  }).join('');
  const blocks = nodes => {
    let html = ''; const open = [], close = level => { while (open.length > level) html += `</li></${open.pop()}>`; };
    for (const node of nodes) {
      if (node.name === 'w:sdt') { close(0); html += blocks(child(node, 'w:sdtContent')?.children || []); continue; }
      if (node.name === 'w:tbl') { close(0); html += `<table><tbody>${children(node, 'w:tr').map((row, at) => `<tr>${children(row, 'w:tc').map(cell => { const span = child(child(cell, 'w:tcPr'), 'w:gridSpan')?.attrs['w:val']; const tag = at ? 'td' : 'th'; return `<${tag}${span ? ` colspan="${Number(span)}"` : ''}>${blocks(cell.children)}</${tag}>`; }).join('')}</tr>`).join('')}</tbody></table>`; continue; }
      if (node.name !== 'w:p') continue;
      const style = child(node, 'w:pPr'), id = child(style, 'w:pStyle')?.attrs['w:val'], level = heading(id) || Number(child(style, 'w:outlineLvl')?.attrs['w:val'] ?? -1) + 1, list = child(style, 'w:numPr'), number = child(list, 'w:numId')?.attrs['w:val'], text = inline(node);
      if (level === 'title') { close(0); if (!title) title = textOf(node).trim(); else html += `<h1>${text}</h1>`; continue; }
      if (level) { close(0); html += `<h${Math.min(6, level)}>${text}</h${Math.min(6, level)}>`; continue; }
      const kind = number && number !== '0' || /^list ?(bullet|number)/i.test(styles.get(id)?.name || '');
      if (kind) {
        const depth = Number(child(list, 'w:ilvl')?.attrs['w:val'] || 0), format = numbers.get(number)?.get(String(depth)), tag = format ? (format === 'bullet' ? 'ul' : 'ol') : /number/i.test(styles.get(id)?.name || '') ? 'ol' : 'ul';
        if (open.length > depth) { close(depth + 1); if (open.at(-1) !== tag) { close(depth); html += `<${tag}><li>`; open.push(tag); } else html += '</li><li>'; } else while (open.length <= depth) { html += `<${tag}><li>`; open.push(tag); }
        html += text; continue;
      }
      close(0); if (/quote/i.test(styles.get(id)?.name || '')) html += `<blockquote><p>${text}</p></blockquote>`; else if (text || !html.endsWith('<p></p>')) html += `<p>${text}</p>`;
    }
    close(0); return html;
  };
  let html = blocks(body.children); if (used.length) html += `<hr><ol>${used.map(id => `<li>${escapeHtml(notes.get(id) || '')}</li>`).join('')}</ol>`;
  return { title: title || textOf(child(find(zip.xml('docProps/core.xml'), 'cp:coreProperties'), 'dc:title')).trim(), html, comments: remarks };
}

const column = reference => [...reference.replace(/\d+$/, '')].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
const serial = (value, old) => { const date = new Date(Math.round((Number(value) + (old ? 1462 : 0) - 25569) * 86400) * 1000); return Number.isNaN(date.getTime()) ? String(value) : Number(value) % 1 ? date.toISOString().slice(0, 16).replace('T', ' ') : date.toISOString().slice(0, 10); };
/** Sheets as [{ name, rows: string[][] }]. */
export function readExcel(data) {
  const zip = archive(data), book = zip.xml('xl/workbook.xml'); if (!book) throw new Error('Only .xlsx and .ods sheets can be read. Save the older .xls file as .xlsx first.');
  const links = relations(zip, 'xl/_rels/workbook.xml.rels'), shared = children(find(zip.xml('xl/sharedStrings.xml'), 'sst'), 'si').map(item => findAll(item, 't').map(textOf).join('')), old = ['1', 'true'].includes(find(book, 'workbookPr')?.attrs.date1904);
  const styles = zip.xml('xl/styles.xml'), custom = new Map(findAll(styles, 'numFmt').map(item => [item.attrs.numFmtId, item.attrs.formatCode])), formats = children(find(styles, 'cellXfs'), 'xf').map(item => { const id = Number(item.attrs.numFmtId), code = custom.get(item.attrs.numFmtId)?.replace(/"[^"]*"|\[[^\]]*\]/g, ''); return { date: (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || Boolean(code && /[ymdh]/i.test(code)), percent: id === 9 || id === 10 || Boolean(code?.includes('%')) }; });
  return findAll(book, 'sheet').map(sheet => {
    const rows = []; for (const row of findAll(zip.xml(join('xl', links.get(sheet.attrs['r:id'])?.Target || '')), 'row')) {
      const cells = []; children(row, 'c').forEach((cell, at) => {
        const raw = textOf(child(cell, 'v')), type = cell.attrs.t, format = formats[Number(cell.attrs.s)] || {};
        cells[cell.attrs.r ? column(cell.attrs.r) : at] = type === 's' ? shared[Number(raw)] ?? '' : type === 'inlineStr' ? findAll(cell, 't').map(textOf).join('') : type === 'b' ? (raw === '1' ? 'Yes' : 'No') : raw === '' ? '' : type === 'str' || type === 'e' ? raw : format.date ? serial(raw, old) : format.percent ? `${Number((Number(raw) * 100).toPrecision(12))}%` : String(Number(raw));
      });
      rows[row.attrs.r ? Number(row.attrs.r) - 1 : rows.length] = Array.from(cells, value => value ?? '');
    }
    return { name: sheet.attrs.name, rows: Array.from(rows, row => row || []) };
  });
}
export function readOpenSheet(data) {
  return findAll(archive(data).xml('content.xml'), 'table:table').map(table => {
    const rows = []; for (const row of findAll(table, 'table:table-row')) {
      const cells = []; for (const cell of row.children.filter(item => /^table:(covered-)?table-cell$/.test(item.name))) {
        const a = cell.attrs, type = a['office:value-type'], text = children(cell, 'text:p').map(textOf).join('\n'), value = type === 'date' ? a['office:date-value'].replace('T', ' ').slice(0, 16) : type === 'boolean' ? (a['office:boolean-value'] === 'true' ? 'Yes' : 'No') : type === 'float' ? a['office:value'] : type === 'percentage' ? `${Number((Number(a['office:value']) * 100).toPrecision(12))}%` : text;
        const repeat = Number(a['table:number-columns-repeated']) || 1; if (repeat < 1000 || value) for (let at = 0; at < Math.min(repeat, 1000); at++) cells.push(value);
      }
      while (cells.length && !cells.at(-1)) cells.pop(); const repeat = Number(row.attrs['table:number-rows-repeated']) || 1; if (cells.length || repeat < 1000) for (let at = 0; at < Math.min(repeat, 1000); at++) rows.push(cells);
    }
    while (rows.length && !rows.at(-1).length) rows.pop(); return { name: table.attrs['table:name'], rows };
  });
}
/** { title, chapters: [{ name, title, html }], bytes(name) } in reading order. */
export function readBook(data) {
  const zip = archive(data), path = find(zip.xml('META-INF/container.xml'), 'rootfile')?.attrs['full-path'], book = path && zip.xml(path); if (!book) throw new Error('This EPUB file is damaged.');
  const folder = path.split('/').slice(0, -1).join('/'), items = new Map(findAll(book, 'item').map(item => [item.attrs.id, join(folder, decodeURIComponent(item.attrs.href))]));
  return { title: textOf(find(book, 'dc:title')).trim(), chapters: findAll(book, 'itemref').map(item => items.get(item.attrs.idref)).filter(name => zip.names.includes(name)).map(name => ({ name, html: zip.bytes(name).toString('utf8') })), resolve: (from, value) => { const name = join(from.split('/').slice(0, -1).join('/'), decodeURIComponent(value.split('#')[0])); return zip.names.includes(name) ? { name, bytes: () => zip.bytes(name) } : null; } };
}
