// What the sync knows about each kind of record: how it is taken apart, which fields are content a deletion must have
// seen, and which concurrent changes are worth showing.
import { leaf, names, object, records } from './fields.mjs';

export const shapes = {
  page: object({ presentation: object() }),
  db: object({ properties: records({ options: records({}, { key: 'name' }) }), views: records(), templates: records({ values: object() }), automations: records() }),
  row: object({ values: object({}, names) }),
  comment: object({ comments: records({ reactions: object() }) }),
  reminder: object(), inbox: object(), imports: object(), emoji: object(), react: object({ people: names }), ai: object({ messages: records() }),
  'ws:favorites': object({ value: names }), 'ws:recents': object({ value: records({}, { sorted: false }) }), 'ws:sections': object({ value: records({ ids: names }) }),
  'ws:tabs': object({ value: records({ sections: records({ ids: names }) }) }),
  'ws:home': object({ value: object({ widgets: records() }) }), 'ws:calendar': object({ value: object({ sources: records() }) }), 'ws:settings': object({ value: object({ user: object() }) }),
};
export const shapeOf = key => shapes[key] || shapes[key.slice(0, key.indexOf(':'))] || object({ value: leaf });
/** Settings that belong to one computer: folders, window zoom, whether it shows notices. */
export const localSettings = new Set(['backup', 'zoom', 'notifications']);
export const localWorkspace = new Set(['version']);
/** Notices about this computer stay on it. */
export const sharedInbox = new Set(['reminder', 'mention', 'comment', 'verification']);
/** A record without this field is known only in part. */
export const essential = { page: 'kind', row: 'pageId', db: 'properties', comment: 'kind', reminder: 'page', inbox: 'kind', emoji: 'icon', react: 'people', ai: 'id' };
/** Fields that say how something looks or when it ran: the later one wins and nobody has to know. */
const quiet = new Set(['~', 'widths', 'wrap', 'wrapped', 'order', 'visible', 'frozen', 'collapsed', 'rowHeight', 'lastRun', 'last', 'error', 'repeat', 'optionSort', 'nextUniqueId', 'source', 'color', 'limit']);
export function worthShowing(kind, path) {
  const parts = path.split('/'); if (parts.includes('~')) return false;
  if (kind === 'page') return path === 'label'; if (kind === 'row') return parts[0] === 'values' && parts.length === 2;
  if (kind === 'db') return !quiet.has(parts.at(-1)); if (kind === 'ai') return ['prompt', 'instructions'].includes(path); return kind === 'comment' && parts.at(-1) === 'text';
}
