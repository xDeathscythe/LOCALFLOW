import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonFile, writeJsonFile } from '../../niwa/host/niwa-store.mjs';

const check = id => { if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) throw new Error('Invalid id.'); return id; };
/** One JSON file per item; a damaged file is skipped, never overwritten. */
export function createFolderStore(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const items = new Map();
  for (const name of readdirSync(folder)) if (name.endsWith('.json')) try { const value = readJsonFile(join(folder, name)); if (value?.id === name.slice(0, -5)) items.set(value.id, value); } catch { /* Skipped. */ }
  return {
    all: () => [...items.values()],
    get: id => items.get(id),
    find(id, name = 'Entry') { const value = items.get(id); if (!value) throw new Error(`${name} not found.`); return value; },
    save(value) { check(value.id); items.set(value.id, value); writeJsonFile(join(folder, `${value.id}.json`), value); return value; },
    remove(id) { check(id); items.delete(id); const file = join(folder, `${id}.json`); if (existsSync(file)) rmSync(file); },
  };
}
export function createJsonFile(file, fallback) {
  let value; try { value = { ...fallback, ...readJsonFile(file, {}) }; } catch { value = { ...fallback }; }
  return { get: () => value, save(patch) { value = { ...value, ...patch }; writeJsonFile(file, value); return value; } };
}
