// The steps of buttons and automations. Notes are changed here; what the interface or the host has to do is returned as an effect.
import { FormulaPage, evaluateFormula } from './formula-language.mjs';
import { storedResolver, viewRows } from './stored-page.mjs';
import { coerceValue, computedTypes, dateText, dayText, displayValue, formatDate, formatValue } from './database-values.mjs';
import { withOptions } from './database-rows.mjs';
const listOf = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
const plain = value => value instanceof FormulaPage ? { page: value.id, name: value.name } : Array.isArray(value) ? value.map(plain) : value;

export function createDatabaseActions(context, writer, rows) {
  const { storage, find } = context;
  /** Effects the host works off, with or without an open window. */
  const queue = effect => { storage.db.prepare('INSERT INTO database_effects(created,effect) VALUES(?,?)').run(Date.now(), JSON.stringify(effect)); };
  const editable = (database, id) => { const property = database.properties.find(item => item.id === id); if (!property || property.readonly || computedTypes.includes(property.type)) throw new Error('Invalid action property.'); return property; };

  /** trigger: {databaseId?, rowId?, pageId?}. Returns {effects, confirm?}; an error undoes everything through the caller's transaction. */
  function run(actions, trigger, { confirmed = false, name = '', automationId, options = {} } = {}) {
    const questions = actions.filter(action => action.type === 'confirm');
    if (questions.length && !confirmed) { const text = questions.map(question => question.message).filter(Boolean).join('\n\n') || 'Run this button?'; return { effects: [], confirm: { message: text, ...(questions[0].confirmLabel ? { confirmLabel: questions[0].confirmLabel } : {}), ...(questions[0].cancelLabel ? { cancelLabel: questions[0].cancelLabel } : {}) } }; }
    const effects = [], variables = Object.create(null), me = writer.me(), started = new Date(); started.setSeconds(0, 0);
    const day = { start: dayText(started) }, time = { start: dateText(started.getTime()) }, person = [{ id: 'me', name: me.name }];
    // Read again for every step: an earlier one may have changed the page.
    const scope = () => {
      const resolver = storedResolver(storage, writer.env()), entry = trigger.databaseId && trigger.rowId ? resolver.fetch(trigger.databaseId, [trigger.rowId])[0] : undefined, database = trigger.databaseId ? resolver.database(trigger.databaseId) : undefined;
      const base = entry ? resolver.formulaScope(trigger.databaseId, entry.row) : { prop: name => { throw new Error(`Unknown property: ${name}`); }, has: () => false, now: resolver.now, me: person[0], page: trigger.pageId ? new FormulaPage(trigger.pageId, () => find(trigger.pageId)?.label, () => null) : undefined };
      return { resolver, database, row: entry?.row, base, page: base.page };
    };
    const names = (state, target) => ({ ...variables, triggerPage: state.page ?? null, thisPage: state.page ?? null, ...(target ? { targetPage: target } : {}), me: person[0], clickedBy: person[0] });
    const compute = (state, expression, target) => { if (!expression) throw new Error('Write a formula for this action.'); return evaluateFormula(expression, { ...state.base, variables: names(state, target) }, { raw: true }); };
    const source = (state, binding, target) => {
      switch (binding.kind) {
        case 'now': return time; case 'today': return day; case 'me': return person; case 'clear': return null;
        case 'property': { const property = state.database?.byId.get(binding.property); if (!property || !state.row) throw new Error('Source property is missing.'); return state.resolver.get(trigger.databaseId, state.row, binding.property) ?? null; }
        case 'formula': return compute(state, binding.expression, target);
        case 'variable': { const all = names(state, target); if (!Object.hasOwn(all, binding.name)) throw new Error(`Unknown variable: ${binding.name}`); return all[binding.name]; }
        case 'add': case 'remove': return binding.expression ? compute(state, binding.expression, target) : binding.property ? source(state, { ...binding, kind: 'property' }) : binding.name ? source(state, { ...binding, kind: 'variable' }) : bound(binding.value);
        default: return bound(binding.value);
      }
    };
    const bound = value => value?.me ? person : value?.now ? time : value?.relative === 'today' ? day : value;
    const origin = (state, binding) => binding.kind === 'property' || (binding.kind !== 'value' && binding.property) ? state.database?.byId.get(binding.property) : undefined;
    /** Values for one target row. */
    const valuesFor = (state, database, values, row, options) => {
      const result = {};
      for (const [id, binding] of Object.entries(values)) {
        const property = editable(database, id), target = row && state.resolver.database(database.id) ? new FormulaPage(row.pageId || row.id, () => row.values[database.properties.find(item => item.type === 'title').id], name => state.resolver.forFormula(database.id, row, state.resolver.database(database.id).byName.get(name)), database.id) : undefined;
        const raw = source(state, binding, target), from = origin(state, binding), title = text => storage.db.prepare('SELECT id,json_extract(payload,?) AS title,json_extract(payload,\'$.pageId\') AS page FROM database_rows WHERE database_id=? AND json_extract(payload,?)=? LIMIT 1').get(titlePath(property.target), property.target, titlePath(property.target), text)?.page;
        let value = binding.kind === 'value' && (raw === undefined || raw === '') ? raw ?? null : coerceValue(property, plain(raw), from && !['formula', 'rollup'].includes(from.type) ? from : undefined, { page: property.type === 'relation' && storage.database.exists(property.target) ? title : undefined, label: ref => state.resolver.label(from?.target, ref) });
        if (binding.kind === 'add' || binding.kind === 'remove') {
          const old = result[id] ?? row?.values[id], same = (a, b) => typeof a === 'object' || typeof b === 'object' ? (a.id && a.id === b.id) || displayValue(a) === displayValue(b) : a === b;
          if (property.type === 'number') value = (Number(old) || 0) + (binding.kind === 'add' ? 1 : -1) * (Number(value) || 0);
          else if (property.type === 'text' || property.type === 'title') value = binding.kind === 'add' ? [displayValue(old), displayValue(value)].filter(Boolean).join(property.type === 'title' ? ' ' : '\n') : displayValue(old).split(displayValue(value)).join('');
          else if (['multi_select', 'person', 'files', 'relation'].includes(property.type)) value = binding.kind === 'add' ? [...listOf(old), ...listOf(value).filter(item => !listOf(old).some(entry => same(entry, item)))] : listOf(old).filter(entry => !listOf(value).some(item => same(entry, item)));
          else if (binding.kind === 'remove') value = displayValue(old) === displayValue(value) ? null : old;
        }
        if (['select', 'multi_select', 'status'].includes(property.type)) { if (!options.has(id)) options.set(id, new Set()); for (const name of listOf(value)) if (typeof name === 'string') options.get(id).add(name); }
        result[id] = value ?? null;
      }
      return result;
    };
    const titlePath = id => `$.values.${JSON.stringify(storage.database.metadata(id).properties.find(item => item.type === 'title').id)}`;
    const patch = (database, changes, options) => { if (!changes.length) return; const current = storage.database.metadata(database.id), properties = withOptions(current.properties, options); writer.write({ id: database.id, revision: current.revision, ...(properties !== current.properties ? { properties } : {}), rows: changes }, { ...runOptions, internal: properties !== current.properties }); };
    const runOptions = options;
    /** Pages an action works on: a variable, a filter, or the trigger page. */
    const targets = (state, action) => {
      if (action.variable) { const found = listOf(names(state)[action.variable]); if (!found.length && !Object.hasOwn(variables, action.variable)) throw new Error(`Unknown variable: ${action.variable}`); const groups = new Map(); for (const page of found) if (page instanceof FormulaPage && page.db) { if (!groups.has(page.db)) groups.set(page.db, []); groups.get(page.db).push(page.id); } return [...groups].map(([id, ids]) => ({ database: storage.database.metadata(id), rows: storage.database.rows(id, ids) })); }
      if (!action.databaseId) { if (!state.row) throw new Error('This action needs a page of a database.'); return [{ database: storage.database.metadata(trigger.databaseId), rows: [state.row] }]; }
      const database = writer.metadata(action.databaseId), view = { type: 'table', filter: action.filter }; const found = viewRows(storage, { pageId: state.page?.id, variables: Object.fromEntries(Object.entries(names(state)).map(([key, value]) => [key, plain(value)])) }, writer.env(), { container: database, view, source: database }).rows;
      return [{ database, rows: found }];
    };
    const textOf = value => value instanceof FormulaPage ? value.name : Array.isArray(value) ? value.map(textOf).join(', ') : value && typeof value === 'object' && 'start' in value ? formatDate(value, { dateFormat: 'full' }) : displayValue(plain(value));
    /** Fills {{name}} in the texts of an action. */
    const fill = (state, action, text, change = value => value) => String(text ?? '').replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (full, key) => {
      if (Object.hasOwn(action.values || {}, key)) return change(textOf(source(state, action.values[key]))); const all = { ...names(state), today: day, now: time }; if (Object.hasOwn(all, key)) return change(textOf(all[key]));
      const property = state.database?.byName.get(key); return property && state.row ? change(formatValue(property, plain(state.resolver.get(trigger.databaseId, state.row, property.id)), { label: ref => state.resolver.label(property.target, ref) })) : full;
    });
    for (const action of actions) {
      const state = scope();
      switch (action.type) {
        case 'confirm': break;
        case 'define': if (['triggerPage', 'thisPage', 'targetPage', 'me', 'current', 'index'].includes(action.name)) throw new Error(`"${action.name}" cannot be used as a name.`); variables[action.name] = compute(state, action.expression); break;
        case 'add_row': {
          const database = writer.metadata(action.databaseId || trigger.databaseId), options = new Map(), values = valuesFor(state, database, action.values, undefined, options), title = rows.titleOf(database), properties = withOptions(database.properties, options);
          if (properties !== database.properties) writer.write({ id: database.id, revision: database.revision, properties }, { ...runOptions, internal: true, automations: false });
          const added = rows.addRows(database.id, [{ ...(title in values ? { label: values[title] } : {}), values, templateId: action.templateId }], { options: runOptions });
          if (action.as) { const { resolver } = scope(), entry = resolver.fetch(database.id, added.rowIds)[0]; variables[action.as] = resolver.formulaScope(database.id, entry.row).page; } break;
        }
        case 'edit_row': case 'edit_pages': {
          if (action.type === 'edit_pages' && !action.databaseId && !action.variable) throw new Error('Choose a database for this action.');
          for (const target of targets(state, action.type === 'edit_row' ? {} : action)) { const options = new Map(); patch(target.database, target.rows.map(row => ({ id: row.id, values: valuesFor(state, target.database, action.values, row, options) })), options); } break;
        }
        case 'archive_pages': for (const target of targets(state, action)) rows.remove(target.database.id, undefined, target.rows.map(row => row.id), runOptions); break;
        case 'notify': effects.push({ type: 'notify', message: fill(state, action, action.message).slice(0, 2000) || name || 'Done' }); break;
        case 'confetti': effects.push({ type: 'confetti' }); break;
        case 'insert_blocks': effects.push({ type: 'insert_blocks', position: action.position, content: rows.dynamic().document(action.content) }); break;
        case 'open': {
          if (action.url) { const url = fill(state, action, action.url, encodeURIComponent).trim(), full = /^[a-z][a-z\d+.-]*:/i.test(url) ? url : `https://${url}`; if (!['http:', 'https:', 'mailto:', 'tel:', 'localflow-note:'].includes(URL.canParse(full) ? new URL(full).protocol : '')) throw new Error('This is not a web address.'); effects.push({ type: 'open', url: full }); break; }
          const page = action.variable ? listOf(names(state)[action.variable])[0] : undefined, pageId = action.variable ? page?.id : action.pageId || state.page?.id; if (!pageId || !find(pageId)) throw new Error('The page to open is missing.'); effects.push({ type: 'open', pageId }); break;
        }
        case 'mail': {
          const address = text => { const list = fill(state, action, text).split(/[,;\s]+/).filter(Boolean); if (list.some(item => !/^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(item))) throw new Error('Enter a valid mail address.'); return list.map(item => encodeURIComponent(item).replace(/%40/g, '@')).join(','); };
          const to = address(action.to), query = [['cc', action.cc && address(action.cc)], ['bcc', action.bcc && address(action.bcc)], ['subject', action.subject && encodeURIComponent(fill(state, action, action.subject))], ['body', action.message && encodeURIComponent(fill(state, action, action.message).replace(/\r?\n/g, '\r\n'))]].filter(([, value]) => value).map(([key, value]) => `${key}=${value}`).join('&');
          const draft = `mailto:${to}${query ? `?${query}` : ''}`;
          // Sent by the host through the own mail server (Settings → Connections → Mail); without one the draft opens.
          if (action.send) { const plain = text => text ? fill(state, action, text) : ''; queue({ type: 'mail-send', draft, name, ...(trigger.databaseId && automationId ? { databaseId: trigger.databaseId, automationId } : {}), mail: { to: plain(action.to), cc: plain(action.cc), bcc: plain(action.bcc), replyTo: plain(action.replyTo), senderName: plain(action.senderName), subject: plain(action.subject), message: plain(action.message) } }); break; }
          effects.push({ type: 'mail', url: draft }); break;
        }
        case 'slack': {
          const message = fill(state, action, action.message || '').slice(0, 39000); if (!message.trim()) throw new Error('Write the Slack message.');
          queue({ type: 'slack', text: message, channel: fill(state, action, action.channel || '').trim(), name, ...(trigger.databaseId && automationId ? { databaseId: trigger.databaseId, automationId } : {}) }); break;
        }
        case 'webhook': {
          const url = fill(state, action, action.url, encodeURIComponent).trim(); let target; try { target = new URL(url); } catch { throw new Error('Enter the full web address of the webhook.'); } if (!['http:', 'https:'].includes(target.protocol)) throw new Error('A webhook needs an http or https address.');
          const properties = state.row ? Object.fromEntries((action.properties || []).map(id => state.database.byId.get(id)).filter(Boolean).map(property => { const value = plain(state.resolver.get(trigger.databaseId, state.row, property.id)) ?? null; return [property.name, property.type === 'relation' ? listOf(value).map(id => ({ page: id, name: state.resolver.label(property.target, id) })) : value]; })) : {};
          for (const [key, binding] of Object.entries(action.values)) properties[key] = plain(source(state, binding)) ?? null;
          queue({ type: 'webhook', url, typed: !/\{\{/.test(action.url), headers: (action.headers || []).map(header => ({ name: header.name, value: fill(state, action, header.value).replace(/[\r\n]+/g, ' ') })), ...(trigger.databaseId && automationId ? { databaseId: trigger.databaseId, automationId } : {}), name,
            body: { source: automationId ? 'automation' : 'button', name, sentAt: new Date().toISOString(), ...(trigger.databaseId ? { database: { id: trigger.databaseId, name: find(trigger.databaseId)?.label || '' } } : {}), ...(state.page ? { page: { id: state.page.id, title: state.page.name, link: `localflow-note://${state.page.id}` } } : {}), properties } }); break;
        }
        default: throw new Error('Unsupported button action.');
      }
    }
    return { effects };
  }
  function button({ id, rowId, propertyId, revision, confirmed }) {
    const database = writer.metadata(id); if (revision !== undefined && database.revision !== revision) throw new Error('This database changed. Reload before running the button.');
    const row = storage.database.row(id, rowId)?.row, property = database.properties.find(item => item.id === propertyId && item.type === 'button'); if (!row || !property?.actions?.length) throw new Error('Configure this button first.');
    return run(property.actions, { databaseId: id, rowId, pageId: row.pageId }, { confirmed, name: property.buttonLabel || property.name });
  }
  /** Buttons on a page. A page that is a row of a database can use its properties. */
  function pageActions({ pageId, actions, confirmed, name }) {
    const parent = pageId && context.parentOf(pageId), row = parent?.kind === 'database' ? storage.database.rows(parent.id, [pageId])[0] : undefined;
    return run(actions, { pageId, ...(row ? { databaseId: parent.id, rowId: row.id } : {}) }, { confirmed, name });
  }
  return { run, button, pageActions, queue };
}
