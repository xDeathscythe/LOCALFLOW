import { readFileSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';
import { Type } from 'typebox';
import { Value } from 'typebox/value';
import { arrange, boundsOf, groupsOf, placeNear, sizeOf } from '../../src/garden/geometry.mjs';
import assetPaths from '../notes/asset-path.cjs';
import { findEchoes } from './echoes.mjs';
import { address, plainPage, tidyPage } from './page.mjs';
import { gatherPrompt, growPrompt, readPrompt, writePrompt } from './prompts.mjs';
import { MAX_THOUGHTS } from './store.mjs';
import { alike, clip } from './text.mjs';

const text = Type.String(), object = properties => Type.Object(properties, { additionalProperties: false });
const seen = { whole: text, tension: text, missing: text }, sentences = reply => ({ whole: clip(reply.whole, 500), tension: clip(reply.tension, 500), missing: clip(reply.missing, 500) });
const replies = {
  grow: object({ thoughts: Type.Array(text) }),
  gather: object({ groups: Type.Array(object({ name: text, line: text, ids: Type.Array(text) })), ...seen }),
  read: object({ groups: Type.Array(object({ id: text, name: text, line: text })), ...seen }),
  write: object({ title: text, content: text }),
};
const most = { further: 3, challenge: 2, turn: 2, question: 1, combine: 1, ask: 4 };
const mimes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const own = thought => thought.kind !== 'moss';
const mean = points => ({ x: points.reduce((sum, { x }) => sum + x, 0) / points.length, y: points.reduce((sum, { y }) => sum + y, 0) / points.length });

// Shortens every thought evenly until the whole material fits in one request.
function fit(build) {
  for (let room = 4000; ; room /= 2) { const material = JSON.stringify(build(Math.floor(room))); if (material.length <= 90000 || room < 40) return material; }
}
const describe = (thought, room) => ({
  text: clip(thought.text, room), ...(thought.by === 'niwa' ? { from: 'niwa' } : {}), ...(thought.strong ? { important: true } : {}),
  ...(thought.link && thought.link.length <= room ? { link: thought.link } : {}), ...(thought.source ? { fromPage: thought.source.label } : {}),
});

/** Stormy's part of the garden. Nothing here runs unless the owner asks. */
export function createNiwa({ directory, store, notes, generate, now }) {
  async function ask(kind, material, prompt, pictures = []) {
    let answer, reply;
    try { answer = await generate({ skill: 'ask', isolated: true, text: material, prompt, images: pictures, outputSchema: replies[kind], timeoutMs: kind === 'write' ? 230000 : 180000 }); }
    catch (error) {
      if (error.code === 'NOT_CONNECTED') throw Object.assign(new Error('Connect Codex in Settings, then ask Stormy again.'), { code: error.code });
      throw new Error(`Stormy could not finish this. ${error.message}`);
    }
    try { reply = JSON.parse(answer); } catch { /* checked below */ }
    if (!Value.Check(replies[kind], reply)) throw new Error('Stormy’s answer could not be read. Try again.');
    return reply;
  }
  // Without the pixels a picture is only a file name to the model.
  function picturesOf(thoughts) {
    return thoughts.filter(thought => thought.image).slice(0, 4).flatMap(({ id, image }, at) => {
      try {
        const path = assetPaths.resolveAsset(join(directory, 'notes'), image), mime = mimes[extname(path).toLowerCase()];
        return mime && statSync(path).size <= 10_000_000 ? [{ id, title: `picture ${at + 1}`, url: `data:${mime};base64,${readFileSync(path).toString('base64')}` }] : [];
      } catch { return []; } // A picture that was deleted since must not block the thought.
    });
  }
  const pictured = (pictures, thought, room) => { const picture = pictures.find(({ id }) => id === thought.id); return { ...describe(thought, room), ...(picture ? { picture: picture.title } : {}) }; };
  const send = pictures => pictures.map(({ title, url }) => ({ title, url }));
  const enough = garden => { if (garden.thoughts.filter(own).length < 3) throw new Error('Add a few more thoughts first. Stormy needs at least three to see how they belong together.'); };

  async function grow({ id, ids, verb, text: request = '' }) {
    const before = store.get(id), picked = before.thoughts.filter(thought => ids.includes(thought.id));
    if (verb === 'ask' && !request.trim()) throw new Error('Say or write what you want to ask.');
    if (picked.length < ({ ask: 0, combine: 2 }[verb] ?? 1)) throw new Error(verb === 'combine' ? 'Choose at least two thoughts to combine.' : 'Choose a thought first.');
    if (before.thoughts.length >= MAX_THOUGHTS) throw new Error('This garden is full. Remove some thoughts before asking for more.');
    const groups = groupsOf(before.thoughts), byId = new Map(before.thoughts.map(thought => [thought.id, thought]));
    const near = new Set(groups.filter(group => group.some(id => ids.includes(id))).flat().filter(id => !ids.includes(id)));
    const query = [request, ...picked.map(thought => thought.text)].join('\n').trim().slice(0, 8000), pictures = picturesOf(picked);
    const pages = query ? await findEchoes(notes, query, before) : [];
    const material = fit(room => ({
      title: before.title,
      picked: picked.map(thought => pictured(pictures, thought, room)),
      beside: [...near].map(id => describe(byId.get(id), Math.min(room, 400))),
      elsewhere: groups.filter(group => !group.some(id => ids.includes(id))).map(group => group.map(id => clip(byId.get(id).text, Math.min(room, 160)))),
      notes: pages.map(({ label, quote }) => ({ page: label, quote })),
    }));
    const reply = await ask('grow', material, growPrompt(verb, request.trim()), send(pictures));
    const added = [];
    const garden = store.change(id, ({ thoughts }) => {
      // Parents may have moved or gone while Stormy was thinking.
      const present = new Set(thoughts.map(thought => thought.id)), parents = picked.map(thought => thought.id).filter(id => present.has(id));
      const anchor = picked.length ? mean(picked.map(thought => thoughts.find(({ id }) => id === thought.id) || thought)) : boundsOf(thoughts);
      for (const text of reply.thoughts.map(text => text.trim())) {
        if (added.length >= most[verb] || thoughts.length >= MAX_THOUGHTS) break;
        // Much longer than asked for means it is not one thought.
        if (!text || text.length > 600 || thoughts.some(thought => alike(thought.text, text))) continue;
        const moss = { id: randomUUID(), text, kind: 'moss', by: 'niwa', createdAt: now(), verb, ...(parents.length ? { parents } : {}) };
        thoughts = [...thoughts, { ...moss, ...placeNear(thoughts, anchor, sizeOf(moss)) }]; added.push(moss.id);
      }
      if (!added.length) throw new Error('Stormy had nothing new to add here. Ask again, or start from another thought.');
      return { thoughts };
    });
    return { garden, added };
  }

  async function gather({ id }) {
    const before = store.get(id); enough(before);
    // Moss and quotes from Notes stay with the thought they came from, so Stormy sorts only the rest.
    const parentOf = (thought, present) => thought.kind === 'thought' ? undefined : thought.parents?.find(id => id !== thought.id && present.has(id));
    const everyone = new Set(before.thoughts.map(thought => thought.id)), loose = before.thoughts.filter(thought => !parentOf(thought, everyone));
    const names = new Map(loose.map((thought, at) => [`t${at + 1}`, thought.id])), pictures = picturesOf(loose);
    const reply = await ask('gather', fit(room => ({ title: before.title, thoughts: loose.map((thought, at) => ({ id: `t${at + 1}`, ...pictured(pictures, thought, Math.min(room, 1000)) })) })), gatherPrompt, send(pictures));
    let moves;
    const garden = store.change(id, ({ thoughts, revision }) => {
      const byId = new Map(thoughts.map(thought => [thought.id, thought])), children = Map.groupBy(thoughts, thought => parentOf(thought, byId)), used = new Set();
      const family = id => !byId.has(id) || used.has(id) ? [] : (used.add(id), [id, ...(children.get(id) || []).flatMap(child => family(child.id))]);
      const groups = reply.groups.map(group => ({ name: clip(group.name, 60), line: clip(group.line, 300), ids: group.ids.flatMap(name => family(names.get(name))) })).filter(group => group.ids.length);
      const joined = groups.filter(group => group.ids.filter(id => own(byId.get(id))).length > 1);
      if (!joined.length) throw new Error('Stormy found nothing here that belongs together. Nothing was moved.');
      // Whatever Stormy left out keeps its own place beside the groups.
      moves = arrange(thoughts, [...groups.map(group => group.ids), ...thoughts.filter(thought => !parentOf(thought, byId)).map(({ id }) => family(id))]);
      const at = new Map(moves.map(move => [move.id, move])), named = joined.filter(group => group.name);
      return {
        thoughts: thoughts.map(thought => ({ ...thought, ...at.get(thought.id) })),
        ...(named.length && reply.whole.trim() ? { reading: { at: now(), revision: revision + 1, ...sentences(reply), groups: named } } : {}),
      };
    });
    return { garden, moves };
  }

  async function read({ id }) {
    const before = store.get(id); enough(before);
    const byId = new Map(before.thoughts.map(thought => [thought.id, thought])), pictures = picturesOf(before.thoughts.filter(own));
    const all = groupsOf(before.thoughts).map(ids => ({ ids, thoughts: ids.map(id => byId.get(id)).filter(own) })), groups = all.filter(({ thoughts }) => thoughts.length > 1);
    const show = room => thought => pictured(pictures, thought, Math.min(room, 1000));
    const reply = await ask('read', fit(room => ({ title: before.title, groups: groups.map(({ thoughts }, at) => ({ id: `g${at + 1}`, thoughts: thoughts.map(show(room)) })), alone: all.filter(({ thoughts }) => thoughts.length === 1).map(({ thoughts }) => show(room)(thoughts[0])) })), readPrompt, send(pictures));
    const named = groups.flatMap(({ ids }, at) => { const found = reply.groups.find(group => group.id === `g${at + 1}` && group.name.trim()); return found ? [{ name: clip(found.name, 60), line: clip(found.line, 300), ids }] : []; });
    return store.change(id, () => ({ reading: { at: now(), revision: before.revision, ...sentences(reply), groups: named } }));
  }

  async function write({ id, ids, text: request = '' }) {
    const garden = store.get(id), wanted = new Set(ids ?? garden.thoughts.filter(own).map(thought => thought.id));
    const byId = new Map(garden.thoughts.map(thought => [thought.id, thought])), order = new Map(garden.thoughts.map((thought, at) => [thought.id, at]));
    const groups = groupsOf(garden.thoughts).map(all => {
      const known = garden.reading?.groups.find(group => 2 * group.ids.filter(id => all.includes(id)).length > Math.max(all.length, group.ids.length));
      return { name: known?.name, thoughts: all.filter(id => wanted.has(id)).map(id => byId.get(id)) };
    }).filter(({ thoughts }) => thoughts.length).sort((a, b) => order.get(a.thoughts[0].id) - order.get(b.thoughts[0].id));
    const thoughts = groups.flatMap(group => group.thoughts);
    if (!thoughts.length) throw new Error('There is nothing to write about yet. Add a thought first.');
    const pictures = picturesOf(thoughts), images = thoughts.flatMap(thought => thought.image ? [address(thought.image)] : []);
    let page, plain;
    try {
      page = await ask('write', fit(room => ({ title: garden.title, groups: groups.map(({ name, thoughts }) => ({ name, thoughts: thoughts.map(thought => ({ ...pictured(pictures, thought, room), ...(thought.image ? { image: address(thought.image) } : {}) })) })) })), writePrompt(request.trim()), send(pictures));
      page = { title: page.title, content: tidyPage(page, images) };
      if (!page.content) throw new Error('Stormy returned an empty page. Try again.');
    } catch (error) {
      if (error.code !== 'NOT_CONNECTED') throw error;
      plain = true; page = { title: ids ? thoughts[0].text : garden.title, content: plainPage(groups) };
    }
    const note = await notes.create({ label: clip(page.title, 200) || 'Page from a garden', content: page.content });
    // The page is worth keeping even when the garden was removed in the meantime.
    if (store.has(id)) store.change(id, ({ noteIds = [] }) => ({ noteIds: [...noteIds, note.id] }));
    return { noteId: note.id, label: note.label, ...(plain ? { plain } : {}) };
  }
  return { grow, gather, read, write };
}
