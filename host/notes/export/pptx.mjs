// A small PowerPoint writer: Markdown becomes slides. Every heading of level 1 or 2 and every rule starts a slide; a
// slide that would run over is continued on the next one. Text, lists, quotes, code, tables and pictures (PNG, JPEG,
// GIF) are written; nothing that can run (macros, links to programs) is ever written. Opens in PowerPoint, Keynote,
// LibreOffice and Google Slides on Windows and macOS.
import { readFile } from 'node:fs/promises';
import { marked } from 'marked';
import { writeZip } from '../ai/export.mjs';

const W = 12192000, H = 6858000, INCH = 914400, LEFT = 0.6 * INCH, TOP = 1.45 * INCH, WIDTH = W - 2 * LEFT, HEIGHT = H - TOP - 0.45 * INCH, LINES = 14, PER_LINE = 88;
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', ct = 'application/vnd.openxmlformats-officedocument.presentationml';
const xml = value => String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = value => String(value ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const relations = items => `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target, external]) => `<Relationship Id="${id}" Type="${type.includes('/') ? type : `${rel}/${type}`}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const IMAGE_TYPES = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif' };

/** Kind and size in pixels of a PNG, JPEG or GIF; null for anything else. */
export function imageInfo(data) {
  if (!Buffer.isBuffer(data) || data.length < 24) return null;
  if (data.readUInt32BE(0) === 0x89504e47) return { type: 'png', width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (data.toString('ascii', 0, 3) === 'GIF') return { type: 'gif', width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  if (data[0] === 0xff && data[1] === 0xd8) for (let at = 2; at + 9 < data.length;) {
    if (data[at] !== 0xff) { at++; continue; } const marker = data[at + 1], length = data.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { type: 'jpeg', width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5) };
    at += 2 + length;
  }
  return null;
}

// Blocks of one slide: { kind: 'text', runs, level, bullet, size, quote, code } | { kind: 'table', rows } | { kind: 'image', data, info, alt }.
const plain = tokens => (tokens || []).map(token => token.tokens ? plain(token.tokens) : token.type === 'br' ? '\n' : decode(token.text ?? '')).join('');
function inline(tokens, style = {}, out = []) {
  for (const token of tokens || []) {
    if (token.type === 'strong') inline(token.tokens, { ...style, bold: true }, out); else if (token.type === 'em') inline(token.tokens, { ...style, italic: true }, out); else if (token.type === 'del') inline(token.tokens, { ...style, strike: true }, out);
    else if (token.type === 'link') inline(token.tokens, { ...style, ...(/^(https?:|mailto:)/i.test(token.href) ? { href: token.href } : {}) }, out);
    else if (token.type === 'codespan') out.push({ text: decode(token.text), ...style, code: true });
    else if (token.type === 'br') out.push({ text: '\n', ...style });
    else if (token.type === 'image') out.push({ text: token.text ? `[${decode(token.text)}]` : '', ...style });
    else if (token.tokens) inline(token.tokens, style, out); else out.push({ text: decode(token.text ?? token.raw ?? ''), ...style });
  }
  return out;
}
const imagesOf = tokens => (tokens || []).flatMap(token => token.type === 'image' ? [token] : imagesOf(token.tokens));
const linesOf = block => block.kind === 'image' ? LINES : block.kind === 'table' ? Math.min(LINES, block.rows.length * 1.15 + 0.5) : block.runs.map(run => run.text).join('').split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length * (block.size || 20) / 20 / PER_LINE)), 0) + 0.15;

