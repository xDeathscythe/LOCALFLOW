// Notes features that need files, dialogs, the network or a language model run here, outside the notes worker.
// Each module exports (context) => ({ methodName: async value => … }). context = { directory, native, notify, runtime, report, getNotes, getAgent,
// onNotesChanged(fn), onReady(fn), onClose(fn) }: changes of the notes ({ids, tree}), the end of the start and the end of the app.
const modules = [
  require('./database-host.cjs').createDatabaseModule,
  require('./import/import-host.cjs').createImportHost,
  require('./ai-host.cjs').createAiHost,
  require('./local-api-host.cjs').createLocalApiHost,
  require('./link-preview.cjs').createLinkPreview,
];
exports.createNotesHost = context => Object.assign({}, ...modules.map(create => create(context)));
