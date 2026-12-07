// Flat sync entities for the notes tree, page files, databases and uploads, and their application back.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { sha256 } from './protocol.mjs';

const ASSET_DIR = /^[a-f0-9]{32}$/;
const NOTE_ID = /^[\w-]{1,100}$/;
const CONFLICT_COPY = /^c-[a-f0-9]{32}$/;
const byId = (left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
// A conflict copy follows its original directly, ahead of the sibling that already followed it.
const byCopyThenId = (left, right) => (CONFLICT_COPY.test(right.id) - CONFLICT_COPY.test(left.id)) || byId(left, right);

// Sibling order from `after` pointers: anchors first, followers right after their anchor, ties by ID.
export function orderSiblings(list, afterOf) {
  const ids = new Set(list.map(item => item.id)), followers = new Map(), anchors = [];
  for (const item of [...list].sort(byCopyThenId)) {
    const after = afterOf(item);
    if (after && after !== item.id && ids.has(after)) followers.set(after, [...(followers.get(after) || []), item]);
    else anchors.push(item);
  }
  const ordered = [], seen = new Set();
  const place = item => { if (seen.has(item.id)) return; seen.add(item.id); ordered.push(item); (followers.get(item.id) || []).forEach(place); };
  anchors.forEach(place);
  [...list].sort(byId).forEach(place);
  return ordered;
}

export function createNoteEntities(root) {
  const page = id => join(root, 'pages', `${id}.md`);
  const rich = id => `${page(id)}.json`;
  const database = id => join(root, 'databases', `${id}.json`);
  const cache = new Map(), assets = new Map();
  const digest = (path, put) => {
    let info;
    try { info = statSync(path); } catch { return null; }
    if (!info.isFile()) return null;
    const known = cache.get(path);
    if (known && known.mtimeMs === info.mtimeMs && known.size === info.size && (!put || known.stored)) return known.hash;
    const data = readFileSync(path);
    const hash = put ? put(data) : sha256(data);
    cache.set(path, { mtimeMs: info.mtimeMs, size: info.size, hash, stored: Boolean(put) });
    return hash;
  };
  const writeAtomic = (path, data) => {
    mkdirSync(dirname(path), { recursive: true });
    const temporary = `${path}.${process.pid}.sync`;
    writeFileSync(temporary, data);
    renameSync(temporary, path);
    cache.delete(path);
  };
  const assetPath = entity => {
    const [dir, ...rest] = entity.slice('asset:'.length).split('/');
    const name = rest.join('/');
    if (!ASSET_DIR.test(dir) || !name || name !== basename(name) || name.startsWith('.')) return null;
    return join(root, 'imports', dir, name);
  };

  return {
    assetFile: hash => assets.get(hash) || null,
    collect(items, put) {
      const entities = new Map();
      const walk = (list, parent) => list.forEach((item, index) => {
        const state = { kind: item.kind, label: item.label, parent, after: index ? list[index - 1].id : null };
        if (item.presentation && Object.keys(item.presentation).length) state.presentation = item.presentation;
        if (item.kind === 'note') { state.content = digest(page(item.id), put); state.rich = digest(rich(item.id), put); }
        if (item.kind === 'database') state.database = digest(database(item.id), put);
        entities.set(`note:${item.id}`, state);
        walk(item.children || [], item.id);
      });
      walk(items, null);
      assets.clear();
      let dirs = [];
      try { dirs = readdirSync(join(root, 'imports')).filter(dir => ASSET_DIR.test(dir)); } catch { /* no uploads yet */ }
      for (const dir of dirs) {
        for (const name of readdirSync(join(root, 'imports', dir))) {
          const path = assetPath(`asset:${dir}/${name}`), file = path && digest(path);
          if (!file) continue;
          assets.set(file, path);
          entities.set(`asset:${dir}/${name}`, { kind: 'asset', file, size: statSync(path).size });
        }
      }
      return entities;
    },

    // Apply resolved states. Deleted pages go to the trash, so a synced delete can still be restored.
    apply(items, trash, changes, { blob, known }) {
      const index = new Map(), parents = new Map();
      const scan = (list, parent) => list.forEach(item => { index.set(item.id, item); parents.set(item.id, parent); scan(item.children || [], item.id); });
      scan(items, null);
      const listOf = id => (id === null ? items : (index.get(id).children ||= []));
      const detach = id => { const list = listOf(parents.get(id)), at = list.findIndex(item => item.id === id); if (at >= 0) list.splice(at, 1); };
      const contains = (item, id) => (item.children || []).some(child => child.id === id || contains(child, id));
      const now = new Date().toISOString(), ids = [], placed = new Map(), touched = new Set();
      for (const { entity, state } of changes) {
        if (entity.startsWith('asset:')) {
          const path = assetPath(entity);
          if (!path) continue;
          if (state.deleted) rmSync(path, { force: true });
          else { const data = blob(state.file); if (!data) throw new Error('Missing synced file.'); writeAtomic(path, data); }
          continue;
        }
        const id = entity.slice('note:'.length);
        if (!NOTE_ID.test(id)) continue;
        let item = index.get(id);
        ids.push(id);
        if (state.deleted) {
          if (item) { detach(id); trash.push({ item: structuredClone(item), parentId: parents.get(id) ?? undefined, deletedAt: now }); index.delete(id); }
          continue;
        }
        if (item) detach(id); else { item = { id, children: [] }; index.set(id, item); }
        Object.assign(item, { kind: state.kind, label: state.label, updatedAt: now });
        if (state.presentation) item.presentation = state.presentation; else delete item.presentation;
        for (const [field, path] of [['content', page(id)], ['rich', rich(id)], ['database', database(id)]]) {
          if (!state[field]) continue;
          const data = blob(state[field]);
          if (!data) throw new Error('Missing synced page data.');
          writeAtomic(path, data);
        }
        placed.set(id, state);
      }
      // Parents before children; a missing parent or a cycle falls back to the top level.
      const pending = new Map(placed);
      for (let progress = true; pending.size && progress;) {
        progress = false;
        for (const [id, state] of pending) {
          const parent = state.parent && state.parent !== id && index.has(state.parent) ? state.parent : null;
          if (parent && pending.has(parent)) continue;
          const target = parent && !contains(index.get(id), parent) ? parent : null;
          listOf(target).push(index.get(id)); parents.set(id, target); touched.add(target);
          pending.delete(id); progress = true;
        }
      }
      for (const id of pending.keys()) { listOf(null).push(index.get(id)); parents.set(id, null); touched.add(null); }
      // `after: null` means "first", so it must not fall through to the current position (that can form a cycle).
      const afterOf = (item, position) => {
        if (placed.has(item.id)) return placed.get(item.id).after ?? null;
        const state = known(`note:${item.id}`);
        return state && !state.deleted ? state.after ?? null : position.get(item.id);
      };
      for (const parent of touched) {
        const list = listOf(parent), position = new Map(list.map((item, at) => [item.id, at ? list[at - 1].id : null]));
        list.splice(0, list.length, ...orderSiblings(list, item => afterOf(item, position)));
      }
      return { ids };
    },
  };
}
