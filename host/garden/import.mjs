import { existsSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readJsonFile } from '../niwa/host/niwa-store.mjs';
import { arrange, boundsOf, placeNear, sizeOf } from '../../src/garden/geometry.mjs';
import { MAX_THOUGHTS } from './store.mjs';
import { pieces } from './text.mjs';

const LONGEST = 4000, APART = 320;
// Old titles were often cut from the start of the text.
const joined = (title = '', body = '') => !title.trim() || body.trim().startsWith(title.trim()) ? body : `${title}\n${body}`;
const placed = (list, thought) => [...list, { ...thought, ...placeNear(list, thought, sizeOf(thought)) }];
const shift = (thoughts, dx, dy) => thoughts.map(thought => ({ ...thought, x: Math.round(thought.x + dx), y: Math.round(thought.y + dy) }));

/** The thoughts of one saved page: what lay on the board, and the rest as groups to arrange. */
function contents(session) {
  const first = new Map(), { pins = [], edges = [], nodes = [], messages = [], seed = '' } = session;
  const make = (key, text, { image, link, parents = [], ...fields }) => {
    const parts = pieces(text, LONGEST), known = parents.flatMap(id => first.get(id) || []);
    const thoughts = (parts.length || !image ? parts : ['']).map(text => ({ id: randomUUID(), text, x: 0, y: 0, kind: 'thought', by: 'me', createdAt: session.updatedAt || 0, ...fields }));
    if (thoughts.length) first.set(key, thoughts[0].id);
    return thoughts.map((thought, at) => ({ ...thought, ...(at ? { parents: [thoughts[at - 1].id] } : { ...(known.length ? { parents: known } : {}), ...(image ? { image } : {}), ...(link ? { link } : {}) }) }));
  };
  const board = pins.flatMap(({ id, kind, title, body, url = '', x, y }) => {
    const text = kind === 'message' && body.trim() ? body : joined(title, body), picture = url.startsWith('localflow-asset:');
    // Pins were placed by their corner; a card was about 220 by 130.
    return make(id, !picture && url.startsWith(text.trim()) ? url : text, { x: x + 110, y: y + 65, by: kind === 'message' ? 'niwa' : 'me', ...(url ? { [picture ? 'image' : 'link']: url } : {}) });
  });
  const threads = edges.flatMap(({ id, from, to, label }) => {
    const ends = [from, to].map(pin => board.find(thought => thought.id === first.get(pin))).filter(Boolean);
    return make(id, label, { parents: [from, to], ...(ends.length === 2 ? { x: (ends[0].x + ends[1].x) / 2, y: (ends[0].y + ends[1].y) / 2 } : {}) });
  });
  const repeated = seed.trim() && [...nodes, ...pins].some(({ body }) => body?.includes(seed.trim()));
  const start = repeated ? [] : make('seed', seed, { by: session.prepared ? 'niwa' : 'me' });
  const paths = nodes.flatMap(({ id, parentId, title, body, suggested }) => make(id, joined(title, body), { by: suggested ? 'niwa' : 'me', parents: [parentId], ...(first.has(parentId) ? { verb: 'further' } : {}) }));
  // A question and its answer lie together.
  const talks = [];
  let asked;
  for (const { id, role, content, timestamp } of messages) {
    const mine = role === 'user', thoughts = make(id, content, { by: mine ? 'me' : 'niwa', createdAt: timestamp || session.updatedAt || 0, ...(mine || !asked ? {} : { parents: [asked], verb: 'ask' }) });
    if (mine || !talks.length) talks.push(thoughts); else talks.at(-1).push(...thoughts);
    asked = mine ? id : undefined;
  }
  return { board: [...board, ...threads], groups: [start, paths, ...talks].filter(group => group.length) };
}

function layOut(board, groups) {
  const kept = board.reduce(placed, []), loose = groups.flat(), at = new Map(arrange(loose, groups.map(group => group.map(({ id }) => id))).map(move => [move.id, move]));
  const rest = loose.map(thought => ({ ...thought, ...at.get(thought.id) })), above = boundsOf(kept), below = boundsOf(rest);
  const all = [...kept, ...kept.length ? shift(rest, above.x - below.x, above.y + (above.h + below.h) / 2 + APART - below.y) : rest], { x, y } = boundsOf(all);
  return shift(all, -x, -y);
}

function gardensOf(session) {
  const { board, groups } = contents(session), all = [...board, ...groups.flat()], gardens = [];
  for (let from = 0; from < all.length; from += MAX_THOUGHTS) {
    const part = new Set(all.slice(from, from + MAX_THOUGHTS)), ids = new Set([...part].map(({ id }) => id)), number = gardens.length + 1;
    const mine = list => list.filter(thought => part.has(thought)).map(({ parents, ...thought }) => { const here = parents?.filter(id => ids.has(id)); return here?.length ? { ...thought, parents: here } : thought; });
    gardens.push({
      id: `${String(session.id).replace(/[^\w-]/g, '-').slice(0, 90)}${number > 1 ? `-${number}` : ''}`, title: `${session.title || ''}${number > 1 ? ` (${number})` : ''}`,
      createdAt: Math.min(...all.map(({ createdAt }) => createdAt)), updatedAt: session.updatedAt || 0, revision: 1,
      thoughts: layOut(mine(board), groups.map(mine).filter(group => group.length)), ...(session.noteId ? { noteIds: [session.noteId] } : {}),
    });
  }
  return gardens;
}

/** Turns the pages of the earlier Brainstorm space into gardens, once. The old file stays under a new name. */
export function importPages(directory, store) {
  const folder = join(directory, 'niwa'), file = join(folder, 'brainstorm.json'), kept = join(folder, 'brainstorm-before-garden.json');
  if (!existsSync(file)) return;
  try {
    let failed;
    for (const session of readJsonFile(file).sessions || []) {
      // A page that is already here, or already removed, is never written again.
      try { for (const garden of gardensOf(session)) if (!store.known(garden.id)) store.put(garden); } catch (error) { failed = error; }
    }
    if (failed) throw failed;
    renameSync(file, existsSync(kept) ? join(folder, `brainstorm-before-garden-${Date.now()}.json`) : kept);
  } catch (error) { console.error(`Earlier Brainstorm pages are still in ${file}: ${error.message}`); }
}
