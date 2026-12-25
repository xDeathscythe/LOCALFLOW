// Notes features that need files, dialogs, the network or a language model run here, outside the notes worker.
// Each module exports (context) => ({ methodName: async value => … }). context = { directory, native, notify, runtime, report, getNotes, getAgent }.
const modules = [
  require('./import/import-host.cjs').createImportHost,
  require('./export/export-host.cjs').createExportHost,
  require('./workspace/workspace-host.cjs').createWorkspaceHost,
  require('./clipper/clipper-host.cjs').createClipperHost,
  require('./link-preview.cjs').createLinkPreview,
];
exports.createNotesHost = context => Object.assign({}, ...modules.map(create => create(context)));
