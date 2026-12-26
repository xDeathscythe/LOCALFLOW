import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createNotesService } from '../host/notes-service.mjs';

const root = mkdtempSync(join(tmpdir(), 'localflow-search-'));
const notes = createNotesService(root, () => {});
const ids = async (query, options) => (await notes.quickSearch({ query, ...options })).results.map(result => result.id);
try {
  const folder = await notes.create({ kind: 'folder', label: 'Posao' });
  const plan = await notes.create({ label: 'Plan za proleće', parentId: folder.id, content: `# Uvod\n\n${'Dugačak uvod bez značaja. '.repeat(40)}Razgovor sa **Đorđem** o [budžetu](https://example.invalid/tajna) i rokovima.${' Još teksta posle toga.'.repeat(40)}` });
  const japanese = await notes.create({ label: '議事録', content: '明日の会議の資料を準備する' });
  const thai = await notes.create({ label: 'บันทึก', content: 'ประชุมพรุ่งนี้ที่กรุงเทพ' });
  const korean = await notes.create({ label: '메모', content: '회의를 준비합니다' });
  const arabic = await notes.create({ label: 'ملاحظة', content: 'اجتماعُ الفريق غداً' });
  const hindi = await notes.create({ label: 'नोट', content: 'हिन्दी में बैठक की तैयारी' });
  const child = await notes.create({ label: 'Rokovi', parentId: plan.id, content: 'Predaja je u petak.' });

  const [hit] = (await notes.quickSearch({ query: 'dordem BUDZ' })).results;
  assert.equal(hit.id, plan.id); assert.equal(hit.path, 'Posao'); assert.equal(hit.label, 'Plan za proleće');
  assert(hit.quote.includes('Razgovor sa Đorđem o budžetu i rokovima.'), hit.quote);
  assert(hit.quote.length <= 162 && hit.quote.startsWith('…') && hit.quote.endsWith('…'));
  assert.equal((await notes.quickSearch({ query: 'petak' })).results[0].path, 'Posao / Plan za proleće');
  assert.deepEqual(await ids('đorđem petak'), [], 'every word is required');
  assert.deepEqual(await ids('dord budzetu'), [], 'only the last word is a prefix');
  assert.deepEqual(await ids('tajna'), [], 'addresses inside links are not text');
  assert.deepEqual(await ids('会議'), [japanese.id]); assert.deepEqual(await ids('会資'), []);
  assert.deepEqual(await ids('พรุ่งนี้'), [thai.id]); assert.deepEqual(await ids('회의 준비'), [korean.id]);
  assert.deepEqual(await ids('اجتماع'), [arabic.id]); assert.deepEqual(await ids('बैठक'), [hindi.id]);
  assert.deepEqual(await ids('posao'), [folder.id], 'folders are found by title');
  assert.deepEqual(await ids('  "*- ( '), []); assert.deepEqual(await ids('AND OR NOT "'), []);

  const some = await notes.quickSearch({ query: 'razmišljam o tome da li Đorđem treba reći šta je sa budžetu za sledeći petak', any: true });
  assert.deepEqual(new Set(some.results.map(result => result.id)), new Set([plan.id, child.id])); assert(some.results.find(result => result.id === plan.id).quote.includes('Đorđem'));
  assert((await ids('来週の会議について話す', { any: true })).includes(japanese.id));
  assert.equal((await ids('o', { limit: 1 })).length, 1);

  await notes.save({ ...await notes.read(child.id), content: 'Predaja je u ponedeljak.' });
  assert.deepEqual(await ids('petak'), []); assert.deepEqual(await ids('ponedelj'), [child.id]);
  await notes.rename({ id: child.id, label: 'Termini' }); assert.deepEqual(await ids('termini'), [child.id]);
  await notes.remove(plan.id); assert.deepEqual(await ids('ponedeljak'), [], 'a page in the trash is not found');
  await notes.restore(plan.id); assert.deepEqual(await ids('ponedeljak'), [child.id]);
  for (const bad of [undefined, {}, { query: 5 }, { query: 'a', limit: 0 }, { query: 'a', limit: 1e9 }, { query: 'a'.repeat(20_001) }]) await assert.rejects(notes.quickSearch(bad));
  const stored = new DatabaseSync(join(root, 'notes', 'workspace.sqlite')), tables = stored.prepare("SELECT name FROM sqlite_master WHERE name IN ('search','vocabulary')").all(); stored.close();
  assert.equal(tables.length, 0, 'the index is not stored in the notes database');
  console.log('NOTES_SEARCH_OK: languages, diacritics, prefix, quote, some words, edits, trash, limits');
} finally { await notes.close(); rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
