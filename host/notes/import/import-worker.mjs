// One import in its own thread, so that a workspace of thousands of pages never blocks the app. Messages to the host:
// { progress }, { ready: { ids, report } } and then waits for { decide: 'new' | 'update' | 'copy' }, { batch } and waits
// for { next: true }, { done: { items, report } } or { error }. The host stops it by ending the thread.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { parentPort, workerData } from 'node:worker_threads';
import { directoryFiles, pickedFiles, storedPath, zipFiles } from './files.mjs';
import { readDocuments, readable } from './documents.mjs';
import { isNotionExport, readNotionExport } from '../notion-import.mjs';

const { paths = [], notesRoot, storageRoot, label, service } = workerData;
const wait = () => new Promise(resolve => parentPort.once('message', resolve));
let last = 0; const progress = value => { const now = Date.now(); if (now - last < 120 && value.done !== value.total) return; last = now; parentPort.postMessage({ progress: value }); };
const flatten = items => items.flatMap(item => [item, ...flatten(item.children || [])]);
async function readPdf(bytes) {
  const { extractText, getDocumentProxy } = await import('unpdf'), document = await getDocumentProxy(new Uint8Array(bytes));
  try { return (await extractText(document, { mergePages: false })).text; } finally { await document.destroy?.(); }
}
async function run() {
  progress({ phase: 'Opening', done: 0, total: 1 });
  if (service) return finish(await (async () => { const { readService, serviceSourceId } = await import('./services.mjs'), sourceId = serviceSourceId(service.id, service.settings, service.source); return { sourceId, notion: false, files: null, bundle: await readService(service, sourceId, { label, progress }) }; })());
  const folder = paths.length === 1 && statSync(paths[0]).isDirectory(), zips = paths.filter(path => /\.zip$/i.test(path));
  if (zips.length && zips.length !== paths.length) throw new Error('Choose ZIP files or single files, not both at once.');
  const files = folder ? directoryFiles(paths[0]) : zips.length ? zipFiles(paths) : pickedFiles(paths);
  const notion = isNotionExport(files.names); if (!notion && !files.names.some(readable)) throw new Error('There is no file LocalFlow can import.');
  // The same source keeps its identity, so that a newer export of it can update the earlier one.
  const sourceId = createHash('sha256').update(notion ? `notion\0${files.names.filter(name => /\.(html|md|csv)$/i.test(name)).map(name => name.match(/[a-f0-9]{32}/i)?.[0] || name).sort().slice(0, 50).join('\n')}` : paths.map(path => resolve(path)).sort().join('\n')).digest('hex').slice(0, 32);
  const stored = new Map(), taken = new Set(), assetPath = name => { if (!stored.has(name)) { let path = storedPath(name); for (let count = 2; taken.has(path.toLowerCase()); count++) path = storedPath(name).replace(/(\.[^./]*)?$/, `-${count}$1`); taken.add(path.toLowerCase()); stored.set(name, path); } return stored.get(name); };
  const options = { assetPath, progress, label: label || (notion ? 'Notion import' : folder || zips.length ? basename(paths[0]).replace(/\.zip$/i, '') : 'Import'), readPdf, attachPdf: folder || zips.length > 0, single: paths.length === 1 && !folder && !zips.length };
  const bundle = notion ? readNotionExport(files, sourceId, options) : await readDocuments(files, sourceId, options);
  return finish({ sourceId, notion, files, bundle, assetPath });
}
/** From here on a file import and an import from a service (services.mjs, files null) are the same. */
async function finish({ sourceId, notion, files, bundle, assetPath = name => name }) {
  const items = flatten(bundle.items);
  parentPort.postMessage({ ready: { ids: items.filter(item => item.kind !== 'folder').map(item => item.id), sourceId, notion, summary: { pages: bundle.report.pages, databases: bundle.report.databases, rows: bundle.report.rows, assets: bundle.report.assets } } });
  const { decide, source = sourceId } = await wait();
  if (decide === 'copy') {
    // A second copy lives next to the first: every ID and every link between the pages is renewed.
    const suffix = randomUUID().slice(0, 8), known = new Set(items.map(item => item.id)), next = id => `${id.slice(0, 80)}-${suffix}`;
    const map = value => typeof value === 'string' ? known.has(value) ? next(value) : value.replace(/(localflow-note:\/\/|data-id=")([\w-]+)/g, (full, before, id) => known.has(id) ? before + next(id) : full) : Array.isArray(value) ? value.map(map) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, map(entry)])) : value;
    for (const item of items) { item.id = next(item.id); if (item.html) item.html = map(item.html); if (item.content) item.content = map(item.content); if (item.database) item.database = map(item.database); }
  }
  // Files of a newer export replace those of the earlier one, so unchanged pages stay unchanged.
  if (source !== sourceId) { const from = `localflow-asset://${sourceId}/`, to = `localflow-asset://${source}/`, map = value => typeof value === 'string' ? value.replaceAll(from, to) : Array.isArray(value) ? value.map(map) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, map(entry)])) : value; for (const item of items) for (const name of ['html', 'content', 'presentation', 'database']) if (item[name]) item[name] = map(item[name]); }
  const same = (name, path) => files && existsSync(path) && statSync(path).size === files.size(name) && (files.size(name) > 100_000_000 || readFileSync(path).equals(files.read(name)));
  const target = resolve(storageRoot, 'imports', source), assets = bundle.assets || [], extra = [...(bundle.extra || [])]; let done = 0; const total = assets.length + extra.length;
  if (total) {
    mkdirSync(target, { recursive: true });
    for (const name of assets) { const path = join(target, assetPath(name)); if (!same(name, path)) await files.save(name, path); progress({ phase: 'Copying files', done: ++done, total }); }
    for (const [name, data] of extra) { const path = join(target, name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, data); progress({ phase: 'Copying files', done: ++done, total }); }
    const file = join(notesRoot, 'imports', 'locations.json'); mkdirSync(dirname(file), { recursive: true });
    let locations = {}; try { if (existsSync(file)) locations = JSON.parse(readFileSync(file, 'utf8')) || {}; } catch { /* A damaged map is written again whole. */ } if (locations[source] !== target) { writeFileSync(`${file}.tmp`, JSON.stringify({ ...locations, [source]: target })); renameSync(`${file}.tmp`, file); }
  }
  files?.close();
  let batch = [], units = 0, sent = 0; const send = async () => { parentPort.postMessage({ batch }); batch = []; units = 0; await wait(); };
  for (const item of items) {
    const { content, html, database, comments } = item; delete item.content; delete item.html; delete item.database; delete item.comments; sent++;
    if (item.kind === 'folder') continue; batch.push({ id: item.id, content, html, database, comments }); units += (html?.length || 0) + (content?.length || 0) + (database?.rows.length || 0) * 300;
    if (batch.length >= 100 || units > 2_000_000) { progress({ phase: 'Saving pages', done: sent, total: items.length }); await send(); }
  }
  if (batch.length) await send();
  parentPort.postMessage({ done: { items: bundle.items, report: bundle.report, sourceId: source, notion } });
}
run().catch(error => parentPort.postMessage({ error: error.message || String(error) }));
