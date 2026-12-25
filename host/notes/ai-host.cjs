// AI for notes: writing, chat, agents, autofill (host/notes/ai/service.mjs). Loaded on first use, or shortly after start when agents wait.
const { existsSync } = require('node:fs');
const { join } = require('node:path');

exports.createAiHost = context => {
  let service, ready;
  const load = () => ready ||= (async () => {
    const { createAiService } = await import('./ai/service.mjs'), { directory, runtime, native, notify, getNotes, getAgent } = context;
    service = createAiService({
      directory, native, notify, getNotes, binary: runtime.resolveNiwaCodexBinary,
      getAgentSettings: async () => (await getAgent()).snapshot().settings,
      getMemory: async () => Object.values((await getAgent()).snapshot().memory?.documents || {}).flat().map(item => item.fact),
      startClaude: runtime.resolveClaudeSdk() ? async text => (await getAgent()).claudeStart(text) : undefined,
    });
    await service.start(); return service;
  })().catch(error => { ready = null; throw error; });
  context.onNotesChanged?.(change => service ? service.notesChanged(change) : undefined);
  context.onReady?.(() => { if (existsSync(join(context.directory, 'notes', 'workspace.sqlite'))) setTimeout(() => void load().catch(context.report), 5000).unref?.(); });
  context.onClose?.(() => service?.close());
  const names = ['aiStatus', 'aiSettings', 'aiSettingsSave', 'aiRun', 'aiCancel', 'aiBuild', 'aiBuildApply', 'aiUndo', 'aiInsert', 'autofillRun', 'aiPrompts', 'aiPromptSave', 'aiPromptRemove', 'aiPromptText', 'aiPickFiles', 'aiExport', 'aiHandOver',
    'aiChatList', 'aiChatRead', 'aiChatSend', 'aiChatRetry', 'aiChatStop', 'aiChatApprove', 'aiChatUndo', 'aiChatFeedback', 'aiChatChange', 'aiChatRemove',
    'agentList', 'agentSave', 'agentPause', 'agentDuplicate', 'agentRemove', 'agentRun', 'agentRuns', 'agentStop', 'agentApprove', 'agentUndo'];
  return { ...Object.fromEntries(names.map(name => [name, async value => (await load()).methods[name](value)])),
    pickFolder: async ({ title = 'Choose a folder' }) => (await context.native('open-dialog', { title, directory: true }))?.[0] || null };
};
