// Every change of a database goes through write(): relations and dependencies first, then rows, then automations, all in one transaction.
import { patchDatabase, deletedProperties } from './database-patch.mjs';
import { relate } from './database-relations.mjs';
import { renameOptionInActions, renameOptionInView, renamePropertiesInFormulas } from './database-schema.mjs';

export function createDatabaseWriter({ storage, find, commit, emit, label, assertUnlocked, context }) {
  const { db } = storage; let automations;
  const me = () => { try { const value = context().methods.workspaceRead?.({}), user = value?.user || value?.settings?.user; return { name: String(user?.name || '').trim() || 'Me' }; } catch { return { name: 'Me' }; } };
  const env = () => { let person; return { page: id => id ? find(id) : undefined, label: id => find(id)?.label, get me() { return person ||= me(); }, deleted: id => deletedProperties(db, id) }; };
  const revision = id => storage.database.metadata(id).revision;
  const exists = id => find(id)?.kind === 'database';
  const all = () => db.prepare('SELECT id FROM databases').all().map(entry => entry.id);
  const rename = (page, name) => { label(name); assertUnlocked(page); page.label = name; };
  /** One database, without its neighbours. */
  function apply(patch, options) {
    const result = patchDatabase(storage, patch, find, rename, options); if (result.changedPages.length) commit(result.changedPages, false, true);
    emit({ ids: [patch.id, ...result.changedPages], tree: false }); return { ...result, id: patch.id };
  }
  /** Names and options that other databases use follow a change of this one. */
  function follow(id, before, result) {
    const after = storage.database.metadata(id), touch = (other, change) => { const current = storage.database.metadata(other), next = change(current); if (next) apply({ id: other, revision: current.revision, ...next }, { internal: true, quiet: true }); };
    for (const property of before.properties) if (property.type === 'relation' && property.inverse) {
      const now = after.properties.find(item => item.id === property.id); if (now?.type === 'relation' && now.target === property.target && now.inverse === property.inverse) continue;
      if (!storage.database.exists(property.target)) continue;
      touch(property.target, target => target.properties.some(item => item.id === property.inverse && item.inverse === property.id) ? { properties: target.properties.map(item => { if (item.id !== property.inverse) return item; const { inverse, ...rest } = item; return rest; }) } : null);
    }
    if (result.renamed.size || result.option) for (const other of all()) if (other !== id) touch(other, current => {
      const next = {};
      if (result.renamed.size && current.properties.some(property => property.type === 'relation' && property.target === id)) { const properties = renamePropertiesInFormulas(current.properties, result.renamed, true); if (JSON.stringify(properties) !== JSON.stringify(current.properties)) next.properties = properties; }
      if (result.option) {
        const { property, from, to } = result.option, views = current.views.map(view => view.sourceId === id ? renameOptionInView(view, property, from, to) : view), actions = list => renameOptionInActions(list, other, id, property, from, to);
        if (JSON.stringify(views) !== JSON.stringify(current.views)) next.views = views;
        const properties = (next.properties || current.properties).map(item => item.actions ? { ...item, actions: actions(item.actions) } : item); if (JSON.stringify(properties) !== JSON.stringify(current.properties)) next.properties = properties;
        const changed = current.automations?.map(automation => ({ ...automation, actions: actions(automation.actions) })); if (changed && JSON.stringify(changed) !== JSON.stringify(current.automations)) next.metadata = { automations: changed };
      }
      return Object.keys(next).length ? next : null;
    });
  }
  /** options: internal (settings only the store may write), quiet (no edit stamp), history, automations (false: none), chain. */
  function write(patch, options = {}) {
    if (!exists(patch.id) && !options.internal) throw new Error('Database not found.');
    const before = storage.database.metadata(patch.id);
    if (before.locked && !options.internal && patch.metadata?.locked !== false && (patch.properties || patch.views || patch.renameOption || patch.restoreProperty)) throw new Error('Unlock this database before changing its properties or views.');
    if (patch.revision !== before.revision) throw new Error('This database changed elsewhere. Reload before saving.');
    // One clock for all rows of the change.
    const setting = { ...options, now: options.now ?? Date.now() }, { patch: main, others } = options.plain ? { patch, others: [] } : relate(storage, patch), results = [apply(main, setting)];
    for (const other of others) results.push(apply({ id: other.id, revision: revision(other.id), rows: other.rows }, { ...setting, internal: false }));
    if (patch.properties || patch.renameOption || patch.restoreProperty) follow(patch.id, before, results[0]);
    if (options.automations !== false) automations?.after(results, setting);
    return { revision: revision(patch.id), results };
  }
  return { write, me, env, revision, exists, all, metadata: id => { if (!exists(id)) throw new Error('Database not found.'); return storage.database.metadata(id); }, useAutomations(value) { automations = value; } };
}
