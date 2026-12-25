// The files of an import behind one interface: a folder on disk, or one or more ZIP files with ZIP files inside them.
// { names, size(name), read(name) -> Buffer, save(name, path), close() }; names use "/" and are in composed Unicode form.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { openZip } from '../zip.mjs';

const skipped = name => /(^|\/)(__MACOSX|\.git|\.obsidian|\.trash|node_modules)\//.test(`${name}/`) || /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)$/i.test(name);
export function directoryFiles(root) {
  const files = new Map();
  const walk = (folder, prefix) => { for (const entry of readdirSync(folder, { withFileTypes: true })) { const name = (prefix + entry.name).normalize('NFC'); if (skipped(name)) continue; if (entry.isDirectory()) walk(join(folder, entry.name), `${name}/`); else if (entry.isFile()) files.set(name, join(folder, entry.name)); } };
  walk(root, '');
  return { names: [...files.keys()], size: name => statSync(files.get(name)).size, read: name => readFileSync(files.get(name)), save: async (name, target) => { mkdirSync(dirname(target), { recursive: true }); copyFileSync(files.get(name), target); }, close() {} };
}
export function zipFiles(paths, only = false) {
  const archives = [], files = new Map();
  const add = (source, depth) => {
    const archive = openZip(source); archives.push(archive);
    // Notion packs large exports as parts: ZIP files inside the ZIP. A document that only happens to be a ZIP (docx) is a file.
    const inner = depth < 3 ? archive.entries.filter(entry => /\.zip$/i.test(entry.name) && !skipped(entry.name)) : [];
    const nested = !only && inner.length && (inner.length === archive.entries.length || inner.some(entry => /export|part-\d+/i.test(basename(entry.name))));
    for (const entry of archive.entries) {
      if (skipped(entry.name)) continue;
      if (nested && inner.includes(entry)) { add(archive.read(entry), depth + 1); continue; }
      const known = files.get(entry.name);
      if (known && known.entry.crc === entry.crc && known.entry.size === entry.size) continue;
      let name = entry.name; for (let count = 2; files.has(name); count++) name = entry.name.replace(/(\.[^./]*)?$/, ` (${count})$1`);
      files.set(name, { archive, entry });
    }
  };
  const close = () => { for (const archive of archives) archive.close(); };
  try { for (const path of paths) add(path, 0); } catch (error) { close(); throw error; }
  return { names: [...files.keys()], size: name => files.get(name).entry.size, read: name => { const { archive, entry } = files.get(name); return archive.read(entry); }, save: (name, target) => { const { archive, entry } = files.get(name); return archive.save(entry, target); }, close };
}
/** Single files chosen in the dialog, next to each other as in one folder. */
export function pickedFiles(paths) {
  const files = new Map();
  for (const path of paths) { const first = basename(path).normalize('NFC'); let name = first; for (let count = 2; files.has(name); count++) name = first.replace(/(\.[^.]*)?$/, ` (${count})$1`); files.set(name, path); }
  return { names: [...files.keys()], size: name => statSync(files.get(name)).size, read: name => readFileSync(files.get(name)), save: async (name, target) => { mkdirSync(dirname(target), { recursive: true }); copyFileSync(files.get(name), target); }, close() {} };
}
/** A path every system can write: Windows forbids some characters, names and endings. */
export function safePath(name) {
  return name.split('/').map(part => {
    let next = part.replace(/[<>:"\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || '_';
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(next)) next = `_${next}`;
    if (Buffer.byteLength(next) > 200) { const extension = next.match(/\.[^.]{1,8}$/)?.[0] || ''; let cut = next.slice(0, next.length - extension.length); while (Buffer.byteLength(cut) > 180) cut = [...cut].slice(0, -1).join(''); next = cut + extension; }
    return next;
  }).join('/');
}
