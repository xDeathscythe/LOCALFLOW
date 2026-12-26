// A stand-in for the Codex program in interface tests: the same JSON lines, fixed answers, no network and no account.
// Node starts it as the file "app-server" of the working folder, so it works the same on Windows and macOS.
const { createInterface } = require('node:readline');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const send = value => process.stdout.write(JSON.stringify(value) + '\n'), notify = (method, params) => send({ method, params: { threadId: 'thread', ...params } }), wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let thread, sequence = 0; const waiting = new Map();
const tool = (name, args) => new Promise(resolve => { const id = `tool-${++sequence}`; waiting.set(id, resolve); send({ id, method: 'item/tool/call', params: { threadId: 'thread', callId: id, tool: name, arguments: args } }); });
const parse = value => { try { return JSON.parse(value.contentItems[0].text); } catch { return null; } };
const property = (name, type, options = [], formula = null) => ({ name, type, options, formula, numberFormat: null });
async function answer(turn) {
  const input = turn.input[0].text, request = input.match(/<request>\n([\s\S]*?)\n<\/request>/)?.[1] || input, schema = turn.outputSchema?.properties, page = input.match(/<open_page id="([\w-]+)" title="([^"]*)"/);
  if (schema?.views) return JSON.stringify({ title: 'Reading list', description: 'Books to read', properties: [property('Book', 'title'), property('State', 'select', ['Next', 'Reading', 'Done']), property('Pages', 'number')], views: [{ name: 'All books', type: 'table', groupBy: null, dateProperty: null, sorts: [] }, { name: 'By state', type: 'board', groupBy: 'State', dateProperty: null, sorts: [] }], rows: [{ title: 'Middlemarch', values: [{ property: 'State', value: 'Next' }, { property: 'Pages', value: '880' }] }] });
  if (schema?.expression) return JSON.stringify({ name: 'Double', expression: 'prop("Pages") * 2', explanation: 'Twice the number of pages.' });
  if (schema?.questions) return JSON.stringify({ title: 'Suggest a book', description: 'Tell us what to read next.', submitLabel: 'Send', doneTitle: 'Thank you', doneText: 'We will read it.', questions: [{ property: 'Book', title: 'Which book?', description: '', required: true, long: false }] });
  if (schema?.value) return JSON.stringify({ value: schema.value.type === 'array' ? ['fixture'] : 'Filled by AI' });
  if (thread.dynamicTools?.length) {
    if (/wait forever/i.test(request)) return new Promise(() => {});
    const database = input.match(/<(?:open|chosen)_page id="([\w-]+)" title="[^"]*" kind="database"/)?.[1];
    if (/chart/i.test(request) && database) { const result = await tool('notes_chart', { id: database, type: 'bar', x: 'State', value: { aggregation: 'sum', property: 'Hours' }, title: 'Hours by state' }); return result.success ? 'Most hours are still **open**.' : result.contentItems[0].text; }
    if (/only the urgent/i.test(request) && database) { const result = await tool('notes_change_database', { id: database, changeViews: [{ view: 'Table', name: 'Open tasks', filter: { operator: 'and', filters: [{ property: 'State', operator: 'is', value: 'Open' }] }, sorts: [{ property: 'Hours', direction: 'desc' }] }] }); return result.success ? 'The view shows open tasks now.' : result.contentItems[0].text; }
    if (/person/i.test(request)) return `Bo has ${(input.match(/"assigned":\[(.*?)\]/)?.[1].match(/pageId/g) || []).length} task.`;
    const found = parse(await tool('notes_search', { query: 'launch' })), source = found?.results?.[0];
    if (source) await tool('notes_read', { id: source.id });
    let changed = '';
    if (/add a line/i.test(request) && page) { const result = await tool('notes_append', { id: page[1], markdown: 'A line written by AI.' }); changed = result.success ? ' I added the line.' : ' You declined the change.'; }
    const text = `The launch is on **12 March**${source ? `, see [${source.title}](localflow-note://${source.id})` : ''}.${changed}\n\n| Item | Cost |\n| --- | --- |\n| Print | 400 |`;
    for (const part of text.match(/[\s\S]{1,12}/g)) { notify('item/agentMessage/delta', { itemId: 'answer', delta: part }); await wait(5); }
    return text;
  }
  return `Rewritten: ${JSON.parse(input).sourceText || JSON.parse(input).request}`;
}
createInterface({ input: process.stdin }).on('line', async line => {
  const packet = JSON.parse(line), { id, method, params } = packet;
  if (!method) { waiting.get(id)?.(packet.result || {}); waiting.delete(id); return; }
  if (id === undefined) return;
  const signedOut = existsSync(join(process.env.LOCALFLOW_USER_DATA, 'signed-out'));
  if (method === 'account/read') return send({ id, result: { account: signedOut ? null : { type: 'chatgpt', email: 'reader@example.com' } } });
  if (method === 'model/list') return send({ id, result: { data: [{ model: 'fixture-1', displayName: 'Fixture 1', isDefault: true, defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['low', 'medium', 'high'].map(reasoningEffort => ({ reasoningEffort })) }] } });
  if (method === 'thread/start') { thread = params; return send({ id, result: { thread: { id: 'thread' } } }); }
  if (method === 'turn/start') {
    send({ id, result: { turn: { id: 'turn' } } });
    const text = await answer(params); notify('item/completed', { item: { id: 'answer', type: 'agentMessage', text } }); notify('turn/completed', { turn: { id: 'turn', status: 'completed', items: [] } }); return;
  }
  send({ id, result: {} });
});
