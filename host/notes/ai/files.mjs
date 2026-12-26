import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { openZip } from '../zip.mjs';
import { readExcel, readOpenSheet } from '../import/office.mjs';

const images = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const texts = new Set(['.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.yaml', '.yml', '.log', '.srt', '.vtt', '.ics', '.js', '.ts', '.tsx', '.py', '.rs', '.java', '.c', '.cpp', '.cs', '.go', '.sql', '.css', '.tex', '.rtf']);
const office = new Set(['.docx', '.pptx', '.xlsx', '.ods']);
export const FILE_TYPES = ['pdf', 'zip', ...[...office].map(type => type.slice(1)), ...Object.keys(images), ...texts].map(type => type.replace('.', ''));
const LIMIT = 40_000_000, TEXT_LIMIT = 150_000;
const decode = value => value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16))).replace(/&amp;/g, '&');

const order = (a, b) => Number(a.match(/(\d+)\.xml$/)?.[1]) - Number(b.match(/(\d+)\.xml$/)?.[1]);
const quote = value => /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
function officeText(data, type) {
  if (['.xlsx', '.ods'].includes(type)) return (type === '.xlsx' ? readExcel(data) : readOpenSheet(data)).map(sheet => `## ${sheet.name}\n${sheet.rows.map(row => row.map(value => quote(String(value ?? ''))).join(',')).join('\n')}`).join('\n\n');
  const zip = openZip(data);
  try {
    const xml = name => { const entry = zip.entries.find(item => item.name === name); return entry ? zip.read(entry).toString('utf8') : ''; };
    if (type === '.docx') return decode(xml('word/document.xml').replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>\s*<\/w:tc>/g, ' | ').replace(/(?: \| )?<\/w:tr>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
    return zip.entries.map(entry => entry.name).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort(order).map((name, index) => `## Slide ${index + 1}\n${decode(xml(name).replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{2,}/g, '\n').trim()}`).join('\n\n');
  } finally { zip.close(); }
}
async function pdfText(data, name) {
  const { extractText, getDocumentProxy } = await import('unpdf');
  let pages; try { ({ text: pages } = await extractText(await getDocumentProxy(new Uint8Array(data)), { mergePages: false })); }
  catch (error) { throw new Error(/password/i.test(error.message) ? `“${name}” is protected with a password.` : `“${name}” could not be read: ${error.message}`); }
  const text = pages.map((page, index) => page.trim() && `[Page ${index + 1}]\n${page.trim()}`).filter(Boolean).join('\n\n');
  if (!text) throw new Error(`“${name}” has no text: its pages are pictures. Attach them as images instead.`); return text;
}

export async function readAttachment(file) {
  const type = extname(file).toLowerCase(), name = basename(file), info = await stat(file);
  if (!info.isFile() || info.size > LIMIT) throw new Error(`“${name}” is larger than 40 MB.`);
  const buffer = await readFile(file);
  if (images[type]) { if (buffer.length > 15_000_000) throw new Error(`“${name}” is larger than 15 MB.`); return { name, kind: 'image', url: `data:${images[type]};base64,${buffer.toString('base64')}` }; }
  let text;
  if (type === '.pdf') text = await pdfText(buffer, name);
  else if (office.has(type)) text = officeText(buffer, type);
  else if (type === '.zip') {
    const zip = openZip(buffer), parts = []; let length = 0;
    try { for (const entry of zip.entries) { const kind = extname(entry.name).toLowerCase(); if (length > TEXT_LIMIT) break; const part = texts.has(kind) ? zip.read(entry).toString('utf8') : office.has(kind) ? officeText(zip.read(entry), kind) : ''; parts.push(part ? `# ${entry.name}\n${part}` : `# ${entry.name} (not read)`); length += part.length; } }
    finally { zip.close(); }
    text = parts.join('\n\n');
  } else { if (!texts.has(type) && buffer.subarray(0, 4000).includes(0)) throw new Error(`“${name}” is not a file type the chat can read.`); text = buffer.toString('utf8'); }
  if (!text.trim()) throw new Error(`“${name}” has no readable text.`);
  return { name, kind: 'text', text: text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT)}\n[… cut after ${TEXT_LIMIT} characters]` : text };
}
