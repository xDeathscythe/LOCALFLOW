import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { pdfText } from './pdf-text.mjs';

const images = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const texts = new Set(['.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.yaml', '.yml', '.log', '.srt', '.vtt', '.ics', '.js', '.ts', '.tsx', '.py', '.rs', '.java', '.c', '.cpp', '.cs', '.go', '.sql', '.css', '.tex', '.rtf']);
export const FILE_TYPES = ['pdf', 'docx', 'pptx', 'xlsx', 'zip', ...Object.keys(images), ...texts].map(type => type.replace('.', ''));
const LIMIT = 40_000_000, TEXT_LIMIT = 150_000;
const decode = value => value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16))).replace(/&amp;/g, '&');

/** Entries of a ZIP file by their central directory. */
export function readZip(buffer) {
  let end = buffer.length - 22; while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This file is damaged or not a ZIP file.');
  const entries = new Map(); let at = buffer.readUInt32LE(end + 16), total = 0;
  for (let index = 0; index < buffer.readUInt16LE(end + 10); index++) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('This ZIP file is damaged.');
    const method = buffer.readUInt16LE(at + 10), packed = buffer.readUInt32LE(at + 20), size = buffer.readUInt32LE(at + 24), nameLength = buffer.readUInt16LE(at + 28), offset = buffer.readUInt32LE(at + 42), name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
    if (name.endsWith('/')) continue;
    entries.set(name, () => {
      if ((total += size) > 200_000_000) throw new Error('The contents of this file are too large.');
      const start = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28), data = buffer.subarray(start, start + packed);
      if (method === 0) return data; if (method !== 8) throw new Error('This ZIP file uses an unsupported compression.');
      return inflateRawSync(data, { maxOutputLength: Math.max(1, size) });
    });
  }
  return entries;
}
const order = (a, b) => Number(a.match(/(\d+)\.xml$/)?.[1]) - Number(b.match(/(\d+)\.xml$/)?.[1]);
function officeText(entries, type) {
  const xml = name => entries.get(name)?.().toString('utf8') || '';
  if (type === '.docx') return decode(xml('word/document.xml').replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>\s*<\/w:tc>/g, ' | ').replace(/(?: \| )?<\/w:tr>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
  if (type === '.pptx') return [...entries.keys()].filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort(order).map((name, index) => `## Slide ${index + 1}\n${decode(xml(name).replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{2,}/g, '\n').trim()}`).join('\n\n');
  const shared = [...xml('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(match => decode([...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(part => part[1]).join('')));
  const names = [...xml('xl/workbook.xml').matchAll(/<sheet\b[^>]*name="([^"]*)"/g)].map(match => decode(match[1]));
  return [...entries.keys()].filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort(order).map((name, index) => `## ${names[index] || `Sheet ${index + 1}`}\n${[...xml(name).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(row => {
    const cells = []; for (const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const letters = cell[1].match(/r="([A-Z]+)/)?.[1] || '', position = [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1, raw = cell[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1], inline = cell[2]?.match(/<t\b[^>]*>([\s\S]*?)<\/t>/)?.[1];
      cells[Math.max(0, position)] = /t="s"/.test(cell[1]) ? shared[Number(raw)] || '' : decode(raw ?? inline ?? '');
    } return Array.from(cells, value => /[",\n]/.test(value || '') ? `"${value.replace(/"/g, '""')}"` : value || '').join(','); }).join('\n')}`).join('\n\n');
}

export async function readAttachment(file) {
  const type = extname(file).toLowerCase(), name = basename(file), info = await stat(file);
  if (!info.isFile() || info.size > LIMIT) throw new Error(`“${name}” is larger than 40 MB.`);
  const buffer = await readFile(file);
  if (images[type]) { if (buffer.length > 15_000_000) throw new Error(`“${name}” is larger than 15 MB.`); return { name, kind: 'image', url: `data:${images[type]};base64,${buffer.toString('base64')}` }; }
  let text;
  if (type === '.pdf') { const pages = pdfText(buffer); text = pages.map((page, index) => page && `[Page ${index + 1}]\n${page}`).filter(Boolean).join('\n\n'); if (!text) throw new Error(`“${name}” has no text: its pages are pictures. Attach them as images instead.`); }
  else if (['.docx', '.pptx', '.xlsx'].includes(type)) text = officeText(readZip(buffer), type);
  else if (type === '.zip') {
    const parts = []; let length = 0;
    for (const [entry, read] of readZip(buffer)) { const kind = extname(entry).toLowerCase(); if (length > TEXT_LIMIT) break; let part = ''; if (texts.has(kind)) part = read().toString('utf8'); else if (['.docx', '.pptx', '.xlsx'].includes(kind)) part = officeText(readZip(read()), kind); parts.push(part ? `# ${entry}\n${part}` : `# ${entry} (not read)`); length += part.length; }
    text = parts.join('\n\n');
  } else { if (!texts.has(type) && buffer.subarray(0, 4000).includes(0)) throw new Error(`“${name}” is not a file type the chat can read.`); text = buffer.toString('utf8'); }
  if (!text.trim()) throw new Error(`“${name}” has no readable text.`);
  return { name, kind: 'text', text: text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT)}\n[… cut after ${TEXT_LIMIT} characters]` : text };
}
