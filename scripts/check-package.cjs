// Finds what a built package is missing before anybody installs it: every module that the host code imports
// (its own files, worker files and the packages staged by scripts/stage-native-runtime.cjs) must resolve inside the
// package, and the files the shell and the host open by name must be there.
//   node scripts/check-package.cjs <package root>      the folder with desktop/, host/ and node_modules/
// On Windows that is release/LocalFlow-<version>-Windows-x64, on macOS LocalFlow.app/Contents/Resources.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire, builtinModules } = require('node:module');

const pattern = /(?:\brequire\s*\(\s*|\bimport\s*\(\s*|\bfrom\s+|^\s*import\s+)(['"])([^'"\n]+)\1/gm;
const strip = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const file = path.join(directory, entry.name);
  return entry.isDirectory() ? (entry.name === 'node_modules' ? [] : walk(file)) : /\.(c|m)?js$/.test(entry.name) ? [file] : [];
});
/** The packages that the code in desktop/ and host/ imports by name; scripts/stage-native-runtime.cjs stages all of them. */
function hostPackages(root) {
  const builtin = new Set(builtinModules), names = new Set();
  for (const area of ['desktop', 'host']) for (const file of walk(path.join(root, area))) for (const [, , name] of strip(fs.readFileSync(file, 'utf8')).matchAll(pattern)) {
    if (name.startsWith('.') || name.startsWith('node:') || builtin.has(name.split('/')[0])) continue;
    names.add(name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/'));
  }
  return [...names].sort();
}
function check(root) {
  // Only literal names; a computed name is the business of the code that builds it.
  const problems = [], seen = new Set(), builtin = new Set(builtinModules);
  for (const area of ['desktop', 'host']) {
    if (!fs.existsSync(path.join(root, area))) { problems.push(`${area}/ is missing`); continue; }
    for (const file of walk(path.join(root, area))) {
      const text = strip(fs.readFileSync(file, 'utf8')), require = createRequire(file);
      for (const [, , name] of text.matchAll(pattern)) {
        if (name.startsWith('node:') || builtin.has(name.split('/')[0]) || seen.has(file + '\0' + name)) continue;
        seen.add(file + '\0' + name);
        let found;
        try { found = require.resolve(name); } catch {
          // ES modules may be imported only through their "exports"; the folder of the package is enough then.
          const local = name.startsWith('.') ? null : name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/');
          if (local && require.resolve.paths(local).some(base => fs.existsSync(path.join(base, local, 'package.json')))) found = 'package';
          else if (name.startsWith('.') && fs.existsSync(path.resolve(path.dirname(file), name))) found = 'file';
        }
        if (!found) problems.push(`${path.relative(root, file)} imports ${name}, which is not in the package`);
        else if (found !== 'package' && found !== 'file' && !path.resolve(found).startsWith(path.resolve(root) + path.sep)) problems.push(`${path.relative(root, file)} finds ${name} outside the package: ${found}`);
      }
    }
  }
  // Files that are opened by name and not imported.
  for (const file of ['desktop/service.cjs', 'backend/worker.py', 'backend/meeting_speakers.py', 'host/meetings/speakers.mjs', 'host/link/meetings.mjs', 'host/link/activity.mjs', 'assets/wespeaker.onnx', 'licenses/wespeaker-Apache-2.0.txt', 'THIRD_PARTY_NOTICES.md', 'host/notes/workspace/pdf-text-worker.mjs', 'host/notes/export/backup-worker.mjs', 'host/notes/import/import-worker.mjs', 'assets/print-math/katex.min.css', 'host-manifest.json', 'package.json', 'host/notes/import/service-files.mjs', 'host/notes/connect/granola.cjs', 'host/notes/connect/clickup.cjs', 'host/notes/ai/board-workers.mjs', 'host/notes/ai/model-speeds.mjs']) {
    if (!fs.existsSync(path.join(root, file))) problems.push(`${file} is missing`);
  }
  for (const extension of fs.existsSync(path.resolve(__dirname, '../extensions')) ? fs.readdirSync(path.resolve(__dirname, '../extensions')) : []) {
    if (!fs.existsSync(path.join(root, 'extensions', extension))) problems.push(`extensions/${extension} is missing`);
  }
  return problems;
}

module.exports = { check, hostPackages };
if (require.main === module) {
  const root = path.resolve(process.argv[2] || '.');
  const problems = check(root);
  if (problems.length) { console.error(`The package in ${root} is incomplete:\n  ${problems.join('\n  ')}`); process.exitCode = 1; }
  else console.log('PACKAGE_COMPLETE', root);
}