/** Markdown to slides. `picture(href)` gives the bytes of a picture or null. */
export async function slidesOf(markdown, { title = '', picture = async () => null, cover = 'auto', subtitle = '' } = {}) {
  const slides = [], tokens = marked.lexer(String(markdown || '')); let current = { title, blocks: [], used: 0 }, part = 1;
  const flush = () => { if (current.blocks.length || current.heading) slides.push(current); };
  const start = heading => { flush(); part = 1; current = { title: heading, blocks: [], used: 0, heading: true }; };
  const add = block => {
    const size = linesOf(block);
    if (current.used && current.used + size > LINES) { flush(); part++; current = { title: current.title ? `${current.title.replace(/ \(\d+\)$/, '')} (${part})` : '', blocks: [], used: 0, heading: true }; }
    if (block.kind === 'table' && block.rows.length > 12) { const [header, ...rows] = block.rows; for (let at = 0; at < rows.length; at += 11) add({ kind: 'table', rows: [header, ...rows.slice(at, at + 11)] }); return; }
    current.blocks.push(block); current.used += size;
  };
  const addImages = async list => { for (const image of list) { const data = await picture(image.href).catch(() => null), info = data && imageInfo(data); if (info && info.width && info.height) add({ kind: 'image', data, info, alt: decode(image.text || '') }); else add({ kind: 'text', runs: [{ text: `[Picture${image.text ? `: ${decode(image.text)}` : ''}]`, italic: true }] }); } };
  const list = async (token, level) => { let number = Number(token.start || 1); for (const item of token.items) { const inner = item.tokens.filter(value => !['list', 'checkbox'].includes(value.type)), runs = inline(inner.flatMap(value => value.type === 'text' && value.tokens ? value.tokens : value.type === 'paragraph' ? value.tokens : [value])); add({ kind: 'text', runs: item.task ? [{ text: item.checked ? '☑ ' : '☐ ' }, ...runs] : runs, level, bullet: item.task ? null : token.ordered ? number++ : '•' }); await addImages(imagesOf(inner)); for (const child of item.tokens.filter(value => value.type === 'list')) await list(child, level + 1); } };
  for (const token of tokens) {
    if (token.type === 'heading' && token.depth <= 2) start(plain(token.tokens));
    else if (token.type === 'heading') add({ kind: 'text', runs: inline(token.tokens, { bold: true }), size: token.depth === 3 ? 22 : 20 });
    else if (token.type === 'hr') start('');
    else if (token.type === 'paragraph' || token.type === 'text') { const runs = inline(token.tokens || [token]); if (runs.some(run => run.text.trim() && !/^\[.*\]$/.test(run.text))) add({ kind: 'text', runs }); await addImages(imagesOf(token.tokens)); }
    else if (token.type === 'list') await list(token, 0);
    else if (token.type === 'blockquote') for (const item of token.tokens) add({ kind: 'text', runs: inline(item.tokens || [item], { italic: true }), quote: true });
    else if (token.type === 'code') for (let lines = token.text.split('\n'), at = 0; at < lines.length; at += 10) add({ kind: 'text', runs: [{ text: lines.slice(at, at + 10).join('\n'), code: true }], size: 14 });
    else if (token.type === 'table') add({ kind: 'table', rows: [token.header, ...token.rows].map(row => row.map(cell => plain(cell.tokens))) });
    else if (token.type === 'html') { const text = decode(token.text.replace(/<[^>]+>/g, '')).trim(); if (text) add({ kind: 'text', runs: [{ text }] }); }
  }
  flush();
  const titled = slides.filter(slide => slide.heading).length;
  if (cover === true || (cover === 'auto' && titled > 1 && slides[0]?.heading)) slides.unshift({ title, cover: true, subtitle, blocks: [] });
  for (const slide of slides) if (!slide.title && !slide.cover && slides[0] === slide) slide.title = title;
  return slides.length ? slides : [{ title, cover: true, subtitle, blocks: [] }];
}

