// Opt-in: prints what Niwa really answers in the garden, for reading by a person.
//   node tests/garden-live.mjs --profile <folder of a LocalFlow profile that is connected to Codex>
// Gardens and Notes are temporary. The profile is only used for its Codex connection, which may refresh its sign-in.
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createGardens } from '../host/garden/index.mjs';
import { createNotesStore } from '../host/notes-store.mjs';
import runtime from '../host/runtime-config.cjs';
import writing from '../host/notes/skills.cjs';

const at = process.argv.indexOf('--profile'), profile = at > 0 && process.argv[at + 1] ? resolve(process.argv[at + 1]) : '';
if (!profile || !existsSync(join(profile, 'niwa/codex'))) throw new Error('Pass --profile <folder>: a LocalFlow profile that is connected to Codex.');
const settingsFile = join(profile, 'niwa/settings.json'), settings = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : {};
const directory = mkdtempSync(join(tmpdir(), 'localflow-garden-live-')), notes = createNotesStore(directory);
const gardens = createGardens({ directory, notes, generate: value => writing.runNoteSkill({ directory: profile, binary: runtime.resolveNiwaCodexBinary, settings }, value) });
const examples = [
  { title: 'Chair shop', note: ['Window trial', 'In March I left a single chair in the shop window for a week. Eleven people came in to ask about it, more than the whole month before.'], page: 'a letter to the landlord asking for a shorter lease', question: 'What should I do first in January?', thoughts: ['The window should show only one chair.', 'Repairs take three weeks in winter because the glue needs warmth and the workshop is cold.', 'Rent chairs by the month to people who move often.', 'Heating the front room costs more than January earns.', 'My father kept a lamp on in the bakery all night.', 'Milica says the lease ends in October and the landlord wants twenty percent more.'] },
  { title: 'Roman', note: ['Beleška o Jeleni', 'Jelena čita tuđa pisma jer niko ne piše njoj. Boji se da bi pismo bez potpisa moglo biti za nju.'], page: 'plan prvih pet poglavlja', question: 'Ko je napisao pismo?', thoughts: ['Bibliotekarka pronalazi pismo bez potpisa u vraćenoj knjizi.', 'Priča treba da bude tiha i realistična, bez fantastike.', 'Knjigu je poslednji vratio čovek koji je umro pre tri godine.', 'Grad se prazni zimi, ostaje samo autobus u šest.', 'Ne želim da na kraju saznamo ko je pisao.'] },
];
try {
  for (const { title, note, page, question, thoughts } of examples) {
    notes.create({ label: note[0], content: note[1] });
    const { id } = await gardens.call('create', { title });
    await gardens.call('edit', { id, ops: thoughts.map((text, i) => ({ type: 'put', thought: { id: `t${i}`, text, x: i % 3 * 420, y: Math.floor(i / 3) * 600, kind: 'thought', by: 'me', createdAt: i } })) });
    const show = async (name, work) => { const started = performance.now(); try { const lines = await work(); console.log(`\n${title} · ${name} · ${((performance.now() - started) / 1000).toFixed(0)} s\n${lines.map(line => `  ${line}`).join('\n')}`); } catch (error) { process.exitCode = 1; console.error(`\n${title} · ${name} failed: ${error.message}`); } };
    const grow = (ids, verb, text) => show(verb, async () => { const { garden, added } = await gardens.call('grow', { id, ids, verb, text }), found = added.map(key => garden.thoughts.find(thought => thought.id === key).text); await gardens.call('edit', { id, ops: [{ type: 'remove', ids: added }] }); return found.map(text => `[${text.length}] ${text}`); });
    for (const verb of ['further', 'challenge', 'turn', 'question']) await grow(['t0'], verb);
    await grow(['t0', 't2'], 'combine'); await grow([], 'ask', question);
    const reading = garden => [...garden.reading.groups.map(({ name, line, ids }) => `${name}: ${line} (${ids.join(', ')})`), `Whole: ${garden.reading.whole}`, `Tension: ${garden.reading.tension}`, `Missing: ${garden.reading.missing}`];
    await show('gather', async () => reading((await gardens.call('gather', { id })).garden));
    await show('read', async () => reading(await gardens.call('read', { id })));
    await show('write', async () => { const { noteId, label } = await gardens.call('write', { id, text: page }); return [label, '', ...notes.read(noteId).content.split('\n')]; });
  }
} finally { notes.close(); rmSync(directory, { recursive: true, force: true }); }
