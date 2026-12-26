// Child of notes-crash.test.mjs: writes to a notes store without pause until it is killed. After every finished step it
// prints what is now stored for good, so that the parent can check that it survived the kill.
import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNotesStore } from '../host/notes-store.mjs';

const [directory, round] = process.argv.slice(2), here = dirname(fileURLToPath(import.meta.url));
const store = createNotesStore(directory), say = value => process.stdout.write(`${JSON.stringify(value)}\n`);
const tree = () => store.list().items, find = (items, label) => items.find(item => item.label === label);
const counter = find(tree(), 'Counter') || store.create({ label: 'Counter', content: 'n=0' });
const db = find(tree(), 'Rows') || store.create({ kind: 'database', label: 'Rows' });
const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const backup = path => new Promise((resolve, reject) => { const thread = new Worker(join(here, '..', 'host', 'notes', 'export', 'backup-worker.mjs'), { workerData: { task: 'write', notesRoot: join(directory, 'notes'), path, version: 'test' } }); thread.on('message', packet => { if (packet.error) reject(new Error(packet.error)); else if (!packet.progress) resolve(packet.value); }); thread.on('error', reject); });
let n = Number(/n=(\d+)/.exec(store.read(counter.id).content)?.[1] || 0), step = 0;
for (;;) {
  step++;
  // A long page each time, so that a kill often meets a write in progress.
  const current = store.read(counter.id); n++; const big = `n=${n}\n${'Text of the page. '.repeat(2000 + (n % 50) * 100)}`;
  store.save({ ...current, content: big, document: doc(big) }); say({ counter: n });
  store.databaseAddRow({ id: db.id, label: `Row ${round}-${step}` }); say({ row: `Row ${round}-${step}` });
  if (step % 3 === 0) { const id = `crash-${round}-${step}`; store.importBundle({ sourceId: id, items: [{ id: `${id}-a`, kind: 'note', label: `Import ${id}`, content: 'A', children: [{ id: `${id}-b`, kind: 'note', label: 'B', content: 'B', children: [] }] }] }); say({ bundle: id }); }
  if (step % 4 === 0) { const page = store.create({ label: `Trash ${round}-${step}`, content: 'to trash' }); store.remove(page.id); say({ trashed: page.id }); if (step % 8 === 0) { store.restore(page.id); say({ restored: page.id }); } }
  if (step % 5 === 0) { const target = join(directory, 'crash.localflow-backup'); await backup(target); say({ backup: existsSync(target) }); }
  if (step % 6 === 0) { const copy = store.duplicate({ id: counter.id }); say({ copy: copy.id }); }
  await new Promise(resolve => setImmediate(resolve));
}
