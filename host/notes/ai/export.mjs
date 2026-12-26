import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { marked } from 'marked';

const require = createRequire(import.meta.url);
const table = new Uint32Array(256).map((_, index) => { let value = index; for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1; return value >>> 0; });
const crc = buffer => { let value = 0xffffffff; for (const byte of buffer) value = table[(value ^ byte) & 255] ^ (value >>> 8); return (value ^ 0xffffffff) >>> 0; };
export function writeZip(files) {
  const parts = [], directory = []; let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const path = Buffer.from(name), data = Buffer.from(text), packed = deflateRawSync(data), head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(0x5a21, 8); head.writeUInt32LE(crc(data), 10); head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(path.length, 22);
    parts.push(Buffer.from([0x50, 0x4b, 3, 4]), head, path, packed);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(offset, 10); directory.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), head, tail, path])); offset += 30 + path.length + packed.length;
  }
  const index = Buffer.concat(directory), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(directory.length, 8); end.writeUInt16LE(directory.length, 10); end.writeUInt32LE(index.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}
const xml = value => String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = value => String(value ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', office = 'http://schemas.openxmlformats.org/officeDocument/2006', packageUrl = 'http://schemas.openxmlformats.org/package/2006';
const relations = items => `${head}<Relationships xmlns="${packageUrl}/relationships">${items.map(([id, type, target, external]) => `<Relationship Id="${id}" Type="${office}/relationships/${type}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const contentTypes = parts => `${head}<Types xmlns="${packageUrl}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${parts.map(([name, type]) => `<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join('')}</Types>`;
const plain = tokens => (tokens || []).map(token => token.tokens ? plain(token.tokens) : token.type === 'br' ? '\n' : decode(token.text ?? '')).join('');

export function toDocx(title, markdown) {
  const links = [];
  const runs = (tokens, style = '') => (tokens || []).map(token => {
    if (token.type === 'strong') return runs(token.tokens, `${style}<w:b/>`); if (token.type === 'em') return runs(token.tokens, `${style}<w:i/>`); if (token.type === 'del') return runs(token.tokens, `${style}<w:strike/>`);
    if (token.type === 'link' && /^(https?:|mailto:)/.test(token.href)) { links.push(token.href); return `<w:hyperlink r:id="link${links.length}">${runs(token.tokens, `${style}<w:color w:val="1F5FBF"/><w:u w:val="single"/>`)}</w:hyperlink>`; }
    if (token.type === 'br') return '<w:r><w:br/></w:r>';
    if (token.tokens) return runs(token.tokens, style);
    return `<w:r><w:rPr>${style}${token.type === 'codespan' ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>' : ''}</w:rPr>${decode(token.text ?? '').split('\n').map(line => `<w:t xml:space="preserve">${xml(line)}</w:t>`).join('<w:br/>')}</w:r>`;
  }).join('');
  const paragraph = (content, options = '') => `<w:p>${options ? `<w:pPr>${options}</w:pPr>` : ''}${content}</w:p>`;
  const blocks = (tokens, level = 0) => (tokens || []).map(token => {
    if (token.type === 'heading') return paragraph(runs(token.tokens), `<w:pStyle w:val="Heading${Math.min(4, token.depth)}"/>`);
    if (token.type === 'paragraph' || token.type === 'text') return paragraph(runs(token.tokens || [token]));
    if (token.type === 'blockquote') return token.tokens.map(item => paragraph(runs(item.tokens, '<w:i/>'), '<w:ind w:left="480"/>')).join('');
    if (token.type === 'code') return paragraph(runs([{ type: 'codespan', text: token.text }]), '<w:ind w:left="240"/>');
    if (token.type === 'hr') return paragraph('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>');
    if (token.type === 'list') return token.items.map((item, index) => { const inner = item.tokens.filter(value => !['list', 'checkbox'].includes(value.type)), mark = item.task ? item.checked ? '☑' : '☐' : token.ordered ? `${Number(token.start || 1) + index}.` : '•'; return paragraph(`<w:r><w:t xml:space="preserve">${mark}</w:t><w:tab/></w:r>${inner.map(value => runs(value.tokens || [value])).join('<w:r><w:br/></w:r>')}`, `<w:tabs><w:tab w:val="left" w:pos="${(level + 1) * 400}"/></w:tabs><w:ind w:left="${(level + 1) * 400}" w:hanging="400"/>`) + blocks(item.tokens.filter(value => value.type === 'list'), level + 1); }).join('');
    if (token.type === 'table') { const cell = (value, bold) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${paragraph(runs(value.tokens, bold ? '<w:b/>' : ''))}</w:tc>`; return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${token.header.map(() => '<w:gridCol/>').join('')}</w:tblGrid>${[token.header, ...token.rows].map((row, index) => `<w:tr>${row.map(value => cell(value, index === 0)).join('')}</w:tr>`).join('')}</w:tbl>${paragraph('')}`; }
    return '';
  }).join('');
  const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', body = blocks(marked.lexer(markdown));
  const style = (id, name, size, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/>${extra}</w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  return writeZip({
    '[Content_Types].xml': contentTypes([['word/document.xml', 'wordprocessingml.document.main'], ['word/styles.xml', 'wordprocessingml.styles']]),
    '_rels/.rels': relations([['r1', 'officeDocument', 'word/document.xml']]),
    'word/_rels/document.xml.rels': relations([['styles', 'styles', 'styles.xml'], ...links.map((href, index) => [`link${index + 1}`, 'hyperlink', href, true])]),
    'word/styles.xml': `${head}<w:styles xmlns:w="${word}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style('Title', 'Title', 44)}${[36, 30, 26, 23].map((size, index) => style(`Heading${index + 1}`, `heading ${index + 1}`, size, `<w:outlineLvl w:val="${index}"/>`)).join('')}</w:styles>`,
    'word/document.xml': `${head}<w:document xmlns:w="${word}" xmlns:r="${office}/relationships"><w:body>${/^\s*# /.test(markdown) ? '' : paragraph(runs([{ type: 'text', text: xml(title) }]), '<w:pStyle w:val="Title"/>')}${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  });
}
/** The tables of the text, one sheet each; a text without a table becomes one column. */
export function tablesOf(markdown) {
  const tokens = marked.lexer(markdown), tables = []; let heading = '';
  for (const token of tokens) { if (token.type === 'heading') heading = plain(token.tokens); if (token.type === 'table') tables.push({ name: heading, rows: [token.header, ...token.rows].map(row => row.map(cell => plain(cell.tokens))) }); }
  return tables.length ? tables : [{ name: '', rows: markdown.split('\n').map(line => [line]) }];
}
const column = index => { let name = ''; for (let value = index + 1; value; value = Math.floor((value - 1) / 26)) name = String.fromCharCode(65 + (value - 1) % 26) + name; return name; };
export function toXlsx(markdown) {
  const names = new Set(), sheets = tablesOf(markdown).map((sheet, index) => { let name = (sheet.name || `Sheet ${index + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || `Sheet ${index + 1}`; for (let copy = 2; names.has(name.toLowerCase()); copy++) name = `${name.slice(0, 26)} ${copy}`; names.add(name.toLowerCase()); return { ...sheet, name }; });
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  return writeZip({
    '[Content_Types].xml': contentTypes([['xl/workbook.xml', 'spreadsheetml.sheet.main'], ['xl/styles.xml', 'spreadsheetml.styles'], ...sheets.map((_, index) => [`xl/worksheets/sheet${index + 1}.xml`, 'spreadsheetml.worksheet'])]),
    '_rels/.rels': relations([['r1', 'officeDocument', 'xl/workbook.xml']]),
    'xl/_rels/workbook.xml.rels': relations([['styles', 'styles', 'styles.xml'], ...sheets.map((_, index) => [`sheet${index + 1}`, 'worksheet', `worksheets/sheet${index + 1}.xml`])]),
    'xl/workbook.xml': `${head}<workbook xmlns="${main}" xmlns:r="${office}/relationships"><sheets>${sheets.map((sheet, index) => `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="sheet${index + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/styles.xml': `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    // Only plain numbers become numbers; formulas are never written, so a cell cannot run anything.
    ...Object.fromEntries(sheets.map((sheet, index) => [`xl/worksheets/sheet${index + 1}.xml`, `${head}<worksheet xmlns="${main}"><cols><col min="1" max="${Math.max(1, sheet.rows[0]?.length || 1)}" width="22" customWidth="1"/></cols><sheetData>${sheet.rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(value) && r ? `<c r="${column(c)}${r + 1}"><v>${value}</v></c>` : `<c r="${column(c)}${r + 1}" t="inlineStr"${r ? '' : ' s="1"'}><is><t xml:space="preserve">${xml(value)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`])),
  });
}
export const toCsv = markdown => '\ufeff' + tablesOf(markdown)[0].rows.map(row => row.map(value => /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value).join(',')).join('\r\n');

export async function exportAnswer({ directory, native, title = 'Answer', markdown, format }) {
  if (typeof markdown !== 'string' || !markdown.trim()) throw new Error('There is no text to save.');
  if (!['md', 'docx', 'xlsx', 'csv', 'pdf', 'pptx'].includes(format)) throw new Error('Unknown file type.');
  const target = await native('save-dialog', { title: 'Save answer', defaultName: `${String(title).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 100) || 'Answer'}.${format}`, extensions: [format] });
  if (!target) return null;
  if (format === 'pdf') { const html = await require('../pdf.cjs').printableHtml(join(directory, 'notes'), { title, html: marked.parse(markdown, { async: false }) }), request = { html, path: target, landscape: false }; return process.platform === 'darwin' ? require('../pdf-browser.cjs').printPdf(request) : native('print-pdf', request); }
  await writeFile(target, format === 'pptx' ? await (await import('../export/pptx.mjs')).markdownToPptx(title, markdown) : format === 'md' ? markdown : format === 'csv' ? toCsv(markdown) : format === 'docx' ? toDocx(title, markdown) : toXlsx(markdown)); return target;
}
