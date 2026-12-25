// Changes to the properties of a database that several places offer: add, duplicate, delete, hide, change type.
import type { Property, PropertyType } from '../../../lib/database';
import { errorText, store, toast } from './api';
import { cleanView, newProperty, orderedProperties } from './model';
import type { LoadedApi } from './useDatabase';

export function addProperty(db: LoadedApi, type: PropertyType, name?: string, place?: { id: string; after: boolean }, extra: Partial<Property> = {}) {
  const property = { ...newProperty(type, db.database, name?.trim() || undefined), ...extra };
  void db.editSource(database => ({ properties: [...database.properties, property] }), 'Add property').then(() => db.editViews(views => views.map(view => {
    if (view.id !== db.view.id) return view.visible ? view : view; const order = orderedProperties({ properties: [...db.database.properties, property] }, view).map(value => value.id).filter(id => id !== property.id), at = place ? order.indexOf(place.id) + (place.after ? 1 : 0) : order.length; order.splice(Math.max(0, at), 0, property.id);
    return { ...view, order, ...(view.visible ? { visible: [...view.visible, property.id] } : {}) };
  })));
  if (['relation', 'rollup', 'formula', 'button'].includes(type)) db.setSettings({ pane: 'property', id: property.id });
  return property;
}
export function duplicateProperty(db: LoadedApi, original: Property) {
  let name = `${original.name} (copy)`, count = 1; while (db.database.properties.some(property => property.name === name)) name = `${original.name} (copy ${++count})`;
  const copy: Property = { ...structuredClone(original), id: crypto.randomUUID(), name, inverse: undefined };
  void db.editSource(database => ({ properties: [...database.properties, copy], ...(['formula', 'rollup', 'button'].includes(copy.type) ? {} : { copyProperty: { from: original.id, to: copy.id } }) }), 'Duplicate property').then(() => db.editViews(views => views.map(view => { if (view.id !== db.view.id) return view; const order = orderedProperties({ properties: [...db.database.properties, copy] }, view).map(value => value.id).filter(id => id !== copy.id); order.splice(order.indexOf(original.id) + 1, 0, copy.id); return { ...view, order, ...(view.visible ? { visible: [...view.visible, copy.id] } : {}) }; })));
}
export function removeProperty(db: LoadedApi, property: Property) {
  const id = property.id, source = db.database.id, remove = () => db.patchStructure(source, database => ({ properties: database.properties.filter(value => value.id !== id), ...(source === db.holder ? { views: database.views.map(view => cleanView(view, id)) } : {}) }));
  const views = db.container.views; if (db.settings?.id === id) db.setSettings(null);
  void remove().then(async () => { if (source !== db.holder) await db.editViews(views => views.map(view => view.sourceId === source ? cleanView(view, id) : view)); const restore = async () => { await db.write(source, revision => window.localflow.notesDatabasePatch({ id: source, revision, restoreProperty: id })); await db.patchStructure(db.holder, () => ({ views })); }; db.record({ label: `Delete ${property.name}`, undo: restore, redo: remove }); toast(`${property.name} was deleted`, false, { label: 'Undo', run: () => void db.undo() }); }, () => {});
}
export const hideProperty = (db: LoadedApi, property: Property) => db.saveView({ visible: db.properties.filter(value => value.id !== property.id).map(value => value.id) }, undefined, 'Hide property');
export const setVisible = (db: LoadedApi, ids: string[]) => db.saveView({ visible: ids });
/** Changes the type of a column. Values that do not fit are counted first and asked about. */
export async function convertProperty(db: LoadedApi, property: Property, type: PropertyType) {
  if (type === property.type) return; const id = db.database.id;
  const run = async () => { try { await db.write(id, revision => store('databaseConvertProperty', { id, revision, property: property.id, type })); if (['relation', 'rollup', 'formula', 'button'].includes(type)) db.setSettings({ pane: 'property', id: property.id }); } catch { /* Shown above the view. */ } };
  try {
    const preview = await db.write(id, revision => store('databaseConvertProperty', { id, revision, property: property.id, type, preview: true }));
    if (preview.lost) db.setAsking({ message: `${preview.lost} ${preview.lost === 1 ? 'value does' : 'values do'} not fit the new type and will be emptied.`, confirmLabel: 'Change type', danger: true, run: () => void run() }); else await run();
  } catch (error) { toast(errorText(error), true); }
}
