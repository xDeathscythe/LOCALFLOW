// Model IDs come from Codex. A saved manual choice always wins.
async function listModels(client) {
  const models = new Map(), seen = new Set();
  let cursor;
  do {
    const page = await client.request('model/list', cursor ? { cursor } : {});
    for (const item of page.data) if (!item.hidden) models.set(item.model, item);
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw new Error('Codex returned a repeated model page.');
    seen.add(cursor);
  } while (cursor);
  return [...models.values()];
}

function recommended(models) {
  const primary = models.find(item => item.isDefault);
  // Respect a new catalog leader without reviving the old Astra default.
  if (primary && primary === models[0] && primary.model !== 'gpt-6-astra') return primary;
  return models.find(item => item.model === 'gpt-6.3-astra') || primary || models[0];
}

// Older builds stored the resolved Astra default in every conversation.
function restoreChoice(saved) {
  return { ...saved, autoModel: saved.autoModel ?? (!saved.model || saved.model === 'gpt-6-astra') };
}

function resolveModel(models, settings) {
  const pinned = !settings.autoModel && models.find(item => item.model === settings.model);
  return pinned || recommended(models);
}

function resolveSettings(models, settings) {
  const model = resolveModel(models, settings);
  if (!model) return settings;
  const effort = model.supportedReasoningEfforts?.some(item => item.reasoningEffort === settings.effort)
    ? settings.effort : model.defaultReasoningEffort;
  return { ...settings, model: model.model, effort, autoModel: settings.autoModel || settings.model !== model.model };
}

module.exports = { listModels, recommended, restoreChoice, resolveModel, resolveSettings };
