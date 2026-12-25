// The local API, MCP server and webhooks (host/notes/local-api.mjs). Starts with the app only when the user turned it on.
const { existsSync } = require('node:fs');
const { join } = require('node:path');

exports.createLocalApiHost = context => {
  let api, ready;
  const load = () => ready ||= (async () => { const { createLocalApi } = await import('./local-api.mjs'); api = createLocalApi({ ...context, version: require('../../package.json').version }); await api.start(); return api; })().catch(error => { ready = null; throw error; });
  const file = join(context.directory, 'notes', 'connections.json');
  context.onReady?.(() => { if (existsSync(file)) void load().catch(context.report); });
  context.onNotesChanged?.(change => api?.notesChanged(change));
  context.onClose?.(() => api?.close());
  const names = ['connectionsState', 'connectionsConfigure', 'connectionsTokenCreate', 'connectionsTokenChange', 'connectionsTokenRemove', 'webhookSave', 'webhookRemove', 'webhookTest'];
  return { ...Object.fromEntries(names.map(name => [name, async value => (await load()).methods[name](value)])),
    /** What other programs need to start the bridge for stdio clients, and the command line program (bin/). */
    connectionsStdio: () => ({ command: process.execPath, args: [join(__dirname, 'mcp-stdio.mjs')], cli: join(__dirname, '..', '..', 'bin', process.platform === 'win32' ? 'localflow-notes.cmd' : 'localflow-notes'), platform: process.platform }) };
};
