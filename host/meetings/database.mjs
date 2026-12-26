import { randomUUID } from 'node:crypto';

// The meetings database is an ordinary Notes database made with the public notes methods. A meeting note filed in it
// is one of its rows; the properties are found by their id, so the user may rename, reorder or delete them.
export const meetingProperties = [
  { id: 'meeting-date', name: 'Date', type: 'date' },
  { id: 'meeting-attendees', name: 'Attendees', type: 'multi_select', options: [] },
  { id: 'meeting-series', name: 'Series', type: 'select', options: [] },
];
const colors = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'red', 'brown', 'gray'];
const pad = value => String(value).padStart(2, '0');
/** Local wall time, as the date property of a row stores it. */
export const localDateTime = time => { const date = new Date(time); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`; };
/** What a meeting puts into its row. */
export function meetingValues(session) {
  const event = session.calendarEvent || {};
  return {
    'meeting-date': { start: localDateTime(event.startMs || session.startedAt), ...(event.endMs ? { end: localDateTime(event.endMs) } : {}) },
    'meeting-attendees': [...new Set((session.attendees?.length ? session.attendees : event.attendees || []).map(name => String(name).trim().slice(0, 200)).filter(Boolean))].slice(0, 50),
    'meeting-series': String(session.series || (event.seriesId ? event.title : '') || '').trim().slice(0, 200) || null,
  };
}

async function patch(notes, id, change) {
  for (let attempt = 0; ; attempt++) {
    const { database } = await notes.databasePage({ id, metadataOnly: true });
    try { return await notes.databasePatch({ id, revision: database.revision, ...change(database) }); }
    catch (error) { if (attempt === 2 || !/changed elsewhere/.test(error.message)) throw error; }
  }
}

export async function createMeetingDatabase(notes, parentId) {
  const made = await notes.create({ kind: 'database', label: 'Meeting notes', ...(parentId ? { parentId } : {}) });
  await patch(notes, made.id, database => ({
    properties: [...database.properties, ...meetingProperties.filter(property => !database.properties.some(item => item.id === property.id))],
    views: [
      { ...database.views[0], name: 'All meetings', sorts: [{ property: 'meeting-date', direction: 'desc' }] },
      { id: randomUUID(), name: 'By series', type: 'table', sorts: [{ property: 'meeting-date', direction: 'desc' }], colors: [], group: { property: 'meeting-series' } },
      { id: randomUUID(), name: 'Calendar', type: 'calendar', sorts: [], colors: [], dateProperty: 'meeting-date' },
    ],
  }));
  return made.id;
}

/** Writes date, attendees and series into the row of a meeting note; new names become options. */
export async function fillMeetingRow(notes, databaseId, rowId, session) {
  const wanted = meetingValues(session);
  return patch(notes, databaseId, database => {
    const values = {}, properties = database.properties.map(property => {
      if (!Object.hasOwn(wanted, property.id) || property.type !== meetingProperties.find(item => item.id === property.id).type) return property;
      values[property.id] = wanted[property.id];
      const names = [wanted[property.id]].flat().filter(value => typeof value === 'string'), known = new Set((property.options || []).map(option => option.name));
      const missing = names.filter(name => !known.has(name));
      return missing.length ? { ...property, options: [...(property.options || []), ...missing.map((name, index) => ({ name, color: colors[((property.options || []).length + index) % colors.length] }))] } : property;
    });
    const changed = properties.some((property, index) => property !== database.properties[index]);
    return { ...(changed ? { properties } : {}), rows: [{ id: rowId, values }] };
  });
}
