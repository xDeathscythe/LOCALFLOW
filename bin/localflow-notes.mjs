#!/usr/bin/env node
// localflow-notes: your LocalFlow notes from the command line, through the local API of the running app
// (Settings → Connections). Works the same on Windows and macOS; needs only Node 18 or later, which LocalFlow brings.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const HELP = `localflow-notes — read and change your LocalFlow notes from scripts.

Turn on "Allow connections" in LocalFlow → Settings → Connections and create a token, then:
  set LOCALFLOW_NOTES_TOKEN to the token (or pass --token, or --token-file PATH)

Commands
  status                                  the connection, the token's rights and its tools
  search WORDS [--limit N]                search titles and text
  find [WORDS] [--kind page,database] [--inside ID] [--database ID] [--titles]
       [--edited-from DATE] [--edited-to DATE] [--created-from DATE] [--created-to DATE] [--sort edited|created]
  list [--parent ID]                      pages with their path
  read ID                                 a page as Markdown, or the setup of a database
  create TITLE [--parent ID] [--text TEXT | --file PATH | --stdin]
  append ID [TEXT | --file PATH | --stdin] [--start]
  replace ID FIND REPLACEMENT             change an exact piece of text
  rename ID TITLE
  trash ID                                move to the trash (it can be restored in LocalFlow)
  files ID                                files and pictures on a page
  file-get ID URL [--out PATH]            save one of them
  file-add ID PATH [--start]              put a file on a page
  people                                  you and the names used in person properties
  query DATABASE [--view NAME] [--search WORDS] [--limit N]
  add-row DATABASE TITLE [--set "Name=Value" ...] [--text TEXT]
  templates DATABASE | views DATABASE
  tool NAME [JSON]                        call any tool of the MCP server by name
  tools                                   list those tools
  mcp                                     act as an MCP server on stdin and stdout, for AI tools that start a program

Options: --url http://127.0.0.1:PORT (or LOCALFLOW_NOTES_URL), --json for raw answers, --help.`;

function parse(argv) {
  const positional = [], options = { set: [] };
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (!value.startsWith('--')) { positional.push(value); continue; }
    const [key, inline] = value.slice(2).split(/=(.*)/s), flag = ['json', 'stdin', 'start', 'titles', 'help'].includes(key);
    const next = flag ? true : inline ?? argv[++index];
    if (next === undefined) throw new Error(`--${key} needs a value.`);
    if (key === 'set') options.set.push(next); else options[key.replace(/-(\w)/g, (_, letter) => letter.toUpperCase())] = next;
  }
  return { positional, options };
}
const readStdin = () => readFileSync(0, 'utf8');

