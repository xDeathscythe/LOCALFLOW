import { chartData, compileFilter, groupRows, sortRows, viewGrouping } from '~/host/notes/database-engine.mjs';
import { coerceValue } from '~/host/notes/database-values.mjs';
import { cleanView, renameOption, renamePropertiesInFormulas } from '~/host/notes/database-schema.mjs';
import type { DatabasePatch, DatabaseView, Property, PropertyType } from '~/src/lib/database';
import type { DatabaseResult, DatabaseRow } from './types';
import { isOffline, sentence } from './link/errors';
import type { Context } from './sync/context';

export type LayoutEdit = Pick<DatabasePatch, 'id' | 'revision' | 'views' | 'properties' | 'renameOption' | 'reorder' | 'rows'> & {
  templateId?: string;
};
export type Conversion = { id: string; revision: string; property: string; type: PropertyType; preview?: boolean };
type Meta = DatabaseResult['database'];
type Step = { edit: LayoutEdit; token: string; error?: string };
export type Pending = { id: string; edits: LayoutEdit[]; error?: string };
type Snapshot = { database: Meta; rows: DatabaseRow[] };

/** Rehearse only on cached rows. The host always computes the definitive result over all rows. */
export function localView(database: Meta, input: DatabaseRow[], viewId?: string) {
  const view = (database.views.find(item => item.id === viewId) ?? database.views[0]) as DatabaseView;
  const properties = database.properties as Property[], context = { properties }, test = compileFilter(view?.filter, context);
  const rows = sortRows(input.filter(row => test(row.values)), view?.sorts, context);
  const grouping = viewGrouping(view), property = properties.find(p => p.id === grouping?.property);
  const get = (row: DatabaseRow, id: string) => row.values[id];
  const groups = grouping && property ? groupRows(rows, property, grouping, get, context).map(({ rows, ...group }) =>
    ({ ...group, count: rows.length, rowIds: rows.map(row => row.id) })) : undefined;
  const chart = view?.type === 'chart' ? chartData(rows, { id: database.id, revision: database.revision, properties, views: [view], rows }, view.chart ?? { type: 'number' }, get) : undefined;
  return { database, rows, groups, total: rows.length, viewId: view?.id, chart };
}

export function applyEdit({ database, rows }: Snapshot, edit: LayoutEdit, revision: string): Snapshot {
  const { properties, renameOption: option, reorder } = edit;
  const next = { ...database };
  if (edit.views) next.views = edit.views;
  if (database.id === edit.id) {
    next.revision = revision;
    if (properties) {
      const deleted = new Set(database.properties.filter(p => !properties.some(item => item.id === p.id)).map(p => p.id));
      const renamed = new Map<string, string>();
      for (const p of properties) {
        const old = database.properties.find(item => item.id === p.id);
        if (old && old.name !== p.name) renamed.set(old.name, p.name);
      }
      next.properties = renamePropertiesInFormulas(properties, renamed);
      if (deleted.size) next.views = next.views.map(v => v.sourceId && v.sourceId !== edit.id ? v : cleanView(v, (id: string) => !deleted.has(id)));
    }
    if (option) {
      const { property, from, to } = option;
      next.properties = next.properties.map(p => p.id !== property ? p : { ...p, options: p.options?.map(o => o.name === from ? { ...o, name: to } : o) });
      const renamed = renameOption({ id: database.id, properties: next.properties, views: next.views }, property, from, to);
      next.views = renamed.views; next.properties = renamed.properties;
      const swap = (value: unknown) => value === from ? to : value;
      rows = rows.map(row => {
        const value = row.values[property];
        return { ...row, values: { ...row.values, [property]: Array.isArray(value) ? value.map(swap) : swap(value) } };
      });
    }
    if (edit.rows) rows = rows.map(row => ({ ...row, values: { ...row.values, ...edit.rows?.find(r => r.id === row.id)?.values } }));
    if (reorder) {
      const item = rows.find(r => r.id === reorder.id), rest = rows.filter(r => r !== item);
      const at = rest.findIndex(r => r.id === (reorder.beforeId ?? reorder.afterId));
      if (item && at >= 0) { rest.splice(at + Number(!!reorder.afterId), 0, item); rows = rest; }
    }
  } else if (next.container?.id === edit.id) next.container = { ...next.container, revision };
  return { database: next, rows };
}

