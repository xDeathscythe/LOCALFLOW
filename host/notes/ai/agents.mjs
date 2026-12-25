import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { createFolderStore } from './store.mjs';
import { runAssistant } from './assistant.mjs';
import { undoChanges } from './access.mjs';
import { checkRepeat, nextRun } from './schedule.mjs';

export const TRIGGERS = ['manual', 'schedule', 'page_added', 'page_removed', 'page_changed', 'property_changed', 'comment_added'];
const MAX_RUNS = 50, MAX_ACTIVE = 2, MAX_PER_HOUR = 30, SETTLE = 3000;

// The user's own agents: instructions, granted pages, a trigger and a log. They run only while LocalFlow runs.
export function createAgents({ directory, client, notes: getNotes, emit, settings, memory, now = Date.now, settle = SETTLE }) {
  const store = createFolderStore(join(directory, 'agents')), runs = createFolderStore(join(directory, 'agent-runs')), live = new Map(), queue = [], baselines = new Map();
  for (const run of runs.all()) if (['running', 'waiting'].includes(run.status)) runs.save({ ...run, status: 'stopped', endedAt: run.endedAt || run.startedAt, error: 'LocalFlow closed before this run ended.' });
  let timer, changed, closed = false; const pendingIds = new Set(); let treeChanged = false;
  const publicRun = run => ({ ...run, changes: run.changes?.map(({ id, label, pageId }) => ({ id, label, pageId })), approvals: [...(live.get(run.id)?.approvals.values() || [])].map(({ finish, ...approval }) => approval) });
  const summary = agent => ({ ...agent, running: [...live.values()].some(run => run.agentId === agent.id) || queue.some(item => item.agent.id === agent.id) });
  const publish = agent => emit({ type: 'agent', agent: summary(agent) });
  const publishRun = run => emit({ type: 'agent-run', run: publicRun(run) });
  const runsOf = id => runs.all().filter(run => run.agentId === id).sort((a, b) => b.startedAt - a.startedAt);

  async function snapshot(agent) {
    const { type, targetId, property } = agent.trigger, notes = await getNotes();
    if (type === 'page_added' || type === 'page_removed') { const { items } = await notes.list(), find = nodes => { for (const node of nodes) { if (node.id === targetId) return node; const inside = find(node.children || []); if (inside) return inside; } }; const target = find(items); if (!target) throw new Error('The watched page was deleted.'); return new Map((target.children || []).map(child => [child.id, child.label])); }
    if (type === 'page_changed') { const page = await notes.read(targetId); return new Map([[targetId, page.revision]]); }
    if (type === 'property_changed') {
      const { database } = await notes.databasePage({ id: targetId, metadataOnly: true }); if (!database.properties.some(item => item.id === property)) throw new Error('The watched property was deleted.');
      const { rows } = await notes.databaseRead(targetId); return new Map(rows.map(row => [row.pageId || row.id, JSON.stringify(row.values[property] ?? null)]));
    }
    if (type === 'comment_added') return new Map((await notes.call('commentsList', { pageId: targetId })).threads.flatMap(thread => thread.comments.map(comment => [comment.id, comment.text])));
    return new Map();
  }
  // An agent belongs to the workspace it was made in and waits while another one is open.
  let place = 'main'; const away = agent => (agent.workspace || 'main') !== place;
  const watches = agent => !agent.paused && !['manual', 'schedule'].includes(agent.trigger.type);
  const rebase = async agent => { if (!watches(agent) || away(agent)) { baselines.delete(agent.id); return; } baselines.set(agent.id, await snapshot(agent)); };
  const pause = (agent, error) => { Object.assign(agent, { paused: true, error }); store.save(agent); publish(agent); };

  async function detect() {
    changed = undefined; const ids = new Set(pendingIds), tree = treeChanged; pendingIds.clear(); treeChanged = false;
    for (const agent of store.all().filter(watches)) {
      if (summary(agent).running) continue; // its own changes become the new state after the run
      if (!tree && !ids.has(agent.trigger.targetId)) continue;
      if (away(agent)) continue;
      try {
        const before = baselines.get(agent.id), after = await snapshot(agent); baselines.set(agent.id, after);
        if (!before) continue;
        const { type, value } = agent.trigger;
        if (type === 'page_removed') { const gone = [...before].filter(([id]) => !after.has(id)).map(([, title]) => title); if (gone.length) enqueue(agent, 'Page removed', { text: `Removed: ${gone.slice(0, 20).join(', ')}` }); continue; }
        const touched = [...after].filter(([id, state]) => type === 'property_changed' ? before.has(id) && before.get(id) !== state && (value === undefined || value === '' || state === JSON.stringify(value) || (Array.isArray(JSON.parse(state)) && JSON.parse(state).includes(value))) : type === 'page_changed' ? before.get(id) !== state : !before.has(id)).map(([id]) => id);
        if (touched.length) enqueue(agent, { page_added: 'New page', page_changed: 'Page changed', property_changed: 'Property changed', comment_added: 'New comment' }[type], type === 'comment_added' ? { comments: touched.map(id => after.get(id)), pageIds: [agent.trigger.targetId] } : { pageIds: touched.slice(0, 20) });
      } catch (error) { pause(agent, error.message); }
    }
  }
  function enqueue(agent, reason, value = {}) {
    if (settings().enabled === false) return;
    if (runsOf(agent.id).filter(run => run.startedAt > now() - 3_600_000 && run.reason !== 'Started by you').length >= MAX_PER_HOUR) return pause(agent, `Paused: it started ${MAX_PER_HOUR} times within one hour. Check its trigger.`);
    if (queue.some(item => item.agent.id === agent.id && item.reason === reason && !value.pageIds && !value.text)) return;
    queue.push({ agent, reason, value }); publish(agent); next();
  }
  function next() { while (!closed && live.size < MAX_ACTIVE) { const index = queue.findIndex(item => ![...live.values()].some(run => run.agentId === item.agent.id)); if (index < 0) return; const [{ agent, reason, value }] = queue.splice(index, 1); void execute(agent, reason, value); } }

  async function execute(agent, reason, value) {
    const controller = new AbortController(), run = { id: randomUUID(), agentId: agent.id, reason, startedAt: now(), status: 'running', text: '', steps: [], pageIds: value.pageIds };
    const active = { agentId: agent.id, controller, approvals: new Map() }; live.set(run.id, active); runs.save(run); publishRun(run); publish(agent);
    try {
      const notes = await getNotes(), options = settings(), pages = agent.pages === 'all' ? null : agent.pages;
      const approve = agent.write && agent.approval !== 'auto' ? (request, abort) => new Promise(resolve => {
        const id = randomUUID(), finish = allowed => { clearTimeout(limit); if (!active.approvals.delete(id)) return; abort?.removeEventListener('abort', decline); run.status = active.approvals.size ? 'waiting' : 'running'; publishRun(run); resolve(allowed); }, decline = () => finish(false);
        const limit = setTimeout(decline, 30 * 60_000); limit.unref?.();
        active.approvals.set(id, { id, ...request, finish }); abort?.addEventListener('abort', decline, { once: true }); run.status = 'waiting'; publishRun(run);
        emit({ type: 'agent-attention', agentId: agent.id, runId: run.id, name: agent.name, title: request.title });
      }) : undefined;
      const result = await runAssistant({
        client, notes, pages, write: agent.write, author: agent.name, web: agent.web, model: agent.model, effort: agent.effort, approve, signal: controller.signal, memory: options.memory ? await memory() : '',
        instructions: `You run as the agent “${agent.name}”, without the user in front of you. Do the task completely, then report in a few sentences what you did.\n\n${agent.instructions}`,
        input: `Started: ${reason}.${value.pageIds?.length ? `\nPages concerned: ${value.pageIds.map(id => `localflow-note://${id}`).join(', ')}` : ''}${value.comments ? `\n<new_comments>\n${value.comments.join('\n')}\n</new_comments>` : ''}${value.text ? reason === 'Started by you' ? `\nThe user adds: ${value.text}` : `\n${value.text}` : ''}\nDo your task now.`,
        onStep: step => { const index = run.steps.findIndex(item => item.id === step.id); if (index < 0) run.steps.push(step); else run.steps[index] = step; if (run.steps.length > 100) run.steps.shift(); publishRun(run); },
      });
      Object.assign(run, { status: 'done', text: result.text, sources: result.sources, changes: result.journal }); agent.error = undefined;
    } catch (error) { const stopped = controller.signal.aborted; Object.assign(run, { status: stopped ? 'stopped' : 'failed', error: stopped ? undefined : error.message, changes: error.journal }); if (!stopped) agent.error = error.message; }
    run.endedAt = now(); live.delete(run.id);
    if (store.get(agent.id)) {
      agent.lastRunAt = run.endedAt; store.save(agent); runs.save(run); for (const old of runsOf(agent.id).slice(MAX_RUNS)) runs.remove(old.id);
      await rebase(agent).catch(error => pause(agent, error.message)); publishRun(run); publish(agent);
    }
    if (!closed) next();
  }
  function tick() {
    for (const agent of store.all()) {
      if (agent.paused || agent.trigger.type !== 'schedule' || !agent.nextAt || agent.nextAt > now() || away(agent)) continue;
      agent.nextAt = nextRun(agent.trigger.repeat, now()); if (!agent.nextAt) agent.paused = true; store.save(agent); enqueue(agent, 'Schedule');
    }
  }
  async function validate(value) {
    const name = String(value.name || '').trim(), instructions = String(value.instructions || '').trim(), trigger = value.trigger || { type: 'manual' };
    if (!name || name.length > 100) throw new Error('Give the agent a name of 1–100 characters.');
    if (!instructions || instructions.length > 50_000) throw new Error('Write what the agent should do.');
    if (value.pages !== 'all' && (!Array.isArray(value.pages) || !value.pages.length || value.pages.length > 200)) throw new Error('Choose the pages this agent may use.');
    if (!TRIGGERS.includes(trigger.type)) throw new Error('Choose when the agent runs.');
    if (trigger.type === 'schedule') checkRepeat(trigger.repeat);
    if (!['manual', 'schedule'].includes(trigger.type) && !trigger.targetId) throw new Error('Choose the page or database to watch.');
    if (trigger.type === 'property_changed' && !trigger.property) throw new Error('Choose the property to watch.');
    return { name, instructions, icon: value.icon ? String(value.icon).slice(0, 16) : undefined, pages: value.pages, write: Boolean(value.write), approval: value.approval === 'auto' ? 'auto' : 'ask', web: Boolean(value.web), model: value.model || undefined, effort: value.effort || undefined, trigger, paused: Boolean(value.paused) };
  }
  const methods = {
    list: () => store.all().sort((a, b) => a.name.localeCompare(b.name)).map(summary),
    async save(value) {
      const next = await validate(value), previous = value.id ? store.find(value.id, 'Agent') : null;
      const agent = { ...(previous || { id: randomUUID(), createdAt: now(), ...(place === 'main' ? {} : { workspace: place }) }), ...next, error: undefined }; agent.nextAt = !agent.paused && agent.trigger.type === 'schedule' ? nextRun(agent.trigger.repeat, now()) : undefined;
      if (agent.trigger.type === 'schedule' && !agent.paused && !agent.nextAt) throw new Error('This schedule has no further date.');
      await rebase(agent); store.save(agent); publish(agent); return summary(agent);
    },
    async pause({ id, paused }) { const agent = store.find(id, 'Agent'); return methods.save({ ...agent, paused: Boolean(paused) }); },
    async duplicate({ id }) { const { id: old, createdAt, lastRunAt, nextAt, ...agent } = store.find(id, 'Agent'); return methods.save({ ...agent, name: `${agent.name.slice(0, 90)} (copy)`, paused: true }); },
    remove({ id }) { store.find(id, 'Agent'); for (const run of live.values()) if (run.agentId === id) run.controller.abort(); for (let index = queue.length; index--;) if (queue[index].agent.id === id) queue.splice(index, 1); runsOf(id).forEach(run => runs.remove(run.id)); store.remove(id); baselines.delete(id); emit({ type: 'agent-removed', id }); return true; },
    run({ id, text, pageIds }) { settings().assertEnabled(); const agent = store.find(id, 'Agent'); if (summary(agent).running) throw new Error('This agent is already running.'); enqueue(agent, 'Started by you', { text, pageIds }); return true; },
    runs: ({ id }) => runsOf(id).map(publicRun),
    stop({ id }) { let stopped = false; for (const run of live.values()) if (run.agentId === id) { stopped = true; for (const approval of [...run.approvals.values()]) approval.finish(false); run.controller.abort(); } for (let index = queue.length; index--;) if (queue[index].agent.id === id) { queue.splice(index, 1); stopped = true; } const agent = store.get(id); if (agent) publish(agent); return stopped; },
    approve({ runId, id, allow }) { const approval = live.get(runId)?.approvals.get(id); if (!approval) throw new Error('This request is no longer open.'); approval.finish(allow === true); return true; },
    async undo({ runId }) { const run = runs.find(runId, 'Run'); if (!run.changes?.length || run.undone) throw new Error('There is nothing to undo.'); await undoChanges(await getNotes(), run.changes); run.undone = true; runs.save(run); const agent = store.get(run.agentId); if (agent) await rebase(agent).catch(() => {}); publishRun(run); return true; },
  };
  return {
    methods,
    async start() { place = (await getNotes()).workspaces?.active() || 'main'; for (const agent of store.all().filter(watches)) await rebase(agent).catch(error => pause(agent, error.message)); tick(); timer = setInterval(tick, 30_000); timer.unref?.(); },
    tick,
    notesChanged({ ids = [], tree, workspace }) { if (workspace) place = workspace; if (closed || !store.all().some(watches)) return; ids.forEach(id => pendingIds.add(id)); treeChanged ||= Boolean(tree); clearTimeout(changed); changed = setTimeout(() => void detect(), settle); changed.unref?.(); },
    close() { closed = true; clearInterval(timer); clearTimeout(changed); for (const run of live.values()) run.controller.abort(); },
  };
}