export async function main(argv = process.argv.slice(2), { env = process.env, out = text => process.stdout.write(`${text}\n`), fetch: send = fetch } = {}) {
  const { positional: [command, ...args], options } = parse(argv);
  if (!command || options.help || command === 'help') { out(HELP); return 0; }
  const base = String(options.url || env.LOCALFLOW_NOTES_URL || 'http://127.0.0.1:47823').replace(/\/(mcp|v1)?\/?$/, '');
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw new Error('The address must be http://127.0.0.1:PORT, as shown in LocalFlow → Settings → Connections.');
  const token = (options.token || (options.tokenFile ? readFileSync(options.tokenFile, 'utf8') : env.LOCALFLOW_NOTES_TOKEN) || '').trim();
  if (command === 'mcp') { process.env.LOCALFLOW_NOTES_TOKEN = token; process.argv[2] = `${base}/mcp`; await import('../host/notes/mcp-stdio.mjs'); return null; }
  if (!token) throw new Error('Set LOCALFLOW_NOTES_TOKEN (create a token in LocalFlow → Settings → Connections), or pass --token.');
  const call = async (method, path, body) => {
    let response; try { response = await send(base + path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); }
    catch { throw new Error(`LocalFlow is not running at ${base}, or "Allow connections" is off.`); }
    const text = await response.text(), value = text ? JSON.parse(text) : null; if (!response.ok) throw new Error(value?.error || `LocalFlow answered ${response.status}.`); return value;
  };
  const tool = async (name, input = {}) => { const { result, error } = await call('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }); if (error) throw new Error(error.message); if (result.isError) throw new Error(result.content?.[0]?.text || 'The tool failed.'); return result.structuredContent; };
  const need = (count, usage) => { if (args.length < count) throw new Error(`Usage: localflow-notes ${usage}`); };
  const body = () => options.stdin ? readStdin() : options.file ? readFileSync(options.file, 'utf8') : options.text ?? args[1] ?? '';
  const q = value => encodeURIComponent(value);
  const show = (value, text) => out(options.json || !text ? JSON.stringify(value, null, 2) : text(value));
  const lines = results => results.map(item => `${item.id}  ${item.kind === 'page' ? '' : `[${item.kind}] `}${item.title}${item.path ? `  — ${item.path}` : ''}${item.snippet ? `\n    ${item.snippet.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`).join('\n') || 'Nothing found.';
  switch (command) {
    case 'status': show(await call('GET', '/v1'), value => `Connected to ${value.name} ${value.version} as "${value.token.name}" (${value.token.write ? 'read and write' : 'read only'}, ${value.token.pages === 'all' ? 'all pages' : `${value.token.pages.length} shared pages`}).\nTools: ${value.tools.join(', ')}`); break;
    case 'search': need(1, 'search WORDS'); show(await call('GET', `/v1/search?q=${q(args.join(' '))}${options.limit ? `&limit=${q(options.limit)}` : ''}`), value => lines(value.results)); break;
    case 'find': show(await tool('notes_find', { ...(args.length ? { query: args.join(' ') } : {}), ...(options.kind ? { kinds: options.kind.split(',') } : {}), ...(options.titles ? { titlesOnly: true } : {}), ...Object.fromEntries(['inside', 'database', 'editedFrom', 'editedTo', 'createdFrom', 'createdTo', 'sort'].filter(key => options[key]).map(key => [key, options[key]])), ...(options.limit ? { limit: Number(options.limit) } : {}) }), value => lines(value.results)); break;
    case 'list': show(await call('GET', `/v1/pages${options.parent ? `?parentId=${q(options.parent)}` : ''}`), value => lines(value.pages)); break;
    case 'read': need(1, 'read ID'); show(await call('GET', `/v1/pages/${q(args[0].replace(/^localflow-note:\/\//, '').split(/[#?]/)[0])}`), value => value.markdown !== undefined ? `# ${value.title}\n${value.properties ? `${Object.entries(value.properties).map(([key, item]) => `${key}: ${Array.isArray(item) ? item.join(', ') : item ?? ''}`).join('\n')}\n` : ''}\n${value.markdown}` : JSON.stringify(value, null, 2)); break;
    case 'create': need(1, 'create TITLE'); show(await call('POST', '/v1/pages', { title: args[0], ...(options.parent ? { parentId: options.parent } : {}), markdown: options.stdin ? readStdin() : options.file ? readFileSync(options.file, 'utf8') : options.text ?? '' }), value => `Created ${value.id}  ${value.title ?? args[0]}`); break;
    case 'append': need(1, 'append ID TEXT'); show(await call('POST', `/v1/pages/${q(args[0])}/append`, { markdown: body(), position: options.start ? 'start' : 'end' }), () => 'Added.'); break;
    case 'replace': need(3, 'replace ID FIND REPLACEMENT'); show(await call('POST', `/v1/pages/${q(args[0])}/replace`, { find: args[1], replacement: args[2] }), () => 'Changed.'); break;
    case 'rename': need(2, 'rename ID TITLE'); show(await call('PATCH', `/v1/pages/${q(args[0])}`, { title: args[1] }), () => 'Renamed.'); break;
    case 'trash': need(1, 'trash ID'); show(await call('DELETE', `/v1/pages/${q(args[0])}`), () => 'Moved to the trash.'); break;
    case 'files': need(1, 'files ID'); show(await call('GET', `/v1/pages/${q(args[0])}/files`), value => value.files.map(file => `${file.name}  ${file.missing ? 'missing' : `${file.type}, ${file.size} bytes`}\n    ${file.url}`).join('\n') || 'No files.'); break;
    case 'file-get': { need(2, 'file-get ID URL [--out PATH]'); const value = await call('GET', `/v1/pages/${q(args[0])}/file?url=${q(args[1])}`), target = options.out || value.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_'); writeFileSync(target, Buffer.from(value.base64, 'base64')); show({ ...value, base64: undefined, saved: target }, () => `Saved ${target}`); break; }
    case 'file-add': need(2, 'file-add ID PATH'); show(await call('POST', `/v1/pages/${q(args[0])}/files`, { name: basename(args[1]), base64: readFileSync(args[1]).toString('base64'), position: options.start ? 'start' : 'end' }), value => `Added ${value.name}: ${value.url}`); break;
    case 'people': show(await call('GET', '/v1/people'), value => [`You: ${value.me.name || '(no name in Settings)'}`, ...value.people.map(person => `${person.name}${person.email ? ` <${person.email}>` : ''}`)].join('\n')); break;
    case 'query': need(1, 'query DATABASE'); show(await call('POST', `/v1/databases/${q(args[0])}/query`, { ...(options.view ? { view: options.view } : {}), ...(options.search ? { search: options.search } : {}), limit: Number(options.limit) || 50 })); break;
    case 'add-row': { need(2, 'add-row DATABASE TITLE'); const properties = Object.fromEntries(options.set.map(item => { const at = item.indexOf('='); if (at < 1) throw new Error(`--set needs Name=Value, not “${item}”.`); return [item.slice(0, at), item.slice(at + 1)]; })); show(await call('POST', `/v1/databases/${q(args[0])}/rows`, { title: args[1], properties, ...(options.text ? { markdown: options.text } : {}) }), value => `Added ${value.id ?? ''}  ${args[1]}`); break; }
    case 'templates': need(1, 'templates DATABASE'); show(await call('GET', `/v1/databases/${q(args[0])}/templates`), value => value.templates.map(item => `${item.id}  ${item.name}${item.defaultIn.length ? `  (new rows in ${item.defaultIn.join(', ')})` : ''}`).join('\n') || 'No templates.'); break;
    case 'views': need(1, 'views DATABASE'); show(await call('GET', `/v1/databases/${q(args[0])}/views`), value => value.views.map(view => `${view.id}  ${view.name}  [${view.type}]`).join('\n')); break;
    case 'tools': { const { result } = await call('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }); show(result.tools, list => list.map(item => `${item.name}${item.annotations?.readOnlyHint ? '' : ' (writes)'}\n    ${item.description}`).join('\n')); break; }
    case 'tool': need(1, 'tool NAME [JSON]'); show(await tool(args[0], args[1] ? JSON.parse(args[1]) : {})); break;
    default: throw new Error(`Unknown command “${command}”. See localflow-notes --help.`);
  }
  return 0;
}

const direct = process.argv[1] && /localflow-notes(\.mjs)?$/.test(process.argv[1].replace(/\\/g, '/'));
if (direct) main().then(code => { if (code !== null) process.exitCode = code; }, error => { process.stderr.write(`localflow-notes: ${error.message}\n`); process.exitCode = 1; });
