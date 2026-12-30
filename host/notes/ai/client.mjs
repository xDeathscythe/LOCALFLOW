import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { modelSpeeds } from './model-speeds.mjs';
import codex from '../../codex-client.cjs';
import modelCatalog from '../../model-catalog.cjs';

export const NOT_CONNECTED = 'No AI account is connected. Open Settings → AI and connect Codex.';
/** Text, data, or the content of an MCP tool with pictures. */
const contentItems = value => Array.isArray(value?.content) && value.content.every(item => ['text', 'image'].includes(item.type)) ? value.content.map(item => item.type === 'image' ? { type: 'inputImage', imageUrl: `data:${item.mimeType};base64,${item.data}` } : { type: 'inputText', text: item.text || '' }) : [{ type: 'inputText', text: typeof value === 'string' ? value : JSON.stringify(value) ?? 'null' }];
const offFeatures = Object.fromEntries(['shell_tool', 'unified_exec', 'multi_agent', 'multi_agent_v2', 'apps', 'plugins', 'browser_use', 'computer_use', 'memories', 'code_mode', 'image_generation'].map(name => [`features.${name}`, false]));

// Runs one turn with the user's own Codex sign-in. Every turn gets a fresh, unsaved thread: the text of notes
// never stays in Codex session files, and the only tools are the ones passed in here.
export function createAiClient({ directory, binary, getSettings = async () => ({}), Client = codex.CodexClient }) {
  const home = join(directory, 'niwa', 'codex'), cwd = join(directory, 'niwa', 'writing');
  const open = () => { mkdirSync(home, { recursive: true }); mkdirSync(cwd, { recursive: true }); return new Client(binary(), { cwd, env: { ...process.env, CODEX_HOME: home } }); };
  const running = new Set(), speeds = modelSpeeds(directory);
  let known, checking;

  async function inspect(client, settings) {
    const { account } = await client.request('account/read', { refreshToken: false });
    if (!account) return { connected: false, models: [] };
    const catalog = await modelCatalog.listModels(client);
    const preferred = modelCatalog.resolveModel(catalog, settings || await getSettings());
    const models = catalog.map(item => ({ model: item.model, label: item.displayName || item.model, ...(item.description ? { description: item.description } : {}), isDefault: item === preferred, efforts: (item.supportedReasoningEfforts || []).map(value => value.reasoningEffort), defaultEffort: item.defaultReasoningEffort, images: !item.inputModalities || item.inputModalities.includes('image') }));
    // Only what the account itself says: pictures are offered when its provider makes them.
    const { imageGeneration } = await client.request('modelProvider/capabilities/read').catch(() => ({}));
    return { connected: true, models, images: imageGeneration === true };
  }
  async function status({ refresh = false } = {}) {
    if (known && !refresh && Date.now() - known.at < 60_000) return known.value;
    checking ||= (async () => {
      let client;
      try { client = await codex.connectClient(open); known = { at: Date.now(), value: await inspect(client) }; return known.value; }
      catch (error) { return { connected: false, models: [], error: error.message }; }
      finally { client?.removeAllListeners(); client?.close(); checking = null; }
    })();
    return checking;
  }

  async function run({ instructions, input, images = [], schema, tools = [], web = false, model: wanted, effort: wantedEffort, onDelta, onTool, onImage, signal, timeoutMs = 180_000 }) {
    signal?.throwIfAborted();
    const started = performance.now(), firstWords = new Map();
    let modelId, first;
    const controller = new AbortController(); running.add(controller);
    let client; try { client = await codex.connectClient(open); } catch (error) { running.delete(controller); throw error; }
    let timer, threadId, answer = '', settled = false, cancel;
    const timeout = milliseconds => { clearTimeout(timer); timer = setTimeout(() => cancel(new Error('The AI request took too long. Try again.')), milliseconds); };
    try {
      return await new Promise((resolve, reject) => {
        const finish = (error, value) => { if (settled) return; settled = true; clearTimeout(timer);
          if (!error && onDelta && !schema && !signal?.aborted) {
            try { speeds.record(modelId, value, first - started, performance.now() - started); } catch { /* A failed local measurement must never lose an answer. */ }
          }
          error ? reject(error) : resolve(value); };
        cancel = error => { controller.abort(); finish(error); };
        const abort = () => cancel(new Error('Stopped.'));
        signal?.addEventListener('abort', abort, { once: true }); controller.signal.addEventListener('abort', () => finish(new Error('Stopped.')), { once: true });
        timeout(timeoutMs);
        client.on('closed', error => finish(error));
        client.on('request', async packet => {
          if (packet.method === 'currentTime/read') return client.respond(packet.id, { currentTimeAt: Math.floor(Date.now() / 1000) });
          if (packet.method !== 'item/tool/call') return client.reject(packet.id, 'Only the notes tools are available here.');
          const p = packet.params, tool = tools.find(item => item.name === p.tool);
          clearTimeout(timer); // waiting for the user or a long search does not count
          const id = p.callId || String(packet.id);
          try {
            if (!tool || p.threadId !== threadId) throw new Error('Unknown tool.');
            onTool?.({ id, name: tool.name, title: tool.title?.(p.arguments) || tool.name, status: 'running' });
            const value = await tool.execute(p.arguments || {}, controller.signal);
            onTool?.({ id, name: tool.name, title: tool.title?.(p.arguments, value) || tool.name, status: 'completed' });
            if (!settled) client.respond(packet.id, { success: true, contentItems: contentItems(value) });
          } catch (error) {
            onTool?.({ id, name: p.tool, title: tool?.title?.(p.arguments) || p.tool, status: 'failed', error: error.message });
            if (!settled) client.respond(packet.id, { success: false, contentItems: [{ type: 'inputText', text: error.message }] });
          } finally { if (!settled) timeout(timeoutMs); }
        });
        client.on('notification', ({ method, params: p }) => {
          if (p.threadId && p.threadId !== threadId) return;
          if (method === 'item/agentMessage/delta') {
            if (!firstWords.has(p.itemId) && /[\p{L}\p{N}]/u.test(p.delta)) firstWords.set(p.itemId, performance.now());
            onDelta?.(p.delta, p.itemId);
          }
          if (method === 'item/started' && p.item?.type === 'webSearch') onTool?.({ id: p.item.id, name: 'web', title: `Searching the web${p.item.query ? `: ${p.item.query}` : ''}`, status: 'running' });
          if (method === 'item/completed' && p.item?.type === 'webSearch') onTool?.({ id: p.item.id, name: 'web', title: `Searched the web${p.item.query ? `: ${p.item.query}` : ''}`, status: 'completed' });
          if (p.item?.type === 'imageGeneration') { onTool?.({ id: p.item.id, name: 'image', title: method === 'item/completed' ? 'Made a picture' : 'Making a picture', status: method === 'item/completed' ? p.item.failure ? 'failed' : 'completed' : 'running', ...(p.item.failure ? { error: 'The limit of your plan for pictures is reached.' } : {}) }); if (method === 'item/completed' && !p.item.failure) onImage?.(p.item); }
          if (method === 'item/completed' && p.item?.type === 'agentMessage' && p.item.text.trim()) { answer = p.item.text; first = firstWords.get(p.item.id) ?? performance.now(); }
          if (method === 'turn/completed') finish(p.turn?.status === 'completed' && answer.trim() ? null : new Error(p.turn?.error?.message || 'No answer was returned. Try again.'), answer);
          if (method === 'error' && !p.willRetry) finish(new Error(p.error?.message || 'The AI request failed.'));
        });
        void (async () => {
          if (controller.signal.aborted || signal?.aborted) throw new Error('Stopped.');
          const settings = await getSettings();
          const state = await inspect(client, settings); known = { at: Date.now(), value: state };
          if (!state.connected) throw new Error(NOT_CONNECTED);
          const model = state.models.find(item => item.model === wanted) || state.models.find(item => item.isDefault);
          if (!model) throw new Error('Your account offers no model for this.');
          if (images.length && !model.images) throw new Error(`${model.label} cannot read images. Choose another model.`);
          const effort = [wantedEffort, settings.effort].find(value => model.efforts.includes(value)) || model.defaultEffort;
          const { thread } = await client.request('thread/start', {
            cwd, model: model.model, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true, environments: [],
            dynamicTools: tools.map(tool => ({ type: 'function', name: tool.name, description: tool.description, inputSchema: tool.parameters })),
            config: { web_search: web ? 'live' : 'disabled', ...offFeatures, ...(onImage && state.images ? { 'features.image_generation': true } : {}) }, developerInstructions: instructions,
          });
          threadId = thread.id; modelId = model.model;
          if (settled) return;
          await client.request('turn/start', { threadId, model: model.model, effort, ...(schema ? { outputSchema: schema } : {}), input: [{ type: 'text', text: input, text_elements: [] }, ...images.flatMap(image => [{ type: 'text', text: `Image: ${image.title || ''}`, text_elements: [] }, { type: 'image', url: image.url }])] });
        })().catch(error => finish(error));
      });
    } finally { settled = true; clearTimeout(timer); controller.abort(); running.delete(controller); client.removeAllListeners(); client.on('closed', () => {}); client.close(); }
  }
  return { run, status, speeds: speeds.list, forget: () => { known = undefined; }, close: () => { for (const controller of running) controller.abort(); } };
}
