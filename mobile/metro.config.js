const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const config = getDefaultConfig(__dirname);
// Code shared with the desktop app is read in place.
config.watchFolders = [...config.watchFolders, ...['host/notes', 'src/garden', 'src/lib', 'src/components/notes'].map(folder => path.resolve(__dirname, '..', folder))];
config.resolver.resolveRequest = (context, name, platform) => {
  const shared = !context.originModulePath.startsWith(__dirname + path.sep), local = /^(\.|~\/|[A-Za-z]:|\/)/.test(name);
  // Its packages come from this project, never from the desktop's node_modules, so React and Tiptap exist once.
  return context.resolveRequest(shared && !local ? { ...context, originModulePath: path.join(__dirname, 'package.json') } : context, name, platform);
};
module.exports = config;
