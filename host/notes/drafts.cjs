// Text typed but not saved yet survives a crash or a forced quit: the interface hands each change here a moment after it
// is made and this writes it to disk at once. The next opening of the page after a restart puts it back; a save drops it.
// Entries written since this host started belong to a window that is still open, so they are not handed out.
const fs = require('node:fs');
const path = require('node:path');

exports.createDrafts = ({ directory }) => {
  const folder = path.join(directory, 'note-drafts'), live = new Set();
  const file = id => { if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) throw new Error('This page is unknown.'); return path.join(folder, `${id}.json`); };
  return {
    async draftKeep({ id, revision, label, content, document }) {
      const target = file(id), temporary = `${target}.${process.pid}.tmp`; fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(temporary, JSON.stringify({ id, revision, label: String(label ?? ''), content: String(content ?? ''), document: document ?? null, at: Date.now() })); fs.renameSync(temporary, target); live.add(id); return true;
    },
    async draftDrop({ id }) { live.delete(id); fs.rmSync(file(id), { force: true }); return true; },
    async draftTake({ id }) { if (live.has(id)) return null; try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; } },
  };
};
