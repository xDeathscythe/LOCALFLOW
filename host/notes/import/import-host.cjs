// Runs one import at a time: dialogs, the import worker, the question about an earlier import and the final commit.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Worker } = require('node:worker_threads');

exports.createImportHost = context => {
  const { directory, native, notify, getNotes } = context, picked = new Set(); let job = null; (context.busy ||= []).push(() => ['running', 'question', 'saving'].includes(job?.status) ? 'an import is running' : '');
  const view = value => value && { id: value.id, status: value.status, label: value.label, progress: value.progress, question: value.question, report: value.report, error: value.error };
  const update = (value, patch) => { Object.assign(value, patch); if (job === value) notify('notes-event', { type: 'import', job: view(value) }); };
  const stop = async value => { value.closed = true; await value.worker?.terminate(); await (await getNotes()).call('importDiscard', { job: value.id }).catch(() => {}); };
  const fail = (value, error) => { if (value.closed) return; void stop(value); update(value, { status: 'failed', error: error?.message || String(error) }); };
  async function message(value, packet) {
    if (value.closed) return; const notes = await getNotes();
    if (packet.progress) update(value, { progress: packet.progress });
    else if (packet.error) fail(value, new Error(packet.error));
    else if (packet.ready) {
      const plan = await notes.call('importPlan', { ids: packet.ready.ids }); value.source = plan.source; value.notion = packet.ready.notion;
      if (plan.existing) update(value, { status: 'question', question: { ...packet.ready.summary, existing: plan.existing, edited: plan.edited } });
      else value.worker.postMessage({ decide: 'new' });
    } else if (packet.batch) { await notes.call('importStage', { job: value.id, pages: packet.batch }); if (!value.closed) value.worker.postMessage({ next: true }); }
    else if (packet.done) {
      update(value, { status: 'saving', progress: { phase: 'Adding to your workspace', done: 1, total: 1 } });
      const report = await notes.call('importCommit', { job: value.id, items: packet.done.items, sourceId: packet.done.sourceId, parentId: value.parentId, label: value.label, report: packet.done.report, replaceEdited: value.replaceEdited });
      value.closed = true; void value.worker.terminate(); update(value, { status: 'done', report, progress: undefined });
    }
  }
  function begin(value, workerData) {
    value.worker = new Worker(path.join(__dirname, 'import-worker.mjs'), { workerData, resourceLimits: { maxOldGenerationSizeMb: 4096 } });
    let order = Promise.resolve(); value.worker.on('message', packet => { order = order.then(() => message(value, packet)).catch(error => fail(value, error)); });
    value.worker.on('error', error => fail(value, error)); value.worker.on('exit', () => { order = order.then(() => { if (!value.closed) fail(value, new Error('The import stopped unexpectedly.')); }); });
    return view(value);
  }
  return {
    async importPick({ kind = 'files' } = {}) {
      const { importExtensions } = await import('./documents.mjs');
      const files = await native('open-dialog', kind === 'folder' ? { title: 'Choose a folder to import', directory: true } : { title: 'Choose files to import', multiple: true, extensions: importExtensions });
      for (const file of files) picked.add(file); return files.map(file => ({ path: file, name: path.basename(file), size: fs.statSync(file).size, directory: fs.statSync(file).isDirectory() }));
    },
    async importPickStorage() { const files = await native('open-dialog', { title: 'Choose where to keep imported files', directory: true }); if (!files.length) return null; picked.add(files[0]); return files[0]; },
    async importStart({ paths, parentId, storage, label }) {
      if (!Array.isArray(paths) || !paths.length || paths.length > 2000 || paths.some(file => !picked.has(file)) || (storage && !picked.has(storage))) throw new Error('Choose the files to import first.');
      if (job && !['done', 'failed', 'cancelled'].includes(job.status)) throw new Error('Another import is still running.');
      await getNotes(); const root = path.join(directory, 'notes'), value = { id: randomUUID(), status: 'running', parentId, label: label || path.basename(paths[0]).replace(/\.[^.]+$/, ''), progress: { phase: 'Opening', done: 0, total: 1 } };
      job = value; return begin(value, { paths, notesRoot: root, storageRoot: storage ? path.join(storage, 'LocalFlow Notes') : root, label });
    },
    /** Asana, Trello, Jira, monday.com or Confluence with the key of Settings → Connections (connect-host.cjs).
     *  The key goes only to the import thread, never back to the interface. */
    async importService({ service, source = {}, parentId, label }) {
      const names = { asana: 'Asana', trello: 'Trello', jira: 'Jira', monday: 'monday.com', confluence: 'Confluence', granola: 'Granola' };
      if (!Object.hasOwn(names, service)) throw new Error('This service cannot be imported.');
      if (job && !['done', 'failed', 'cancelled'].includes(job.status)) throw new Error('Another import is still running.');
      const settings = await context.connectSettings?.(service); if (!settings) throw new Error(`Set up ${names[service]} in Settings → Connections first.`);
      const clean = Object.fromEntries(Object.entries(source).filter(([key, value]) => ['query', 'project', 'board', 'space'].includes(key) && typeof value === 'string' && value.trim()).map(([key, value]) => [key, value.trim().slice(0, 2000)]));
      if (service !== 'granola' && !Object.keys(clean).length) throw new Error('Enter what to import.');
      await getNotes(); const root = path.join(directory, 'notes'), value = { id: randomUUID(), status: 'running', parentId, label: label || names[service], progress: { phase: `Reading from ${names[service]}`, done: 0, total: 1 } };
      job = value; return begin(value, { service: { id: service, settings, source: clean, endpoints: context.connectEndpoints || {} }, notesRoot: root, storageRoot: root, label: label || undefined });
    },
    async importDecide({ job: id, mode, replaceEdited = false }) {
      if (job?.id !== id || job.status !== 'question' || !['update', 'copy'].includes(mode)) throw new Error('This import is not waiting for an answer.');
      job.replaceEdited = Boolean(replaceEdited); update(job, { status: 'running', question: undefined }); job.worker.postMessage({ decide: mode, ...(mode === 'update' && job.source ? { source: job.source } : {}) }); return view(job);
    },
    async importCancel({ job: id }) { if (job?.id !== id || job.closed || job.status === 'saving') return view(job); await stop(job); update(job, { status: 'cancelled', progress: undefined, question: undefined }); return view(job); },
    async importState() { return view(job); },
  };
};