// One slide as XML. `link(href)` and `media(block)` give relationship ids.
function slideXml(slide, { link, media }) {
  let id = 1; const shapes = [];
  const run = item => `<a:r><a:rPr lang="en-US" dirty="0"${item.size ? ` sz="${item.size * 100}"` : ''}${item.bold ? ' b="1"' : ''}${item.italic ? ' i="1"' : ''}${item.strike ? ' strike="sngStrike"' : ''}${item.href ? ' u="sng"' : ''}>${item.color ? `<a:solidFill><a:schemeClr val="${item.color}"/></a:solidFill>` : item.href ? '<a:solidFill><a:schemeClr val="hlink"/></a:solidFill>' : ''}${item.code ? '<a:latin typeface="Courier New"/><a:cs typeface="Courier New"/>' : ''}${item.href ? `<a:hlinkClick r:id="${link(item.href)}"/>` : ''}</a:rPr><a:t>${xml(item.text)}</a:t></a:r>`;
  const runs = (list, extra = {}) => list.flatMap(item => item.text.split('\n').map((text, index) => [index ? '<a:br><a:rPr lang="en-US"/></a:br>' : '', text ? run({ ...item, ...extra, text }) : ''])).flat().join('');
  const box = (x, y, cx, cy, paragraphs, { anchor = 't', name = 'Text', fit = true } = {}) => shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${++id}" name="${name} ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.round(cx)}" cy="${Math.round(cy)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}">${fit ? '<a:normAutofit/>' : '<a:noAutofit/>'}</a:bodyPr><a:lstStyle/>${paragraphs || '<a:p><a:endParaRPr lang="en-US"/></a:p>'}</p:txBody></p:sp>`);
  if (slide.cover) {
    box(LEFT, H * 0.34, WIDTH, 1.4 * INCH, `<a:p><a:pPr algn="l"/>${runs([{ text: slide.title || 'Untitled', bold: true, size: 44 }])}</a:p>`, { anchor: 'b', name: 'Title' });
    if (slide.subtitle) box(LEFT, H * 0.34 + 1.55 * INCH, WIDTH, 0.8 * INCH, `<a:p>${runs([{ text: slide.subtitle, size: 20, color: 'tx2' }])}</a:p>`, { name: 'Subtitle' });
  } else if (slide.title) box(LEFT, 0.45 * INCH, WIDTH, 0.85 * INCH, `<a:p>${runs([{ text: slide.title, bold: true, size: 32 }])}</a:p>`, { anchor: 'b', name: 'Title' });
  const top = slide.title || slide.cover ? TOP : 0.6 * INCH, room = H - top - 0.45 * INCH, texts = [];
  const flushText = (y, height) => { if (texts.length) box(LEFT, y, WIDTH, height, texts.splice(0).join(''), { name: 'Body' }); };
  // Text, tables and pictures stand below each other; each takes the share of the height its lines need.
  const total = slide.blocks.reduce((sum, block) => sum + linesOf(block), 0) || 1; let y = top, textStart = top, textLines = 0;
  const heightOf = lines => room * Math.min(1, lines / Math.max(total, LINES * 0.8));
  for (const block of slide.blocks) {
    const lines = linesOf(block);
    if (block.kind === 'text') {
      const size = block.size || 20, indent = 342900 * (block.level || 0), bullet = block.bullet === undefined || block.bullet === null ? '<a:buNone/>' : typeof block.bullet === 'number' ? `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod" startAt="${block.bullet}"/>` : '<a:buFont typeface="Arial"/><a:buChar char="•"/>';
      const pPr = `<a:pPr marL="${block.bullet === undefined || block.bullet === null ? indent + (block.quote ? 228600 : 0) : indent + 342900}" indent="${block.bullet === undefined || block.bullet === null ? 0 : -342900}"><a:spcBef><a:spcPts val="${block.code ? 0 : 400}"/></a:spcBef>${block.quote ? '' : ''}${bullet}</a:pPr>`;
      texts.push(`<a:p>${pPr}${runs(block.runs, { size, ...(block.quote ? { color: 'tx2' } : {}) })}</a:p>`); textLines += lines; continue;
    }
    if (texts.length) { const height = heightOf(textLines); flushText(textStart, height); y = textStart + height; }
    if (block.kind === 'table') {
      const columns = Math.max(1, ...block.rows.map(row => row.length)), width = Math.floor(WIDTH / columns), rowHeight = 0.38 * INCH, size = columns > 6 ? 1000 : columns > 4 ? 1200 : 1400;
      const cell = (text, header) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${size}"${header ? ' b="1"' : ''} dirty="0"/><a:t>${xml(text)}</a:t></a:r></a:p></a:txBody><a:tcPr marL="68580" marR="68580" marT="45720" marB="45720">${['lnL', 'lnR', 'lnT', 'lnB'].map(side => `<a:${side} w="6350"><a:solidFill><a:schemeClr val="bg2"><a:lumMod val="75000"/></a:schemeClr></a:solidFill></a:${side}>`).join('')}${header ? '<a:solidFill><a:schemeClr val="bg2"/></a:solidFill>' : '<a:noFill/>'}</a:tcPr></a:tc>`;
      shapes.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${++id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${LEFT}" y="${Math.round(y)}"/><a:ext cx="${width * columns}" cy="${Math.round(rowHeight * block.rows.length)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${Array.from({ length: columns }, () => `<a:gridCol w="${width}"/>`).join('')}</a:tblGrid>${block.rows.map((row, index) => `<a:tr h="${rowHeight}">${Array.from({ length: columns }, (_, column) => cell(row[column] ?? '', index === 0)).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
      y += Math.max(heightOf(lines), rowHeight * block.rows.length + 0.15 * INCH);
    } else {
      const space = Math.max(room * 0.35, H - 0.45 * INCH - y), scale = Math.min(WIDTH / block.info.width, space / block.info.height, (INCH / 96) * 2), cx = block.info.width * scale, cy = block.info.height * scale;
      shapes.push(`<p:pic><p:nvPicPr><p:cNvPr id="${++id}" name="Picture ${id}" descr="${xml(block.alt)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${media(block)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round(LEFT + (WIDTH - cx) / 2)}" y="${Math.round(y)}"/><a:ext cx="${Math.round(cx)}" cy="${Math.round(cy)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
      y += cy + 0.15 * INCH;
    }
    textStart = y; textLines = 0;
  }
  flushText(textStart, Math.max(0.5 * INCH, H - 0.45 * INCH - textStart));
  return `${head}<p:sld ${ns}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

const group = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
const theme = `${head}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="LocalFlow"><a:themeElements><a:clrScheme name="LocalFlow"><a:dk1><a:srgbClr val="24221F"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="6D6A65"/></a:dk2><a:lt2><a:srgbClr val="F2F1EE"/></a:lt2>${['3D6B57', '5B7FA6', 'B07A3B', '8E5B8C', 'A34F4F', '6B8E3D'].map((color, index) => `<a:accent${index + 1}><a:srgbClr val="${color}"/></a:accent${index + 1}>`).join('')}<a:hlink><a:srgbClr val="2F6FA8"/></a:hlink><a:folHlink><a:srgbClr val="7A5B9A"/></a:folHlink></a:clrScheme><a:fontScheme name="LocalFlow"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="LocalFlow"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="6350">${fill}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

/** The finished file. */
export function toPptx(slides, { title = '' } = {}) {
  const files = {}, media = [], types = [];
  slides.forEach((slide, index) => {
    const own = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']], links = new Map(), pictures = new Map();
    const body = slideXml(slide, {
      link: href => { if (!links.has(href)) { links.set(href, `rId${own.length + 1}`); own.push([links.get(href), 'hyperlink', href, true]); } return links.get(href); },
      media: block => { if (!pictures.has(block.data)) { const name = `image${media.length + 1}.${block.info.type === 'jpeg' ? 'jpeg' : block.info.type}`; media.push([name, block.data]); pictures.set(block.data, `rId${own.length + 1}`); own.push([pictures.get(block.data), 'image', `../media/${name}`]); } return pictures.get(block.data); },
    });
    files[`ppt/slides/slide${index + 1}.xml`] = body; files[`ppt/slides/_rels/slide${index + 1}.xml.rels`] = relations(own); types.push([`/ppt/slides/slide${index + 1}.xml`, `${ct}.slide+xml`]);
  });
  for (const [name, data] of media) files[`ppt/media/${name}`] = data;
  const used = [...new Set(media.map(([name]) => name.split('.').pop()))];
  return writeZip({
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${used.map(type => `<Default Extension="${type}" ContentType="${IMAGE_TYPES[type]}"/>`).join('')}${[['/ppt/presentation.xml', `${ct}.presentation.main+xml`], ['/ppt/presProps.xml', `${ct}.presProps+xml`], ['/ppt/viewProps.xml', `${ct}.viewProps+xml`], ['/ppt/tableStyles.xml', `${ct}.tableStyles+xml`], ['/ppt/slideMasters/slideMaster1.xml', `${ct}.slideMaster+xml`], ['/ppt/slideLayouts/slideLayout1.xml', `${ct}.slideLayout+xml`], ['/ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml'], ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'], ['/docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml'], ...types].map(([name, type]) => `<Override PartName="${name}" ContentType="${type}"/>`).join('')}</Types>`,
    '_rels/.rels': relations([['rId1', 'officeDocument', 'ppt/presentation.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'], ['rId3', 'extended-properties', 'docProps/app.xml']]),
    'docProps/core.xml': `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>`,
    'docProps/app.xml': `${head}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>LocalFlow</Application><Slides>${slides.length}</Slides></Properties>`,
    'ppt/presentation.xml': `${head}<p:presentation ${ns} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 10}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:defaultTextStyle></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': relations([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'theme', 'theme/theme1.xml'], ['rId3', 'presProps', 'presProps.xml'], ['rId4', 'viewProps', 'viewProps.xml'], ['rId5', 'tableStyles', 'tableStyles.xml'], ...slides.map((_, index) => [`rId${index + 10}`, 'slide', `slides/slide${index + 1}.xml`])]),
    'ppt/presProps.xml': `${head}<p:presentationPr ${ns}/>`,
    'ppt/viewProps.xml': `${head}<p:viewPr ${ns}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`,
    'ppt/tableStyles.xml': `${head}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
    'ppt/theme/theme1.xml': theme,
    'ppt/slideMasters/slideMaster1.xml': `${head}<p:sldMaster ${ns}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${group}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="3200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2000"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': relations([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': `${head}<p:sldLayout ${ns} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${group}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': relations([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    ...files,
  });
}

/** Markdown straight to a file's bytes, for answers of the notes chat. */
export async function markdownToPptx(title, markdown, options = {}) { return toPptx(await slidesOf(markdown, { title, ...options }), { title }); }

/** Pages as slides: each page starts with its title, its blocks follow; a database becomes table slides. */
export async function exportSlides({ notes, root, target, options = {}, progress = () => {}, cancelled = () => false }) {
  const { flatten } = await import('./export-job.mjs'), { pageMarkdown, cellText, emojiOf } = await import('./render.mjs'), { resolveAsset } = (await import('../asset-path.cjs')).default;
  const tree = await notes.call('exportTree', { ids: options.ids, subpages: options.subpages !== false }), items = flatten(tree), titles = new Map(items.map(item => [item.id, item.label])), title = id => titles.get(id);
  if (items.length > 500) throw new Error('A presentation may hold at most 500 pages of LocalFlow. Export fewer pages.');
  const picture = async href => options.files === false ? null : /^localflow-asset:\/\//.test(href) ? readFile(resolveAsset(root, href)) : null;
  const slides = [], rows = new Map(); (function visit(list, parent) { for (const item of list) { if (parent?.kind === 'database') rows.set(item.id, parent.id); visit(item.children || [], item); } })(tree, null);
  const data = new Map(), database = async id => { if (!data.has(id)) data.set(id, await notes.call('exportDatabase', { id })); return data.get(id); };
  let done = 0;
  for (const item of items) {
    if (cancelled()) throw Object.assign(new Error('The export was cancelled.'), { cancelled: true }); progress({ phase: 'Writing slides', done: done++, total: items.length, label: item.label });
    const label = [emojiOf(item.presentation), item.label || 'Untitled'].filter(Boolean).join(' ');
    if (item.kind === 'folder') { slides.push({ title: label, cover: true, blocks: [] }); continue; }
    if (item.kind === 'database') {
      const value = await database(item.id), properties = value.properties.slice(0, 6), table = [properties.map(property => property.name), ...value.rows.slice(0, 220).map(row => properties.map(property => cellText(row.values[property.id], property, title).slice(0, 120)))];
      const parts = await slidesOf(`${value.description || ''}`, { title: label, cover: false }); parts[0].blocks.push({ kind: 'table', rows: table.slice(0, 12) }); slides.push(...parts);
      for (let at = 12; at < table.length; at += 11) slides.push({ title: `${label} (${Math.ceil(at / 11) + 1})`, blocks: [{ kind: 'table', rows: [table[0], ...table.slice(at, at + 11)] }] });
      if (value.rows.length > 220) slides.push({ title: label, blocks: [{ kind: 'text', runs: [{ text: `${value.rows.length - 220} more rows are in LocalFlow.`, italic: true }] }] });
      continue;
    }
    const note = await notes.read(item.id), owner = rows.get(item.id), row = owner && (await database(owner)).rows.find(entry => entry.pageId === item.id);
    const fields = row ? data.get(owner).properties.filter(property => property.type !== 'title').map(property => [property.name, cellText(row.values[property.id], property, title)]).filter(([, text]) => text) : [];
    const body = pageMarkdown(note, { title, address: value => value.startsWith('localflow-note://') ? '' : value });
    if (row && !body.trim()) continue; // A row without text of its own is already a line of its table.
    const markdown = `${fields.map(([name, text]) => `- **${name}:** ${text.replace(/\n/g, ' ')}`).join('\n')}\n\n${body}`;
    slides.push(...await slidesOf(markdown, { title: label, picture, cover: 'auto', subtitle: item.updatedAt ? new Date(item.updatedAt).toISOString().slice(0, 10) : '' }));
  }
  progress({ phase: 'Finishing', done: items.length, total: items.length });
  const { writeFile } = await import('node:fs/promises'), bytes = toPptx(slides, { title: items[0]?.label || 'LocalFlow' }); await writeFile(target, bytes);
  return { path: target, pages: items.length, slides: slides.length, bytes: bytes.length, warnings: [] };
}
