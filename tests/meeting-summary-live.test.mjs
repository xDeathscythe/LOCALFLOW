import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import runtime from '../host/runtime-config.cjs';
import { summarizeMeeting } from '../host/meetings/summary.mjs';
import { translateMeeting, currentTranslation } from '../host/meetings/translation.mjs';
import { createMeetingStore } from '../host/meetings/store.mjs';
import { createMeetingNotes } from '../host/meetings/notes.mjs';
import { createNotesService } from '../host/notes-service.mjs';

// Explicit opt-in smoke check: synthetic speech only; canonical auth is neither copied nor edited.
if (!process.argv.includes('--run')) throw new Error('Use --run for the synthetic provider check.');
const directory = process.env.LOCALFLOW_USER_DATA || (process.platform === 'win32' ? join(process.env.APPDATA, 'localflow') : join(homedir(), 'Library', 'Application Support', 'LocalFlow'));
if (!existsSync(join(directory, 'niwa', 'codex', 'auth.json'))) throw new Error('The LocalFlow profile has no Codex file login; no provider request was made.');
const saved = existsSync(join(directory, 'niwa', 'settings.json')) ? JSON.parse(readFileSync(join(directory, 'niwa', 'settings.json'), 'utf8')) : {};
const session = { id: randomUUID(), title: 'Synthetic meeting validation', startedAt: Date.now(), elapsedMs: 8000, chunks: [], state: 'completed', errors: [], summaryState: 'ready' };
const segments = [
  { id: 'microphone-0-0', source: 'microphone', startMs: 0, endMs: 4000, text: 'Ana will send the revised proposal by Friday.', language: 'en' },
  { id: 'remote-0-0', source: 'remote', startMs: 4000, endMs: 8000, text: 'We agreed to review the revised proposal on Monday. The budget still needs approval.', language: 'en' },
];
const summary = await summarizeMeeting({ directory, binary: runtime.resolveNiwaCodexBinary, settings: { model: saved.model, effort: saved.effort }, session, segments, summaryLanguage: 'en' });
assert(summary.actions.some(action => action.owner === 'Ana' && action.dueDate === 'Friday' && action.evidence.includes('microphone-0-0')));
assert(summary.decisions.some(point => point.evidence.includes('remote-0-0')));
assert(summary.topics.length && summary.topics.every(topic => topic.title && topic.points.length));

// Serbian with some English and recognition mistakes ("ponedeljk", "badžet"): the summary is wholly Serbian Latin.
const speech = [
  ['remote', 'sr', 'Dobar dan svima, danas pričamo o novoj verziji aplikacije i o rokovima.'], ['microphone', 'sr', 'Ja mislim da ne možemo da završimo pre petka, jer deployment na staging još nije prošao.'],
  ['remote', 'en', 'The client needs the release notes before the launch.'], ['microphone', 'sr', 'Dobro, Marko će poslati izveštaj klijentu u ponedeljk.'],
  ['remote', 'sr', 'Dogovorili smo se da lansiranje pomerimo za sledeću nedelju. Badžet još nije odobren.'],
].map(([source, language, text], index) => ({ id: `${source}-${index}-0`, source, startMs: index * 5000, endMs: index * 5000 + 4500, language, text }));
const options = { directory, binary: runtime.resolveNiwaCodexBinary, settings: { model: saved.model, effort: saved.effort } };
const serbian = await summarizeMeeting({ ...options, session: { ...session, spoken: [{ language: 'sr', share: .8 }, { language: 'en', share: .2 }] }, segments: speech, summaryLanguage: 'auto' });
const written = JSON.stringify({ ...serbian, actions: serbian.actions.map(action => action.text) });
console.log(JSON.stringify(serbian, null, 1));
assert.doesNotMatch(written, /\p{Script=Cyrillic}/u); assert.match(written, /[čćšžđ]/);
assert.doesNotMatch(Object.values(serbian.labels).join(' '), /summary|decision|question|action|transcript|owner|topic|remote/i, 'Every label is translated.');
let translated = { language: 'en', segments: {} };
await translateMeeting({ ...options, segments: speech, language: 'en', saved: translated, save: value => { translated = value; } });
const english = currentTranslation(translated, speech);
console.log(JSON.stringify(english, null, 1));
assert.equal(Object.keys(english).length, speech.length); assert.doesNotMatch(Object.values(english).join(' '), /[čćšžđ]/); assert.match(english['microphone-3-0'], /Monday/);

const scratch = mkdtempSync(join(tmpdir(), 'localflow-summary-document-')), notes = createNotesService(scratch, () => {}), store = createMeetingStore(scratch);
const settings = {};
try {
  store.save(session);
  const writer = createMeetingNotes({ notes, store, settings, persistSettings: () => store.saveSettings(settings) });
  await writer.sync(session, segments, summary);
  const note = await notes.read(session.noteId);
  assert.equal(note.label, summary.title); assert(note.document.content.some(node => node.type === 'taskList'));
  assert(note.document.content.some(node => node.attrs?.blockId === 'meeting-segment-microphone-0-0'));
  assert.match(note.content, /Ana/); assert.match(note.content, /Friday/);
  console.log('MEETING_PROVIDER_SUMMARY_OK', JSON.stringify({ title: summary.title, topicCount: summary.topics.length, actionOwner: 'Ana', actionDueDate: 'Friday', evidence: 'microphone-0-0', noteHasTaskList: true, isolatedScratchNotes: true }));
} finally { await notes.close(); }
