// Notes features that need files, dialogs, the network or a language model run here, outside the notes worker.
// Each module exports (context) => ({ methodName: async value => … }). context = { directory, native, notify, runtime, report, getNotes, getAgent }.
// onNotesChanged(fn), onReady(fn) and onClose(fn) register for notes changes, the end of the start and the end of the app.
const modules = [
  require('./import/import-host.cjs').createImportHost,
  require('./ai-host.cjs').createAiHost, require('./local-api-host.cjs').createLocalApiHost,
];
exports.createNotesHost = context => Object.assign({}, ...modules.map(create => create(context)));
