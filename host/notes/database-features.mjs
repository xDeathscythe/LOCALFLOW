// All database abilities in one place: the database* methods of the notes store and the feature methods of src/lib/features-database.ts.
import { randomUUID } from 'node:crypto';
import { evaluateFormula, checkFormula } from './formula-language.mjs';
import { formulaTypes, matches, valuesFromFilter } from './database-engine.mjs';
import { computedTypes, formatValue, displayValue, isEmpty } from './database-values.mjs';
import { activeView, storedExport, storedPage, storedResolver, storedRow, viewRows } from './stored-page.mjs';
import { createDatabaseWriter } from './database-writer.mjs';
import { createDatabaseRows } from './database-rows.mjs';
import { createDatabaseActions } from './database-actions.mjs';
import { createDatabaseAutomations } from './database-automations.mjs';
import { createDatabaseStructure } from './database-structure.mjs';
import { createDatabaseTransfer } from './database-transfer.mjs';
import { createDatabaseHistory } from './database-history.mjs';
import { checkRepeat } from './database-schema.mjs';
import { nextOccurrence, startRepeat } from './database-schedule.mjs';

export function createDatabaseEngine(context, { label, assertUnlocked }) {
  const { storage, find, commit } = context, { db } = storage;
  const writer = createDatabaseWriter({ storage, find, commit, emit: context.emit, label, assertUnlocked, context: () => context });
  const rows = createDatabaseRows(context, writer), actions = createDatabaseActions(context, writer, rows), automations = createDatabaseAutomations(context, writer, rows, actions), structure = createDatabaseStructure(context, writer, rows), transfer = createDatabaseTransfer(context, writer, rows, structure), history = createDatabaseHistory(context, writer, rows);
  writer.useAutomations(automations);
  /** Repeat settings count from the moment they were saved; a switched on automation forgets its error. */
  function prepare(patch) {
    if (!patch.metadata || (!patch.metadata.templates && !patch.metadata.automations)) return patch; const before = storage.database.metadata(patch.id), metadata = { ...patch.metadata }, now = Date.now();
    if (Array.isArray(metadata.templates)) metadata.templates = metadata.templates.map(template => template?.repeat ? { ...template, repeat: startRepeat(template.repeat, before.templates?.find(item => item.id === template.id)?.repeat, now) } : template);
    // A renamed template renames its page, whose title the template shows.
    if (Array.isArray(metadata.templates)) { const renamed = metadata.templates.map(template => { const page = typeof template?.name === 'string' && template.name.trim() && find(template.pageId); if (!page || page.label === template.name.trim()) return null; assertUnlocked(page); page.label = label(template.name.trim()); return page.id; }).filter(Boolean); if (renamed.length) commit(renamed, false, true); }
    if (Array.isArray(metadata.automations)) metadata.automations = metadata.automations.map(automation => { if (!automation || !Array.isArray(automation.triggers)) return automation; const old = before.automations?.find(item => item.id === automation.id), next = { ...automation, triggers: automation.triggers.map((trigger, index) => trigger?.type === 'schedule' && trigger.repeat ? { ...trigger, repeat: startRepeat(trigger.repeat, old?.enabled === automation.enabled ? old?.triggers[index]?.repeat : undefined, now) } : trigger) }; if (next.enabled && !old?.enabled) delete next.error; return next; });
    return { ...patch, metadata };
  }
  const change = (id, metadata) => writer.write({ id, revision: writer.revision(id), metadata }, { internal: true, automations: false, plain: true }).revision;
  const template = (id, templateId) => { const database = writer.metadata(id), found = database.templates?.find(item => item.id === templateId); if (!found) throw new Error('Template not found.'); return { database, found }; };
  const attach = (id, item) => { item.presentation = { ...item.presentation, template: id }; (find(id).children ||= []).push(item); commit([item.id]); return item; };
  const takeEffects = () => { const list = db.prepare('SELECT seq,created,effect FROM database_effects ORDER BY seq LIMIT 500').all(), late = Date.now() - 300000; if (list.length) db.prepare('DELETE FROM database_effects WHERE seq<=?').run(list.at(-1).seq); 
    // After a restart nobody wants the confetti of yesterday: only notices, mails and webhooks are still worth something.
    return list.map(entry => ({ ...JSON.parse(entry.effect), old: entry.created < late })).map(({ old, ...entry }) => old && entry.effects ? { ...entry, effects: entry.effects.filter(effect => ['notify', 'mail'].includes(effect.type)) } : entry); };
  const methods = {
    databasePage(value) { writer.metadata(value.id); return storedPage(storage, value, writer.env()); },
    databaseRow(value) { writer.metadata(value.id); return storedRow(storage, value, writer.env()); },
    // journal: also say how to undo the change and what automations did after it; automations false: undo and redo of such a change, which must not start them again.
    databasePatch({ journal, automations: run, ...value }) { writer.metadata(value.id); const write = () => writer.write(prepare(value), run === false ? { automations: false } : {}); if (!journal) return { revision: write().revision }; const { result, undo } = writer.journaled(write); return { revision: result.revision, ...(undo ? { undo } : {}) }; },
    databaseExport(value) { writer.metadata(value.id); return storedExport(storage, value, writer.env()); },
    databaseRunButton(value) { const { confirm } = actions.button(value); if (confirm) throw new Error(`This button asks first: ${confirm.message}`); return methods.databaseRow(value).database; },
    databaseAddRow({ id, label: title, values = {}, templateId }) { const { rowIds } = rows.addRows(id, [{ label: title, values, templateId }]); return methods.databaseRow({ id, rowId: rowIds[0] }).database; },
    databasePageAction(value) {
      const { action, rowId } = value; if (action === 'add') { const result = rows.add(value); if (value.revision && value.id !== result.id) writer.metadata(value.id); return { revision: result.revision, rowId: result.rowId, pageId: result.pageId, ...(value.rows ? { rowIds: result.rowIds } : {}) }; }
      const database = writer.metadata(value.id), row = storage.database.row(value.id, rowId)?.row; if (value.revision && value.revision !== database.revision) throw new Error('This database changed elsewhere. Reload before saving.'); if (!row) throw new Error('Database row not found.');
      switch (action) {
        case 'duplicate': { const result = rows.duplicate(value.id, undefined, [rowId]); return { revision: result.revision, rowId: result.rowIds[0], pageId: result.rowIds[0] }; }
        case 'remove': return { revision: rows.remove(value.id, undefined, [rowId]).revision };
        case 'move': return { revision: rows.move(value.id, undefined, [rowId], value.targetId).revision };
        case 'run': { const { result, undo } = writer.journaled(() => actions.button({ id: value.id, rowId, propertyId: value.propertyId, confirmed: value.confirmed })); return { revision: writer.revision(value.id), ...result, ...(undo && !result.confirm ? { undo } : {}) }; }
        default: throw new Error('Invalid database action.');
      }
    },
    /** Whole databases, as earlier versions save them: turned into a patch of what differs. */
    databaseSave(value) {
      const current = writer.metadata(value.id); if (value.revision !== current.revision) throw new Error('This database changed elsewhere. Reload before saving.');
      const { rows: next, revision, id, properties, views, deletedProperties, ...rest } = value, known = new Map(structure.everyRow(id).map(row => [row.id, row])), seen = new Set(), insertRows = [], changed = [];
      if (!Array.isArray(next)) throw new Error('Invalid database.'); next.forEach((row, position) => { if (!row || typeof row.id !== 'string' || seen.has(row.id) || !row.values) throw new Error('Duplicate or missing ID.'); seen.add(row.id); const old = known.get(row.id); if (!old) insertRows.push({ ...row, position }); else if (JSON.stringify(old.values) !== JSON.stringify(row.values)) changed.push({ id: row.id, values: { ...Object.fromEntries(Object.keys(old.values).filter(key => !(key in row.values)).map(key => [key, undefined])), ...row.values } }); });
      const { nextUniqueId, ...metadata } = rest; delete metadata.id; // Settings the caller does not mention stay as they are.
      const allowed = Object.fromEntries(Object.entries(metadata).filter(([key]) => ['description', 'locked', 'linked', 'templates', 'defaultTemplate', 'automations', 'layout', 'subitems', 'dependencies', 'sprints', 'source'].includes(key)));
      writer.write({ id, revision, properties, views, metadata: allowed, rows: changed, insertRows, deleteRows: [...known.keys()].filter(row => !seen.has(row)) }, { internal: true });
      const order = db.prepare('UPDATE database_rows SET position=? WHERE database_id=? AND id=? AND position!=?'); next.forEach((row, position) => order.run(position, id, row.id, position)); return storage.database.read(id);
    },
    databaseSource({ id }) { const database = writer.metadata(id); return { ...storedPage(storage, { id, metadataOnly: true }, writer.env()).database, revision: database.revision, label: find(id).label, rowCount: db.prepare('SELECT count(*) AS count FROM database_rows WHERE database_id=?').get(id).count }; },
    databaseCount({ id, filter, pageId }) { const database = writer.metadata(id); return { count: viewRows(storage, { pageId }, writer.env(), { container: database, source: database, view: { type: 'table', filter } }).rows.length }; },
    formulaCheck({ id, expression, rowId, variables = [] }) {
      const database = writer.metadata(id), resolver = storedResolver(storage, writer.env()), names = [...variables, 'triggerPage', 'thisPage', 'targetPage', 'me', 'clickedBy'].slice(0, variables.length ? undefined : 0), check = checkFormula(String(expression ?? ''), { ...formulaTypes(database, other => resolver.database(other) || undefined), variables: names }), { detail, ...result } = check; if (check.error) return { ...result, display: '' };
      const row = rowId ? storage.database.rows(id, [rowId])[0] : storage.database.rows(id, [db.prepare('SELECT id FROM database_rows WHERE database_id=? ORDER BY position LIMIT 1').get(id)?.id].filter(Boolean))[0]; if (!row || names.length) return { type: check.type, display: '' };
      try { const value = evaluateFormula(expression, resolver.formulaScope(id, row)); return { type: check.type, value, display: formatValue({ type: 'formula' }, value) || (value === 0 ? '0' : '') }; } catch (error) { return { type: check.type, display: '', error: error.message, position: error.position ?? 0, end: error.end ?? expression.length }; }
    },
    databaseTemplateCreate({ id, name, fromRow }) {
      const database = writer.metadata(id); if (database.linked) throw new Error('Add templates in the source database.'); const row = fromRow && storage.database.rows(id, [fromRow])[0], source = row && find(row.pageId), title = String(name || (row && displayValue(row.values[rows.titleOf(database)])) || 'New template').trim().slice(0, 200), pageId = randomUUID(); let item;
      if (source) { item = rows.copyPage(source, { label: title, id: pageId }); } else { item = { id: pageId, kind: 'note', label: title, children: [], updatedAt: new Date().toISOString() }; storage.write(pageId, ''); storage.writeRich(pageId, { document: null, html: null }); }
      attach(id, item); const keep = new Set(database.properties.filter(property => !['title', 'relation', 'formula', 'rollup', 'button', 'created_time', 'created_by', 'last_edited_time', 'last_edited_by', 'unique_id'].includes(property.type) || (property.type === 'relation' && !property.inverse)).map(property => property.id));
      const value = { id: randomUUID(), pageId, name: title, values: row ? Object.fromEntries(Object.entries(row.values).filter(([key, item]) => keep.has(key) && item != null)) : {} }; return { template: value, pageId, revision: change(id, { templates: [...(database.templates || []), value] }) };
    },
    databaseTemplateDuplicate({ id, templateId }) { const { database, found } = template(id, templateId), source = find(found.pageId); if (!source) throw new Error('Template not found.'); const name = `${found.name} (copy)`.slice(0, 200), item = attach(id, rows.copyPage(source, { label: name })), { repeat, ...rest } = structuredClone(found), value = { ...rest, id: randomUUID(), pageId: item.id, name }; return { template: value, pageId: item.id, revision: change(id, { templates: database.templates.flatMap(entry => entry.id === templateId ? [entry, value] : [entry]) }) }; },
    databaseTemplateRemove({ id, templateId }) {
      const { database, found } = template(id, templateId), parent = find(id); parent.children = parent.children.filter(item => { if (item.id !== found.pageId) return true; (context.state.trash ||= []).push({ item: structuredClone(item), parentId: id, deletedAt: new Date().toISOString(), template: found }); return false; }); commit();
      return { revision: writer.write({ id, revision: database.revision, ...(database.views.some(view => view.defaultTemplate === templateId) ? { views: database.views.map(view => view.defaultTemplate === templateId ? { ...view, defaultTemplate: undefined } : view) } : {}), metadata: { templates: database.templates.filter(entry => entry.id !== templateId), ...(database.defaultTemplate === templateId ? { defaultTemplate: null } : {}) } }, { internal: true, automations: false, plain: true }).revision };
    },
    repeatNext({ repeat, from, count = 5 }) { checkRepeat(repeat); const result = []; for (let time = nextOccurrence({ ...repeat, paused: false }, from ? Date.parse(from) : Date.now()); time !== null && result.length < Math.min(50, count); time = nextOccurrence({ ...repeat, paused: false }, time)) result.push(new Date(time).toISOString()); return result; },
    databaseRowsEdit: transfer.edit, databaseCopyRows: transfer.copy, databasePasteRows: transfer.paste, databaseFill: transfer.fill, databaseImportCsv: transfer.importCsv, databaseFromTable: transfer.fromTable,
    databaseRowsMove: ({ id, revision, rowIds, targetId }) => rows.move(id, revision, rowIds, targetId), databaseRowsRemove: ({ id, revision, rowIds }) => rows.remove(id, revision, rowIds), databaseRowsDuplicate: ({ id, revision, rowIds }) => rows.duplicate(id, revision, rowIds), databaseRowsRestore: ({ id, rowIds }) => rows.restore(id, rowIds), databaseArchived: ({ id }) => rows.archived(id),
    databaseTwoWay: structure.twoWay, databaseConvertProperty(value) {
      if (value.phone) assertUnlocked(find(value.id));
      return structure.convert(value);
    }, databaseSubitems: structure.subitems, databaseDependencies: structure.dependencies, databaseSprints: structure.sprints, databaseSprintComplete: structure.sprintComplete, databaseTasks: structure.tasks,
    databaseLinked: structure.linked, databaseAddSource: structure.addSource, databaseRemoveSource: structure.removeSource, databaseDuplicate: structure.duplicate,
    /** An answer to a form view: checks what the form asks for and adds the row. */
    databaseFormSubmit({ id, viewId, values = {}, pageId }) {
      const { view, source, missing } = activeView(storage, { id, viewId }, writer.env()); if (missing || view.type !== 'form') throw new Error('Form not found.'); const form = view.form || {}; if (form.closed) throw new Error('This form is closed.');
      const property = key => source.properties.find(item => item.id === key), questions = (form.questions || source.properties.filter(item => !computedTypes.includes(item.type) && !item.readonly).map(item => ({ id: item.id, property: item.id }))).filter(question => property(question.property)), answers = {}, scope = { properties: source.properties, me: writer.me() };
      for (const question of questions) {
        // A follow-up question counts only while its condition holds for the answers above it.
        if (question.showIf && !matches(answers, question.showIf, scope)) continue; const target = property(question.property), value = values[question.property], title = question.title || target.name;
        if (isEmpty(value) || (target.type === 'checkbox' && value !== true)) { if (question.required) throw new Error(`“${title}” needs an answer.`); continue; } if (question.max && Array.isArray(value) && value.length > question.max) throw new Error(`“${title}” takes at most ${question.max} answers.`); answers[question.property] = value;
      }
      const result = rows.addRows(source.id, [{ label: answers[rows.titleOf(source)] || '', values: { ...valuesFromFilter(view.filter, source.properties, { ...scope, pageId }), ...answers } }], { view }); return { revision: result.revision, rowId: result.rowIds[0], pageId: result.rowIds[0] };
    },
    databaseHistory: history.list, databaseVersion: history.read, databaseRestoreVersion: history.restore,
    runActions: actions.pageActions,
    databaseTick({ now } = {}) { const time = now ? Date.parse(now) : Date.now(); if (!Number.isFinite(time)) throw new Error('Invalid time.'); const next = [automations.tick(time), structure.sprintTick(time)].filter(value => value !== null), effects = takeEffects().flatMap(entry => entry.type === 'interface' ? entry.effects.map(effect => ({ databaseId: entry.databaseId, automation: entry.automation, effect })) : [{ databaseId: entry.databaseId, effect: entry }]); return { effects, ...(next.length ? { nextAt: new Date(Math.min(...next)).toISOString() } : {}) }; },
    /** For the host: a webhook of an automation did not arrive. */
    databaseEffectFailed({ databaseId, automationId, error }) { if (writer.exists(databaseId)) automations.update(databaseId, automationId, { enabled: false, error: String(error).slice(0, 500) }); return true; },
  };
  /** A template page that comes back from the trash is a template again. */
  const restoreTemplate = ({ parentId, template: value }) => { if (!writer.exists(parentId)) return; const database = storage.database.metadata(parentId); if (!database.templates?.some(item => item.id === value.id)) change(parentId, { templates: [...(database.templates || []), { ...value, ...(value.repeat ? { repeat: { ...value.repeat, paused: true } } : {}) }] }); };
  return { methods, writer, restoreTemplate, rows, actions, automations, structure, transfer, activeView };
}
const storeMethods = ['databasePage', 'databaseRow', 'databasePatch', 'databaseExport', 'databaseRunButton', 'databaseAddRow', 'databasePageAction', 'databaseSave'];
/** The feature module: everything that is not already a method of the notes store. */
export const createDatabaseFeatures = context => ({
  methods: Object.fromEntries(Object.entries(context.engine.methods).filter(([name]) => !storeMethods.includes(name))),
  reads: ['databaseSource', 'databaseCount', 'formulaCheck', 'repeatNext', 'databaseCopyRows', 'databaseArchived', 'databaseHistory', 'databaseVersion'],
});
