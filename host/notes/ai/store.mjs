import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonFile, writeJsonFile } from '../../niwa/host/niwa-store.mjs';

const check = id => { if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) throw new Error('Invalid id.'); return id; };
// The sync of AI skills, agents and chats (host/sync/ai.mjs) hears of every change here. put and drop are its way in and say nothing.
const folders = new Map(), listeners = new Set(), tell = (folder, id, value) => { for (const listen of listeners) listen(folder, id, value); };
export const folderStore = folder => folders.get(folder) || createFolderStore(folder);
export const onFolderChange = listen => { listeners.add(listen); return () => listeners.delete(listen); };
/** Agents run on one computer only; until this one knows who it is, none that belongs to a computer runs. */
export const thisComputer = { id: '' };
export const elsewhere = agent => Boolean(agent.computer?.id && agent.computer.id !== thisComputer.id);
/** One JSON file per item; a damaged file is skipped, never overwritten. */
export function createFolderStore(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const items = new Map();
  for (const name of readdirSync(folder)) if (name.endsWith('.json')) try { const value = readJsonFile(join(folder, name)); if (value?.id === name.slice(0, -5)) items.set(value.id, value); } catch { /* Skipped. */ }
  const put = value => { check(value.id); items.set(value.id, value); writeJsonFile(join(folder, `${value.id}.json`), value); return value; }, drop = id => { check(id); items.delete(id); const file = join(folder, `${id}.json`); if (existsSync(file)) rmSync(file); };
  const store = {
    all: () => [...items.values()], put, drop,
    get: id => items.get(id),
    find(id, name = 'Entry') { const value = items.get(id); if (!value) throw new Error(`${name} not found.`); return value; },
    save(value) { put(value); tell(folder, value.id, value); return value; },
    remove(id) { drop(id); tell(folder, id, null); },
  };
  folders.set(folder, store); return store;
}
export function createJsonFile(file, fallback) {
  let value; try { value = { ...fallback, ...readJsonFile(file, {}) }; } catch { value = { ...fallback }; }
  return { get: () => value, save(patch) { value = { ...value, ...patch }; writeJsonFile(file, value); return value; } };
}
