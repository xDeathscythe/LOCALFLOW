// Keeps both sides of two-way relations in step, stops circles of sub-items and moves the dates of dependent rows.
import { readDate, weekday } from './database-values.mjs';
const listOf = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
const refOf = row => row.pageId || row.id;

/** Values of rows as they will be after a patch. Collects edits of other rows and databases. */
function createOverlay(storage) {
  const databases = new Map(), rows = new Map(), edits = new Map();
  const database = id => { if (!databases.has(id)) databases.set(id, id && storage.database.exists(id) ? storage.database.metadata(id) : null); return databases.get(id); };
  const cache = id => { if (!rows.has(id)) rows.set(id, new Map()); return rows.get(id); };
  const remember = (id, row) => { cache(id).set(row.id, row); if (row.pageId) cache(id).set(row.pageId, row); return row; };
  return {
    database, edits, remember, setDatabase: value => databases.set(value.id, value),
    row(id, ref) { const known = cache(id); if (!known.has(ref)) { const row = storage.database.rows(id, [ref])[0]; if (row) remember(id, row); else known.set(ref, null); } return known.get(ref); },
    get(id, row, property) { return edits.get(id)?.get(row.id)?.[property] ?? (edits.get(id)?.get(row.id) && property in edits.get(id).get(row.id) ? null : row.values[property]); },
    set(id, row, property, value) { if (!edits.has(id)) edits.set(id, new Map()); const values = edits.get(id).get(row.id) || {}; values[property] = value; edits.get(id).set(row.id, values); },
  };
}

/** Adds the mirrored values to a patch: returns {patch, others: [{id, rows}]}. */
export function relate(storage, patch) {
  const current = storage.database.metadata(patch.id), database = { ...current, properties: patch.properties || current.properties, ...(patch.metadata?.dependencies !== undefined ? { dependencies: patch.metadata.dependencies } : {}), ...(patch.metadata?.subitems !== undefined ? { subitems: patch.metadata.subitems } : {}) };
  const relations = database.properties.filter(property => property.type === 'relation'), dates = database.dependencies && (database.dependencies.dateProperty || database.properties.find(property => property.type === 'date')?.id);
  const touches = relations.length && ((patch.rows || []).some(row => relations.some(property => property.id in (row.values || {}))) || patch.insertRows?.length || patch.deleteRows?.length), shifts = dates && (patch.rows || []).some(row => row.values && dates in row.values);
  if (!touches && !shifts) return { patch, others: [] };
  const overlay = createOverlay(storage); overlay.setDatabase(database); const inserted = new Map((patch.insertRows || []).map(row => [row.id, { ...row, values: { ...row.values } }]));
  for (const row of inserted.values()) overlay.remember(patch.id, row);
  const explicit = new Set();
  for (const row of patch.rows || []) { explicit.add(row.id); for (const [id, value] of Object.entries(row.values || {})) overlay.set(patch.id, { id: row.id }, id, value); }
  const removedRows = new Set(patch.deleteRows || []);
  const unlink = (id, row, property, ref) => { if (id === patch.id && removedRows.has(row.id)) return; overlay.set(id, row, property, listOf(overlay.get(id, row, property)).filter(value => value !== ref && overlay.row(overlay.database(id).properties.find(item => item.id === property).target, value) !== overlay.row(overlay.database(id).properties.find(item => item.id === property).target, ref))); };
  const follow = (row, after) => {
    for (const property of relations) {
      const old = inserted.has(row.id) ? [] : listOf(row.values[property.id]); let next = after ? listOf(after(property.id)) : [];
      if (after && property.limit === 'one' && next.length > 1) { const added = next.filter(ref => !old.includes(ref)); next = [added.at(-1) ?? next.at(-1)]; overlay.set(patch.id, row, property.id, next); }
      const target = overlay.database(property.target), inverse = property.inverse && target?.properties.find(item => item.id === property.inverse && item.type === 'relation'); if (!inverse) continue;
      const resolve = refs => new Map(refs.map(ref => overlay.row(target.id, ref)).filter(Boolean).map(item => [item.id, item])), was = resolve(old), now = resolve(next), own = refOf(row);
      for (const [id, item] of was) if (!now.has(id)) unlink(target.id, item, inverse.id, own);
      for (const [id, item] of now) {
        if (target.id === patch.id && removedRows.has(id)) continue; const present = listOf(overlay.get(target.id, item, inverse.id)); if (present.includes(own) || present.includes(row.id)) { if (inverse.limit !== 'one' || present.length === 1) continue; }
        if (inverse.limit === 'one') { for (const ref of present) if (ref !== own && ref !== row.id) { const other = overlay.row(patch.id, ref); if (other) unlink(patch.id, other, property.id, refOf(item)); } overlay.set(target.id, item, inverse.id, [own]); }
        else overlay.set(target.id, item, inverse.id, [...present, own]);
      }
    }
  };
  if (touches) {
    for (const row of inserted.values()) follow(row, id => overlay.get(patch.id, row, id));
    for (const row of patch.rows || []) { const stored = overlay.row(patch.id, row.id); if (stored && !removedRows.has(row.id) && relations.some(property => property.id in (row.values || {}))) follow(stored, id => overlay.get(patch.id, stored, id)); }
    for (const id of removedRows) { const stored = overlay.row(patch.id, id); if (stored) follow(stored, null); }
    if (database.subitems) for (const [id, values] of [...(overlay.edits.get(patch.id) || [])]) if (database.subitems.parent in values) {
      const start = overlay.row(patch.id, id); if (!start || removedRows.has(id)) continue; let row = start; const seen = new Set();
      while ((row = overlay.row(patch.id, listOf(overlay.get(patch.id, row, database.subitems.parent))[0] ?? '\0'))) { if (row.id === start.id) throw new Error('A page cannot be a sub-item of itself or of its own sub-items.'); if (seen.has(row.id)) break; seen.add(row.id); }
    }
    if (database.dependencies) for (const [id, values] of overlay.edits.get(patch.id) || []) for (const property of [database.dependencies.blockedBy, database.dependencies.blocking]) { const row = overlay.row(patch.id, id); if (row && property in values && listOf(values[property]).some(ref => ref === id || ref === row.pageId)) throw new Error('A page cannot block itself.'); }
  }
  if (shifts && database.dependencies.shift !== 'none') shiftDates(overlay, database, dates, (patch.rows || []).filter(row => dates in row.values).map(row => row.id), explicit);
  // Values of new rows live in the row itself, everything else becomes a row edit.
  const own = overlay.edits.get(patch.id) || new Map(), insertRows = patch.insertRows?.map(row => { const extra = own.get(row.id); own.delete(row.id); return extra ? { ...row, values: { ...row.values, ...extra } } : row; });
  const rows = [...own].filter(([id]) => !removedRows.has(id)).map(([id, values]) => ({ id, values }));
  return { patch: { ...patch, ...(insertRows ? { insertRows } : {}), ...(rows.length || patch.rows ? { rows } : {}) }, others: [...overlay.edits].filter(([id]) => id !== patch.id).map(([id, map]) => ({ id, rows: [...map].map(([row, values]) => ({ id: row, values })) })) };
}

