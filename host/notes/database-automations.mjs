// Runs automations after a change was written, inside the same transaction. An automation that fails is undone, paused and keeps its error.
import { compileFilter, filterFields } from './database-engine.mjs';
import { seeded } from './database-rows.mjs';
import { computedTypes, dateText, dayKey } from './database-values.mjs';
import { storedResolver } from './stored-page.mjs';
import { dueOccurrence, nextOccurrence } from './database-schedule.mjs';
const together = 3000, depthLimit = 5, runLimit = 2000;

export function createDatabaseAutomations(context, writer, rows, actions) {
  const { storage } = context, { db } = storage, waiting = new Map(); let runs = 0;
  const update = (id, automationId, change) => { const current = storage.database.metadata(id); if (!current.automations?.some(item => item.id === automationId)) return; writer.write({ id, revision: current.revision, metadata: { automations: current.automations.map(item => { if (item.id !== automationId) return item; const { error, ...rest } = item; return { ...rest, ...change }; }) } }, { internal: true, history: false, automations: false, plain: true }); };
  function execute(database, automation, trigger, chain) {
    db.exec('SAVEPOINT automation');
    try {
      const { effects } = actions.run(automation.actions, trigger, { confirmed: true, name: automation.name, automationId: automation.id, options: { chain: [...chain, automation.id] } });
      if (effects.length) actions.queue({ type: 'interface', databaseId: database.id, automation: automation.name, effects }); db.exec('RELEASE automation'); update(database.id, automation.id, { lastRun: new Date().toISOString() });
    } catch (error) {
      db.exec('ROLLBACK TO automation'); db.exec('RELEASE automation'); context.reload(); const message = String(error.message || error).slice(0, 500);
      update(database.id, automation.id, { enabled: false, error: message, lastRun: new Date().toISOString() }); actions.queue({ type: 'interface', databaseId: database.id, automation: automation.name, effects: [{ type: 'notify', message: `The automation “${automation.name}” was paused: ${message}` }] });
    }
  }
  /** results: what every written database changed. */
  function after(results, { chain = [], now = Date.now() } = {}) {
    if (!chain.length) runs = 0; if (chain.length >= depthLimit) return;
    for (const { id, changes } of results) {
      if (!changes?.length) continue; const database = storage.database.metadata(id), active = (database.automations || []).filter(item => item.enabled && !chain.includes(item.id) && item.triggers.some(trigger => trigger.type !== 'schedule')); if (!active.length) continue;
      const env = writer.env(), scope = { properties: database.properties, me: env.me, now, label: () => '' }, resolver = () => storedResolver(storage, env);
      const values = (row, filter) => { const fields = filterFields(filter).filter(field => computedTypes.includes(database.properties.find(item => item.id === field)?.type)); if (!fields.length) return row.values; const source = resolver(), result = { ...row.values }; for (const field of fields) result[field] = source.get(id, row, field); return result; };
      for (const automation of active) {
        const tests = automation.triggers.map(trigger => trigger.type === 'property_value' ? { test: compileFilter(trigger.condition, scope), fields: filterFields(trigger.condition) } : null), view = automation.viewId && database.views.find(item => item.id === automation.viewId), visible = view?.filter ? compileFilter(view.filter, scope) : null;
        for (const change of changes) {
          if (change.removed || !change.after) continue;
          const hits = automation.triggers.map((trigger, index) => {
            if (trigger.type === 'page_added') return Boolean(change.inserted); if (trigger.type === 'property_edited') return !change.inserted && (trigger.property ? change.changed.includes(trigger.property) : change.changed.length > 0);
            if (trigger.type !== 'property_value') return false; const { test, fields } = tests[index], stored = fields.every(field => !computedTypes.includes(database.properties.find(item => item.id === field)?.type));
            if (stored && !change.inserted && !fields.some(field => change.changed.includes(field))) return false; return test(values(change.after, trigger.condition)) && (change.inserted || !test(values(change.before, trigger.condition)));
          });
          if (!hits.some(Boolean)) continue; const key = `${automation.id}\n${change.rowId}`;
          if (automation.match === 'all' && automation.triggers.length > 1) {
            const times = waiting.get(key) || []; hits.forEach((hit, index) => { if (hit) times[index] = now; }); waiting.set(key, times); if (waiting.size > 5000) for (const [entry, list] of waiting) if (Math.max(...list.filter(Boolean)) < now - together) waiting.delete(entry);
            if (!automation.triggers.every((_, index) => times[index] >= now - together)) continue; waiting.delete(key);
          }
          if (visible && !visible(values(change.after, view.filter))) continue; if (++runs > runLimit) return; if (!storage.database.row(id, change.rowId)) continue;
          execute(database, automation, { databaseId: id, rowId: change.rowId, pageId: change.after.pageId }, chain);
          if (!storage.database.metadata(id).automations?.find(item => item.id === automation.id)?.enabled) break;
        }
      }
    }
  }
  /** Repeating templates and scheduled automations. Returns the next due time. */
  function tick(now) {
    let nextAt = null; const later = time => { if (time !== null && (nextAt === null || time < nextAt)) nextAt = time; };
    for (const { id } of db.prepare(`SELECT id FROM databases WHERE metadata LIKE '%"repeat":%'`).all()) {
      if (!writer.exists(id)) continue;
      for (const template of storage.database.metadata(id).templates || []) {
        if (!template.repeat || template.repeat.paused) continue; const due = dueOccurrence(template.repeat, now); later(nextOccurrence(template.repeat, now)); if (due === null) continue;
        const mark = change => { const current = storage.database.metadata(id); writer.write({ id, revision: current.revision, metadata: { templates: current.templates.map(item => item.id === template.id ? { ...item, repeat: { ...item.repeat, last: new Date(now).toISOString(), ...change } } : item) } }, { internal: true, history: false, automations: false, plain: true }); }; mark({});
        db.exec('SAVEPOINT repeating'); try { const seed = `${id}/${template.id}/${dayKey({ start: dateText(due) })}`; if (!storage.database.row(id, seeded(seed))) rows.addRows(id, [{ templateId: template.id, seed, ...(template.title ? {} : { label: template.name }) }]); /* nobody names a page made on schedule: without a title pattern it is named like its template */ db.exec('RELEASE repeating'); } catch (error) { db.exec('ROLLBACK TO repeating'); db.exec('RELEASE repeating'); context.reload(); mark({ paused: true }); actions.queue({ type: 'interface', databaseId: id, automation: template.name, effects: [{ type: 'notify', message: `The repeating template “${template.name}” was paused: ${error.message}` }] }); }
      }
      for (const automation of storage.database.metadata(id).automations || []) {
        if (!automation.enabled) continue; const scheduled = automation.triggers.filter(trigger => trigger.type === 'schedule'); if (!scheduled.length) continue; for (const trigger of scheduled) later(nextOccurrence(trigger.repeat, now)); if (!scheduled.some(trigger => dueOccurrence(trigger.repeat, now) !== null)) continue;
        update(id, automation.id, { ...(automation.error ? { error: automation.error } : {}), triggers: automation.triggers.map(trigger => trigger.type === 'schedule' ? { ...trigger, repeat: { ...trigger.repeat, last: new Date(now).toISOString() } } : trigger) }); runs = 0; execute(storage.database.metadata(id), automation, { databaseId: id }, []);
      }
    }
    return nextAt;
  }
  return { after, tick, update };
}
