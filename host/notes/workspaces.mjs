// Several workspaces on this computer. Each is one database file: the first is notes/workspace.sqlite as before, the
// others are notes/workspaces/<id>/workspace.sqlite. Exactly one is open for the app; a closed one is opened for a moment
// when something still belongs to it: a meeting that began there, device sync, a reminder that is due.
// Pictures and files stay in the common notes/imports folder, because the shell serves them from there.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createNotesService } from '../notes-service.mjs';
import { writeJsonFile } from '../niwa/host/niwa-store.mjs';

const FIRST = 'main', valid = id => id === FIRST || /^[a-f0-9]{16}$/.test(id), notFound = /^(Note|Page|Database) not found\.$/;
const look = value => ({ name: String(value?.name || '').trim().slice(0, 60), ...(value?.icon ? { icon: String(value.icon).slice(0, 4096) } : {}), ...(value?.iconText ? { iconText: String(value.iconText).slice(0, 32) } : {}) });
export function createNotesWorkspaces(directory, changed = () => {}, { idle = 20_000, open = createNotesService } = {}) {
  const root = join(directory, 'notes'), file = join(root, 'workspaces.json'), folderOf = id => id === FIRST ? root : join(root, 'workspaces', id), databaseOf = id => join(folderOf(id), 'workspace.sqlite');
  const peek = (id, work) => { if (!existsSync(databaseOf(id))) return undefined; const db = new DatabaseSync(databaseOf(id), { readOnly: true }); try { db.exec('PRAGMA busy_timeout=3000'); return work(db); } catch { return undefined; } finally { db.close(); } };
  const storedLook = id => look(peek(id, db => JSON.parse(db.prepare("SELECT value FROM notes_workspace WHERE key='settings'").get()?.value || '{}')));
  let saved = {}; try { saved = JSON.parse(readFileSync(file, 'utf8')); } catch { /* No other workspace yet, or a damaged list: the folders below are the truth. */ }
  const known = new Map((Array.isArray(saved.items) ? saved.items : []).filter(item => valid(item?.id)).map(item => [item.id, item]));
  if (!known.has(FIRST)) known.set(FIRST, { id: FIRST }); const list = join(root, 'workspaces');
  if (existsSync(list)) for (const name of readdirSync(list)) if (name !== FIRST && valid(name) && !known.has(name) && existsSync(databaseOf(name))) known.set(name, { id: name, ...storedLook(name), createdAt: statSync(databaseOf(name)).birthtime.toISOString() });
  for (const id of [...known.keys()]) if (id !== FIRST && !existsSync(databaseOf(id))) known.delete(id);
  let items = [...known.values()], active = known.has(saved.active) && !known.get(saved.active).deletedAt ? saved.active : FIRST, closing = null, switching = Promise.resolve();
  const gone = new Set(Array.isArray(saved.gone) ? saved.gone : []), save = () => writeJsonFile(file, { version: 1, active, items, ...(gone.size ? { gone: [...gone].slice(-200) } : {}) }), entry = id => items.find(item => item.id === id), live = () => items.filter(item => !item.deletedAt);
  const services = new Map();
  function service(id) {
    let held = services.get(id); if (held) return held;
    held = { uses: 0, timer: null, notes: open(directory, change => { if (id === active) changed(change); workspaces.watch?.(id, change); }, folderOf(id)) }; services.set(id, held); return held;
  }
  const rest = id => { const held = services.get(id); if (!held || id === active || held.uses) return; clearTimeout(held.timer); held.timer = setTimeout(() => { if (services.get(id) !== held || id === active || held.uses) return; services.delete(id); void held.notes.close(); }, idle); held.timer.unref?.(); };
  /** Runs with the store of one workspace, which stays open that long. */
  async function within(id, work) {
    if (closing) throw new Error('Notes are closed.'); if (!entry(id)) throw new Error('This workspace is no longer here.');
    const held = service(id); clearTimeout(held.timer); held.uses++; try { return await work(held.notes); } finally { held.uses--; rest(id); }
  }
  const holds = (id, page) => typeof page === 'string' && /^[\w-]{1,100}$/.test(page) && Boolean(peek(id, db => db.prepare('SELECT 1 AS found FROM pages WHERE id=?').get(page)));
  /** The workspace of a page when that is not the open one. */
  const elsewhere = page => holds(active, page) ? null : live().find(item => item.id !== active && holds(item.id, page))?.id || null;
  // A page is read and saved where it lives, also when another workspace was opened in the meantime: the floating note,
  // a window that is just closing and a meeting write to their own page.
  const byPage = method => async (...args) => {
    try { return await within(active, notes => notes[method](...args)); } catch (error) { const other = notFound.test(error.message) && elsewhere(typeof args[0] === 'string' ? args[0] : args[0]?.id); if (!other) throw error; return within(other, notes => notes[method](...args)); }
  };
  const facade = target => new Proxy({}, { get: (_, method) => typeof method !== 'string' || method === 'then' ? undefined : method === 'call' ? (name, value) => within(target(), notes => notes.call(name, value)) : (...args) => within(target(), notes => notes[method](...args)) });
  const current = facade(() => active);
  /** Meetings write to the workspace that was open when they began. Their folder is one per workspace. */
  async function meetingApply(value, target) {
    const { operation, value: made } = value; if (operation !== 'create') return current.syncApply(value); const id = target || (made?.parentId && elsewhere(made.parentId)) || active, own = entry(id);
    return within(id, async notes => {
      if (made?.kind === 'folder') { const { items: tree } = await notes.list(), folder = tree.find(item => item.kind === 'folder' && item.id === own.meetings) || (own.meetings ? null : tree.find(item => item.kind === 'folder' && item.label === made.label)); if (folder) return { value: { id: folder.id } }; }
      const { treeRevision } = await notes.syncSnapshot(), result = await notes.syncApply({ ...value, treeRevision }), folder = made?.kind === 'folder' ? result.value?.id : made?.parentId; if (!result.conflict && folder && own.meetings !== folder) { own.meetings = folder; save(); } return result;
    });
  }
  const counts = id => peek(id, db => ({ pages: db.prepare("SELECT count(*) AS count FROM pages WHERE json_extract(metadata,'$.kind')='note'").get().count, databases: db.prepare('SELECT count(*) AS count FROM databases').get().count })) || { pages: 0, databases: 0 };
  const bytes = id => ['', '-wal'].reduce((sum, end) => { try { return sum + statSync(databaseOf(id) + end).size; } catch { return sum; } }, 0);
  const describe = item => ({ id: item.id, ...look(item), first: item.id === FIRST, active: item.id === active, ...(item.createdAt ? { createdAt: item.createdAt } : {}), ...(item.deletedAt ? { deletedAt: item.deletedAt } : {}) });
  const setLook = async id => { Object.assign(entry(id), { icon: undefined, iconText: undefined, ...look((await within(id, notes => notes.call('workspaceRead', {}))).settings) }); };

  const workspaces = {
    active: () => active, elsewhere, within, first: FIRST, folder: id => folderOf(id || active), ids: () => items.map(item => item.id), name: id => entry(id)?.name || (id === FIRST ? 'Notes' : 'Workspace'),
    async list({ sizes = false } = {}) { await setLook(active); const all = items.map(item => ({ ...describe(item), ...(sizes ? { ...counts(item.id), bytes: bytes(item.id) } : {}) })); return { active, items: all.filter(item => !item.deletedAt), deleted: all.filter(item => item.deletedAt) }; },
    /** The next workspace is read before the present one is left, so a damaged file changes nothing. */
    switchTo(id) {
      const run = async () => {
        if (id === active) return; if (!entry(id) || entry(id).deletedAt) throw new Error('This workspace is no longer here.'); await within(id, notes => notes.list());
        const before = active; await setLook(before).catch(() => {}); Object.assign(entry(before), { wakeAt: Date.now(), touched: true }); active = id; delete entry(id).wakeAt; save(); clearTimeout(services.get(id)?.timer); service(id); rest(before); changed({ ids: [], tree: true, workspace: id });
      };
      return switching = switching.catch(() => {}).then(run);
    },
    async create(value) {
      if (live().length >= 30) throw new Error('This computer holds at most 30 workspaces.'); const id = randomBytes(8).toString('hex'), { name, ...picture } = look(value); if (!name) throw new Error('Give the workspace a name.');
      const { settings: { name: _, icon, iconText, backup, ...settings } } = await current.call('workspaceRead', {}); items.push({ id, name, ...picture, createdAt: new Date().toISOString() });
      try { await within(id, async notes => { await notes.importLegacy([]); await notes.call('workspaceSave', { settings: { ...settings, name, ...picture, backup: { enabled: backup.enabled, folder: backup.folder, count: backup.count } } }); }); } catch (error) { items = items.filter(item => item.id !== id); throw error; }
      save(); return id;
    },
    async rename(id, value) { const next = look(value); if (!next.name && id !== FIRST) throw new Error('Give the workspace a name.'); await within(id, notes => notes.call('workspaceSave', { settings: { icon: '', iconText: '', ...next } })); await setLook(id); save(); },
    order(ids) { items = [...ids.map(entry).filter(Boolean), ...items.filter(item => !ids.includes(item.id))]; save(); },
    async remove(id) { if (id === FIRST) throw new Error('The first workspace cannot be deleted. Earlier versions of LocalFlow use it. You can delete all its notes instead.'); if (!entry(id)) throw new Error('This workspace is no longer here.'); if (id === active) await workspaces.switchTo(live().find(item => item.id === FIRST).id); entry(id).deletedAt = new Date().toISOString(); save(); },
    restore(id) { if (!entry(id)) throw new Error('This workspace is no longer here.'); delete entry(id).deletedAt; save(); },
    /** For the sync of the owner's computers: `watch` hears of every change, the open workspace or not. */
    watch: null, live: () => live().map(item => ({ id: item.id, ...look(item), name: workspaces.name(item.id) })),
    /** Makes room for a workspace of another computer, empty and without settings of its own. One that was deleted here stays away. */
    async adopt(id, value) {
      if (!valid(id) || id === FIRST || gone.has(id) || entry(id) || live().length >= 30) return false; items.push({ id, ...look(value), createdAt: new Date().toISOString() });
      try { await within(id, notes => notes.importLegacy([])); } catch (error) { items = items.filter(item => item.id !== id); throw error; } save(); changed({ ids: ['workspace'], tree: false }); return true;
    },
    async synced(id) { if (!entry(id)) return; const before = JSON.stringify(look(entry(id))); await setLook(id); if (JSON.stringify(look(entry(id))) === before) return; save(); changed({ ids: ['workspace'], tree: false }); },
    async destroy(id) { if (id === FIRST || !entry(id)?.deletedAt) throw new Error('Move the workspace to the Trash first.'); const held = services.get(id); services.delete(id); clearTimeout(held?.timer); await held?.notes.close(); items = items.filter(item => item.id !== id); gone.add(id); save(); rmSync(folderOf(id), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); },
    /** Closed workspaces with something to do now: reminders, repeating templates, schedules, a backup. */
    due: (now = Date.now()) => live().filter(item => item.id !== active && item.wakeAt && item.wakeAt <= now).map(item => ({ id: item.id, name: workspaces.name(item.id), touched: Boolean(item.touched) })),
    sleep(id, wakeAt, touched) { const item = entry(id); if (!item || id === active) return; item.wakeAt = wakeAt || undefined; item.touched = touched || undefined; save(); },
  };
  const special = {
    workspaces, read: byPage('read'), save: byPage('save'), call: current.call, main: facade(() => FIRST),
    // The phone always syncs the first workspace, even while another is open on the computer.
    get phoneMeetings() { return new Proxy(special.main, { get: (main, method) => method === 'syncApply' ? value => meetingApply(value, FIRST) : main[method] }); },
    // Meetings keep their page; everything they create goes to the workspace that is open.
    get meetings() { return new Proxy({}, { get: (_, method) => typeof method !== 'string' || method === 'then' ? undefined : method === 'syncApply' ? meetingApply : special[method] || current[method] }); },
    close() { return closing ||= Promise.all([...services.values()].map(held => { clearTimeout(held.timer); return held.notes.close(); })); },
  };
  return new Proxy(special, { get: (target, method) => method in target ? target[method] : current[method] });
}
