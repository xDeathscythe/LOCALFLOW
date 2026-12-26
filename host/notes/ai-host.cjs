// AI for notes: writing, chat, agents, autofill (host/notes/ai/service.mjs). Loaded on first use, or shortly after start when agents wait.
const { existsSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

exports.createAiHost = context => {
  let service, ready, known;
  const load = () => ready ||= (async () => {
    const { createAiService } = await import('./ai/service.mjs'), { createExternalTools } = await import('./ai/external.mjs'), { directory, runtime, native, notify, getNotes, getAgent } = context;
    service = createAiService({
      directory, native, notify, getNotes, binary: runtime.resolveNiwaCodexBinary,
      getAgentSettings: async () => (await getAgent()).snapshot().settings,
      getMemory: async () => Object.values((await getAgent()).snapshot().memory?.documents || {}).flat().map(item => item.fact),
      claude: runtime.resolveClaudeSdk() ? { start: async text => (await getAgent()).claudeStart(text), read: async id => (await getAgent()).claudeTask(id), stop: async id => (await getAgent()).claudeStop(id) } : undefined,
      // The connectors of Niwa, with programs of their own, and a browser that has none of the user's sign-ins.
      external: createExternalTools({ directory: join(directory, 'niwa'), bundled: require('../bundled-connectors.cjs').bundledConnectors(runtime.resourcesRoot()) }),
      calendar: async range => (await context.host.calendarGoogle(range)).entries.map(({ title, start, end, location, allDay }) => ({ title, start, end, location, allDay })),
      inbox: async value => context.inbox?.(value),
    });
    await service.start(); return service;
  })().catch(error => { ready = null; throw error; });
  context.onNotesChanged?.(change => { if (change.tree || change.ids?.some(id => !['workspace', 'inbox'].includes(id))) known = undefined; });
  context.onNotesChanged?.(change => service ? service.notesChanged(change) : undefined);
  context.onReady?.(() => { if (existsSync(join(context.directory, 'notes', 'workspace.sqlite'))) setTimeout(() => void load().catch(context.report), 5000).unref?.(); });
  context.onClose?.(() => service?.close());
  const names = ['aiBoardWorkers', 'aiModelSpeeds', 'aiStatus', 'aiSettings', 'aiSettingsSave', 'aiRun', 'aiCancel', 'aiBuild', 'aiBuildApply', 'aiUndo', 'aiInsert', 'autofillRun', 'aiPrompts', 'aiPromptSave', 'aiPromptRemove', 'aiPromptText', 'aiPickFiles', 'aiExport', 'aiHandOver', 'aiChartSave',
    'aiChatList', 'aiChatRead', 'aiChatSend', 'aiChatRetry', 'aiChatStop', 'aiChatApprove', 'aiChatUndo', 'aiChatFeedback', 'aiChatChange', 'aiChatRemove', 'aiChatPage',
    'agentList', 'agentSave', 'agentPause', 'agentDuplicate', 'agentRemove', 'agentRun', 'agentRuns', 'agentStop', 'agentApprove', 'agentUndo'];
  return { ...Object.fromEntries(names.map(name => [name, async value => (await load()).methods[name](value)])),
    /** The workspace with everybody who can be named: people in the notes and agents that answer to their name. */
    async workspaceRead(value) {
      const notes = await context.getNotes(), state = await notes.call('workspaceRead', value ?? {});
      try {
        if (!known) known = (await notes.call('peopleList', {})).people.slice(1);
        const folder = join(context.directory, 'notes', 'ai', 'agents'), agents = existsSync(folder) && readdirSync(folder).length ? (await load()).people() : [], names = new Set(agents.map(agent => agent.name.toLocaleLowerCase()));
        return { ...state, people: [...agents, ...known.filter(person => !names.has(person.name.toLocaleLowerCase()))] };
      } catch (error) { context.report(error); return state; }
    },
    pickFolder: async ({ title = 'Choose a folder' }) => (await context.native('open-dialog', { title, directory: true }))?.[0] || null };
};
