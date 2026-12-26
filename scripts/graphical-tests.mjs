// Decides from the changed files whether the tests that open real windows are needed. The rule is in AGENTS.md.
//   node scripts/graphical-tests.mjs --check                 prints true or false (CI: also writes GITHUB_OUTPUT)
//   node scripts/graphical-tests.mjs --run <test> [args]     runs the test only after a graphical change
//   … --force, or LOCALFLOW_GRAPHICAL=1                      runs it anyway; LOCALFLOW_GRAPHICAL=0 skips it
//   … --base <commit>                                        compares with this commit instead of the last push
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const graphical = [
  /^src\/(?!types\.ts$|katex\.d\.ts$|lib\/).+/, // React components, pages, styles and pictures
  /^src\/lib\/(desktop|asset-url|quick-note|lazy-math|audio-recording)\.ts$/, // parts that talk to the window
  /^(index|note|notes|command)\.html$/, /^public\//, /^assets\/(?!tts\/)/, /^vite\.config\.ts$/, /^components\.json$/,
  /^src-tauri\/(icons|capabilities)\//, /^src-tauri\/(tauri[^/]*\.conf\.json|build\.rs|Info\.plist|Cargo\.(toml|lock))$/,
  /^src-tauri\/src\/(main|native|paste|meeting\w*|location|spelling|edge|edge_region|panel|quick_note|command_search|shell|notes_shell|text_tools|capture|assets|uploads|embeds|test_driver)\.rs$/,
  /^scripts\/macos-input\.swift$/,
  /^tests\/(native-|tree-motion|macos-(target|windows)|brainstorm-fixture|meeting-note-fixture|text-selection-fixture)/,
];
// A release raises the version in these files; that alone changes nothing on screen.
const versioned = /^src-tauri\/(tauri[^/]*\.conf\.json|Cargo\.(toml|lock))$/;
const git = (...args) => { const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64_000_000 }); return result.status === 0 ? result.stdout.trim() : null; };

export const isGraphical = file => graphical.some(rule => rule.test(file));
export const onlyVersion = diff => { const lines = diff.split('\n').filter(line => /^[+-](?![+-]{2} )/.test(line)); return lines.length > 0 && lines.every(line => /^[+-]\s*"?version"?\s*[:=]\s*"[\d.]+"\s*,?\s*$/.test(line)); };
export function decide(files, diffOf = () => '') {
  const reasons = files.filter(file => isGraphical(file) && !(versioned.test(file) && onlyVersion(diffOf(file))));
  return { graphical: reasons.length > 0, reasons };
}
function base(requested) {
  const known = value => value && !/^0+$/.test(value) ? git('rev-parse', '--verify', '--quiet', `${value}^{commit}`) : null;
  if (requested) return known(requested);
  // Locally: everything that is not pushed yet, or the last commit when all is pushed.
  const upstream = known('@{upstream}') || (known('origin/main') && git('merge-base', 'HEAD', 'origin/main'));
  return upstream && upstream !== git('rev-parse', 'HEAD') ? git('merge-base', 'HEAD', upstream) : git('status', '--porcelain', '--untracked-files=no') ? git('rev-parse', 'HEAD') : known('HEAD~1');
}
export function inspect(requested, committedOnly = false) {
  const from = base(requested);
  if (!from) return { graphical: true, reasons: ['No earlier commit to compare with.'] };
  const range = committedOnly ? [from, 'HEAD'] : [from];
  const files = (git('diff', '--name-only', '--no-renames', ...range) || '').split('\n').filter(Boolean);
  if (!committedOnly) files.push(...(git('ls-files', '--others', '--exclude-standard') || '').split('\n').filter(Boolean));
  return { from, files, ...decide(files, file => git('diff', '--unified=0', ...range, '--', file) || '') };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), take = name => { const at = args.indexOf(name); return at < 0 ? undefined : args.splice(at, 2)[1]; };
  const requested = take('--base') || process.env.LOCALFLOW_GRAPHICAL_BASE, setting = process.env.LOCALFLOW_GRAPHICAL;
  const forced = args.includes('--force') || setting === '1', run = args.indexOf('--run');
  const result = forced ? { graphical: true, reasons: ['Requested by hand.'] } : setting === '0' ? { graphical: false, reasons: [] } : inspect(requested, args.includes('--check'));
  const list = result.reasons.slice(0, 12).join('\n  ') + (result.reasons.length > 12 ? `\n  and ${result.reasons.length - 12} more` : '');
  if (args.includes('--check')) {
    console.log(result.graphical);
    console.error(result.graphical ? `Graphical tests run because of:\n  ${list}` : `No graphical change since ${result.from || 'the last push'}; the tests that open windows are skipped.`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `graphical=${result.graphical}\n`);
  } else if (run >= 0) {
    if (!result.graphical) console.log(`GRAPHICAL_TEST_SKIPPED nothing graphical changed (${result.files?.length ?? 0} files compared). Add --force to run it anyway.`);
    else {
      console.log(`Graphical test runs because of:\n  ${list}`);
      process.exitCode = spawnSync(process.execPath, args.slice(run + 1).filter(value => value !== '--force'), { stdio: 'inherit' }).status ?? 1;
    }
  } else { console.error('Use --check or --run <test>.'); process.exitCode = 1; }
}