// ---------- dependencies ----------
const day = 86400000;
// Clock time as if it were UTC, so that moving by days never meets a change of summer time.
const wall = (text, zone) => { const date = readDate(text, zone); if (!date) return null; const local = new Date(date.time); return { time: date.day ? Date.UTC(+text.slice(0, 4), +text.slice(5, 7) - 1, +text.slice(8, 10)) : Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes()), day: date.day }; };
const wallText = (time, dayOnly) => new Date(time).toISOString().slice(0, dayOnly ? 10 : 16);
const span = value => { const start = value && wall(value.start ?? value, value.timeZone); if (!start) return null; const end = value.end && wall(value.end, value.timeZone); return { start: start.time, end: end ? end.time : start.time, days: start.day, ranged: Boolean(end) }; };
const weekend = time => weekday(new Date(time).toISOString().slice(0, 10)) > 5;
const workday = (time, direction) => { while (weekend(time)) time += direction * day; return time; };
const workdays = (from, to) => { let count = 0; for (let time = from - from % day; time <= to; time += day) if (!weekend(time)) count++; return count; };
/** Moves a range; with avoidWeekends it starts and ends on workdays and keeps its number of workdays. */
function moved(range, delta, avoid) {
  if (!delta) return range; let start = range.start + delta, end = range.end + delta; if (!avoid) return { ...range, start, end };
  const direction = delta > 0 ? 1 : -1, length = Math.max(1, workdays(range.start, range.end));
  if (direction > 0) { start = workday(start, 1); let left = length, time = start - start % day; for (; left > 1; time += day) if (!weekend(time + day)) left--; end = time + range.end % day; }
  else { end = workday(end, -1); let left = length, time = end - end % day; for (; left > 1; time -= day) if (!weekend(time - day)) left--; start = time + range.start % day; }
  return { ...range, start, end };
}
function shiftDates(overlay, database, property, edited, explicit) {
  const { blockedBy, blocking, shift = 'overlap', avoidWeekends = false } = database.dependencies, id = database.id, seen = new Set(edited);
  const current = row => span(overlay.get(id, row, property)), neighbours = (row, side) => listOf(overlay.get(id, row, side)).map(ref => overlay.row(id, ref)).filter(Boolean);
  const write = (row, range) => { const old = overlay.get(id, row, property) || {}, base = typeof old === 'object' ? { ...old } : {}; delete base.timeZone; overlay.set(id, row, property, { ...base, start: wallText(range.start, range.days), ...(range.ranged ? { end: wallText(range.end, range.days) } : {}) }); };
  // Earliest start after a blocker: the next day for whole days, else the same minute.
  const free = (blocker, days) => blocker.days || days ? blocker.end - blocker.end % day + day : blocker.end, queue = [];
  for (const rowId of edited) { const row = overlay.row(id, rowId), now = row && current(row); if (now) queue.push({ row, now, was: span(row.values[property]) }); }
  for (let steps = 0; queue.length && steps < 5000; steps++) {
    const { row, now, was, backwards } = queue.shift();
    if (!backwards) for (const next of neighbours(row, blocking)) {
      if (explicit.has(next.id) || (shift === 'keep' && seen.has(next.id))) continue; const range = current(next); if (!range) continue;
      const delta = shift === 'keep' ? was ? now.end - was.end : 0 : Math.max(0, free(now, range.days) - range.start), result = moved(range, range.days ? Math.trunc(delta / day) * day : delta, avoidWeekends);
      if (result.start === range.start && result.end === range.end) continue; seen.add(next.id); write(next, result); queue.push({ row: next, now: result, was: range });
    }
    if (shift === 'overlap' && (backwards || (was && now.start < was.start))) for (const before of neighbours(row, blockedBy)) {
      if (explicit.has(before.id)) continue; const range = current(before); if (!range) continue;
      const over = free(range, now.days) - now.start; if (over <= 0) continue; const result = moved(range, range.days ? -Math.ceil(over / day) * day : -over, avoidWeekends); seen.add(before.id); write(before, result); queue.push({ row: before, now: result, was: range, backwards: true });
    }
  }
}
