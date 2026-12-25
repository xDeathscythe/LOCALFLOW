// Notes features that need files, dialogs, the network or a language model run here, outside the notes worker.
// Each module exports (context) => ({ methodName: async value => … }). context = { directory, native, notify, runtime, report, getNotes, getAgent }.
// A module may also have notesChanged({ids, tree}): it is called after every change of the notes.
const { createDatabaseHost } = require('./database-host.cjs');
const modules = [
  require('./import/import-host.cjs').createImportHost,
  require('./export/export-host.cjs').createExportHost,
  require('./workspace/workspace-host.cjs').createWorkspaceHost,
  require('./clipper/clipper-host.cjs').createClipperHost,
  require('./link-preview.cjs').createLinkPreview,
  context => { const host = createDatabaseHost(context); return { databaseTickNow: () => host.tick(), notesChanged: () => host.changed() }; },
  require('./file-save.cjs').createFileSave,
];
exports.createNotesHost = context => { const parts = modules.map(create => create(context)); return Object.assign({}, ...parts, { notesChanged(change) { for (const part of parts) part.notesChanged?.(change); } }); };
