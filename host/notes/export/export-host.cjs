// Dialogs, progress and files of exports and backups. One export or backup runs at a time.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Worker } = require('node:worker_threads');

const safeName = value => String(value || 'Notes').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/[. ]+$/, '').slice(0, 100) || 'Notes';
const stamp = (date = new Date()) => { const pad = value => String(value).padStart(2, '0'); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}${pad(date.getMinutes())}`; };
const backupName = /^LocalFlow backup \d{4}-\d\d-\d\d \d{4}\.localflow-backup$/;
exports.createExportHost = context => {
  const { directory, native, notify, getNotes, runtime } = context, root = path.join(directory, 'notes'), picked = new Set(); let job = null;
  const view = value => value && { id: value.id, kind: value.kind, status: value.status, progress: value.progress, result: value.result, error: value.error };
  const update = (value, patch) => { Object.assign(value, patch); if (job === value) notify('notes-event', { type: 'export', job: view(value) }); };
  const start = (kind, work) => {
    if (job?.status === 'running') throw new Error('Another export is still running.'); const value = { id: randomUUID(), kind, status: 'running', progress: { phase: 'Starting', done: 0, total: 1 } }; job = value; let last = 0;
    const progress = state => { const now = Date.now(); if (now - last > 120 || state.done === state.total) { last = now; update(value, { progress: state }); } };
    value.promise = Promise.resolve().then(() => work({ progress, cancelled: () => value.cancelled })).then(result => { update(value, { status: 'done', result, progress: undefined }); return result; }, error => { update(value, { status: error.cancelled ? 'cancelled' : 'failed', error: error.cancelled ? undefined : error.message, progress: undefined }); if (!error.cancelled) throw error; }); value.promise.catch(() => {}); return value;
  };
  const worker = (data, progress = () => {}) => new Promise((resolve, reject) => { const thread = new Worker(path.join(__dirname, 'backup-worker.mjs'), { workerData: { notesRoot: root, ...data } }); thread.on('message', packet => { if (packet.progress) progress(packet.progress); else if (packet.error) reject(new Error(packet.error)); else resolve(packet.value); }); thread.on('error', reject); thread.on('exit', code => { if (code) reject(new Error('The backup stopped unexpectedly.')); }); });
  const version = () => { try { return JSON.parse(fs.readFileSync(path.join(runtime.resourcesRoot(), 'package.json'), 'utf8')).version; } catch { return ''; } };
  const backup = (target, progress) => worker({ task: 'write', path: target, version: version() }, progress);
  async function print(options) {
    const notes = await getNotes(), { printDocument } = await import('./export-job.mjs'), value = await printDocument({ notes, options });
    const html = await require('../pdf.cjs').printableHtml(root, { title: value.title, html: value.html, sheets: true, paper: options.paper, landscape: options.landscape === true, margin: options.margin }), request = { html, path: options.path, landscape: options.landscape === true, paper: options.paper, scale: Math.max(.11, Math.min(1.99, Number(options.scale) || 1)) };
    await (process.platform === 'darwin' ? require('../pdf-browser.cjs').printPdf(request) : native('print-pdf', request)); return { path: options.path, pages: value.pages, bytes: fs.existsSync(options.path) ? fs.statSync(options.path).size : undefined, warnings: [] };
  }
  const methods = {
    /** options: see export-job.mjs; format html, markdown, pdf, pptx (pages as slides, pptx.mjs) or site. Returns null when the dialog is closed. */
    async exportStart(options) {
      if (!['html', 'markdown', 'pdf', 'site', 'pptx'].includes(options.format)) throw new Error('Choose a format.'); if (options.format === 'site' && options.image && !picked.has(options.image)) throw new Error('Choose the picture for link previews again.'); const name = safeName(options.title), site = options.format === 'site';
      const target = site ? (await native('open-dialog', { title: 'Choose a folder for the website', directory: true }))[0] : await native('save-dialog', { title: 'Export', defaultName: `${name}.${['pdf', 'pptx'].includes(options.format) ? options.format : 'zip'}`, extensions: [['pdf', 'pptx'].includes(options.format) ? options.format : 'zip'] }); if (!target) return null;
      const notes = await getNotes(); return view(start(options.format, async tools => options.format === 'pdf' ? print({ ...options, path: target }) : options.format === 'pptx' ? (await import('./pptx.mjs')).exportSlides({ notes, root, target, options, ...tools }) : site ? (await import('./site.mjs')).exportSite({ notes, root, target, options, ...tools }) : (await import('./export-job.mjs')).exportArchive({ notes, root, target, options, ...tools })));
    },
    /** A picture for link previews of an exported website. */
    async exportPickPicture() { const [file] = await native('open-dialog', { title: 'Choose a picture for link previews', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }); if (!file) return null; picked.add(file); return { path: file, name: path.basename(file), size: fs.statSync(file).size }; },
    async exportCancel({ job: id }) { if (job?.id === id) job.cancelled = true; return view(job); },
    async exportState() { return view(job); },
    async exportReveal({ path: file }) { if (job?.result?.path !== file && !picked.has(file)) throw new Error('This file is not from an export.'); await native('reveal-path', file); return true; },
    async backupCreate() { const target = await native('save-dialog', { title: 'Save a backup', defaultName: `LocalFlow backup ${stamp()}.localflow-backup`, extensions: ['localflow-backup'] }); if (!target) return null; await getNotes(); return view(start('backup', ({ progress }) => backup(target, progress))); },
    async backupFolder() { const [folder] = await native('open-dialog', { title: 'Choose a folder for automatic backups', directory: true }); if (!folder) return null; await (await getNotes()).call('workspaceSave', { settings: { backup: { folder, enabled: true } } }); return folder; },
    async backupPick() { const [file] = await native('open-dialog', { title: 'Choose a LocalFlow backup', extensions: ['localflow-backup'] }); if (!file) return null; const value = await worker({ task: 'inspect', path: file }); picked.add(file); return value; },
    /** Replaces everything. What was there before is saved next to the notes first. */
    async backupApply({ path: file }) {
      if (!picked.has(file)) throw new Error('Choose the backup first.'); const notes = await getNotes();
      return view(start('restore', async ({ progress }) => { const folder = path.join(root, 'backups'); fs.mkdirSync(folder, { recursive: true }); const before = path.join(folder, `Before restore ${stamp()}.localflow-backup`); await worker({ task: 'write', path: before, files: false, version: version() }, progress); const { database } = await worker({ task: 'unpack', path: file }, progress); try { return { ...await notes.call('backupRestore', { path: database }), path: before, warnings: [] }; } finally { fs.rmSync(database, { force: true }); } }));
    },
  };
  /** The daily backup: at most one a day, the newest `count` files of its own name stay. */
  const daily = async () => {
    const notes = await getNotes(), { settings: { backup: options } } = await notes.call('workspaceRead', {}); if (!options.enabled || !options.folder || (job?.status === 'running')) return null;
    const day = stamp().slice(0, 10); if (options.last?.slice(0, 10) === day) return null; if (!fs.existsSync(options.folder)) { if (options.missing === day) return null; await notes.call('workspaceSave', { settings: { backup: { missing: day } } }); return { error: `The backup folder cannot be reached: ${options.folder}` }; }
    const target = path.join(options.folder, `LocalFlow backup ${stamp()}.localflow-backup`); await start('backup', ({ progress }) => backup(target, progress)).promise; await notes.call('workspaceSave', { settings: { backup: { last: stamp(), missing: undefined, error: undefined } } });
    const old = fs.readdirSync(options.folder).filter(name => backupName.test(name)).sort().reverse().slice(Math.max(1, Math.min(60, Number(options.count) || 7))); for (const name of old) fs.rmSync(path.join(options.folder, name), { force: true }); return { path: target };
  };
  context.dailyBackup = daily; return methods;
};
