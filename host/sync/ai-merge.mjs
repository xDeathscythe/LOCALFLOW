// One AI entry (skill, agent, chat) written on two computers at once. `seen` is what this computer last had, `mine` what
// it has now and `theirs` what arrived: what only one side changed is taken from that side, and messages of both stay.
import { isDeepStrictEqual } from 'node:util';

const plain = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
export const same = (a, b) => isDeepStrictEqual(plain(a), plain(b));
const field = (seen, mine, theirs) => same(mine, seen) ? theirs : mine;
function messages(seen, mine, theirs) {
  const before = new Map((seen || []).map(message => [message.id, message])), here = new Map(mine.map(message => [message.id, message])), there = new Map(theirs.map(message => [message.id, message])), result = [];
  for (const id of new Set([...there.keys(), ...here.keys()])) {
    const a = here.get(id), b = there.get(id), old = before.get(id);
    if (a && b) result.push(field(old, a, b));
    // Missing on one side: removed there when it was known before and the other side left it alone, else new.
    else if (!old || !same(a || b, old)) result.push(a || b);
  }
  return result.map((message, at) => ({ message, at })).sort((a, b) => (a.message.at || 0) - (b.message.at || 0) || a.at - b.at).map(entry => entry.message);
}
export function mergeEntry(seen, mine, theirs) {
  if (!theirs) return mine;
  const result = {};
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const value = key === 'messages' ? messages(seen?.messages, mine.messages || [], theirs.messages || []) : key === 'updatedAt' ? Math.max(mine.updatedAt || 0, theirs.updatedAt || 0) || mine.updatedAt : field(seen?.[key], mine[key], theirs[key]);
    if (value !== undefined) result[key] = value;
  }
  return result;
}