export function sampleConversion(snapshot: Snapshot, request: Conversion) {
  let lost = 0;
  const { property, type } = request, old = snapshot.database.properties.find(p => p.id === property) as Property;
  const rows = snapshot.rows.map(row => {
    const value = coerceValue({ type }, row.values[property], old);
    if (value == null && row.values[property] != null) lost++;
    return { ...row, values: { ...row.values, [property]: value } };
  });
  return { rows, lost };
}

/** A chain can advance only from its own predecessor's receipt. A lost receipt stops the chain.
 * Never replace the computer's revision with one read after an unrelated edit. */
export function layoutQueue({ values, link, newId }: Context, update: (id: string, applied?: Step) => void) {
  const key = () => 'layoutEdits:' + values.get('hostId', '');
  const read = (scope = key()) => values.get<Step[]>(scope, []);
  const busy = new Set<string>();
  const push = async (id: string) => {
    const scope = key(), hostId = link.pairing()?.hostId;
    if (busy.has(id) || !hostId || scope !== 'layoutEdits:' + hostId) return;
    busy.add(id);
    try {
      while (scope === key() && link.state.get().phase === 'online') {
        const step = read().find(s => s.edit.id === id);
        if (!step || step.error) break;
        try {
          const { value } = await link.call<{ revision: string }>(step.edit.templateId ? 'database.templateRow' : 'database.patch', step.edit, { hostId });
          if (!value?.revision) throw new Error('The computer did not confirm this change.');
          values.set(scope, read(scope).filter(s => s.token !== step.token).map(s => s.edit.revision === step.token ?
            { ...s, edit: { ...s.edit, revision: value.revision } } : s));
          if (scope === key()) update(id, { ...step, token: value.revision });
        } catch (error) {
          if (!isOffline(error)) {
            values.set(scope, read(scope).map(s => s.token === step.token ? { ...s, error: sentence(error) } : s));
            if (scope === key()) update(id);
          }
          break;
        }
      }
    } finally { busy.delete(id); }
  };
  return {
    project(snapshot: Snapshot, holder: string, viewId?: string, unfiltered = false): Partial<DatabaseResult> {
      const steps = read().filter(s => [holder, snapshot.database.id].includes(s.edit.id));
      const pending: Pending[] = [...new Set(steps.map(s => s.edit.id))].map(id => {
        const chain = steps.filter(s => s.edit.id === id);
        return { id, edits: chain.map(s => s.edit), error: chain.find(s => s.error)?.error };
      });
      let preview = snapshot;
      for (const step of steps) {
        const revision = step.edit.id === preview.database.id ? preview.database.revision : preview.database.container?.revision;
        if (!step.error && step.edit.revision === revision) preview = applyEdit(preview, step.edit, step.token);
      }
      if (preview === snapshot) return { pending };
      if (unfiltered) return { pending, ...preview };
      return { pending, ...localView(preview.database, preview.rows, viewId) };
    },
    async editLayout(edit: LayoutEdit) {
      const steps = read(), last = steps.filter(s => s.edit.id === edit.id).at(-1);
      if (!edit.revision) throw new Error('Open the database before editing it.');
      // A sheet opened in another pane can still hold an older local revision. Keep that
      // edit for review but never attach it to the newer chain automatically.
      const error = last && last.token !== edit.revision ? 'Another edit was saved first. Compare both changes.' : undefined;
      values.set(key(), [...steps, { edit, token: newId('layout'), error }]);
      update(edit.id);
      await push(edit.id);
    },
    resolveLayout(id: string, discard: boolean) {
      if (busy.has(id)) return;
      values.set(key(), read().flatMap(s => s.edit.id !== id ? [s] : discard ? [] : [{ ...s, error: undefined }]));
      update(id); if (!discard) void push(id);
    },
    resume() { for (const id of new Set(read().map(s => s.edit.id))) void push(id); },
  };
}
