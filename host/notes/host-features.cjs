// Notes features that need files, dialogs, the network or a language model run here, outside the notes worker.
// Each module exports (context) => ({ methodName: async value => … }). context = { directory, native, notify, runtime, report, getNotes, getAgent,
// onNotesChanged(fn), onReady(fn), onClose(fn) }: changes of the notes ({ids, tree}), the end of the start and the end of the app.
const modules = [
  require('./database-host.cjs').createDatabaseModule,
  require('./import/import-host.cjs').createImportHost,
  require('./export/export-host.cjs').createExportHost,
  require('./workspace/workspaces-host.cjs').createWorkspacesHost,
  require('./workspace/workspace-host.cjs').createWorkspaceHost,
  require('./clipper/clipper-host.cjs').createClipperHost,
  require('./link-preview.cjs').createLinkPreview,
  require('./embed-check.cjs').createEmbedCheck,
  require('./place-search.cjs').createPlaceSearch,
  require('./file-save.cjs').createFileSave,
  require('./ai-host.cjs').createAiHost,
  require('./local-api-host.cjs').createLocalApiHost,
  require('./drafts.cjs').createDrafts,
  require('./connect/connect-host.cjs').createConnectHost,
];
// context.host: the methods of all modules, for one that needs another.
exports.createNotesHost = context => context.host = Object.assign({}, ...modules.map(create => create(context)));
