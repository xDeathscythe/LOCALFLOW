// Text typed but not saved yet survives a crash or a forced quit: the interface hands each change here a moment after it
// is made and this writes it to disk at once. The next opening of the page after a restart puts it back; a save drops it.
// Entries written since this host started belong to a window that is still open, so they are not handed out.
const fs = require('node:fs');
const path = require('node:path');

exports.createDrafts = ({ directory, getNotes }) => {
  const folder = path.join(directory, 'note-drafts'), live = new Set();
  const file = id => { if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) throw new Error('This page is unknown.'); return path.join(folder, `${id}.json`); };
  return {
    ...databaseDrafts(directory, getNotes),
    async draftKeep({ id, revision, label, content, document }) {
      const target = file(id), temporary = `${target}.${process.pid}.tmp`; fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(temporary, JSON.stringify({ id, revision, label: String(label ?? ''), content: String(content ?? ''), document: document ?? null, at: Date.now() })); fs.renameSync(temporary, target); live.add(id); return true;
    },
    async draftDrop({ id }) { live.delete(id); fs.rmSync(file(id), { force: true }); return true; },
    async draftTake({ id }) { if (live.has(id)) return null; try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; } },
  };
};

// A window owns each token until the edit is saved or cancelled. Recovery reads only
// earlier sessions. Keep the original value even if another window edits the cell.
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
async function restoreField(notes, { id, target, before, value }) {
  if (!target) return 'review';
  const { database } = target.kind === 'cell'
    ? await notes.databaseRow({ id, rowId: target.rowId })
    : await notes.databasePage({ id, metadataOnly: true });
  const patch = { id, revision: database.revision };
  let current;
  if (target.kind === 'cell') {
    const row = database.rows[0], property = database.properties.find(item => item.id === target.property);
    if (!row || !property || property.type !== target.type || property.readonly) return 'review';
    current = row.values[property.id];
    patch.rows = [{ id: row.id, values: { [property.id]: value } }];
  } else {
    if (database.locked || typeof value !== 'string') return 'review';
    if (target.kind === 'description') {
      current = database.description || '';
      patch.metadata = { description: value };
    } else {
      const key = target.kind === 'property' ? 'properties' : 'views', list = database[key];
      const item = list.find(entry => entry.id === target.id);
      if (!item || !['name', 'description'].includes(target.field)) return 'review';
      current = item[target.field] || '';
      if (target.field === 'name' && (!value.trim() || list.some(other => other !== item && other.name === value.trim()))) return 'review';
      patch[key] = list.map(entry => entry === item ? { ...entry, [target.field]: target.field === 'name' ? value.trim() : value } : entry);
    }
  }
  if (same(current, value)) return 'saved';
  if (!same(current, before)) return 'review';
  // A write between this read and the patch fails the store's revision check.
  // Never retry the patch with a newer revision.
  await notes.databasePatch(patch);
  return 'restored';
}

function databaseDrafts(directory, getNotes) {
  const folder = path.join(directory, 'note-drafts', 'database'), live = new Set(), pending = new Map();
  const file = token => {
    if (!/^[\da-f-]{36}$/.test(token)) throw new Error('Invalid draft.');
    return path.join(folder, token + '.json');
  };
  const drop = token => { pending.delete(token); fs.rmSync(file(token), { force: true }); live.delete(token); return true; };
  let recovering;
  async function recover() {
    const result = { restored: 0, review: [] };
    if (!fs.existsSync(folder)) return result;
    const { workspaces } = await getNotes(), workspace = workspaces.active(), entries = [];
    for (const name of fs.readdirSync(folder)) {
      if (!name.endsWith('.json') || live.has(name.slice(0, -5))) continue;
      const entry = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
      if (entry.workspace === workspace && name === entry.token + '.json') entries.push(entry);
    }
    await workspaces.within(workspace, async notes => {
      for (const entry of entries.sort((a, b) => b.at - a.at)) {
        const outcome = await restoreField(notes, entry).catch(() => 'review');
        if (outcome === 'review') {
          // Make a conflicting formatted cell easy to copy. Its full contents stay on disk.
          const value = Array.isArray(entry.value?.rich) ? entry.value.rich.map(part => part.text).join('') : entry.value;
          result.review.push({ ...entry, value });
        }
        else { if (outcome === 'restored') result.restored++; drop(entry.token); }
      }
    });
    return result;
  }
  return {
    async databaseDraftKeep(entry) {
      const target = file(entry.token), temporary = target + '.tmp';
      // A later input or Escape may arrive before workspace initialization finishes.
      pending.set(entry.token, entry);
      const { workspaces } = await getNotes();
      if (pending.get(entry.token) !== entry) return true;
      pending.delete(entry.token);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(temporary, JSON.stringify({ ...entry, at: Date.now(), workspace: workspaces.active() }));
      fs.renameSync(temporary, target);
      live.add(entry.token);
      return true;
    },
    async databaseDraftDrop({ token }) { return drop(token); },
    databaseDraftRecover() { return recovering ||= recover().finally(() => { recovering = null; }); },
  };
}
