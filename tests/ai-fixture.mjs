import { EventEmitter } from 'node:events';

// Stands in for the Codex client. `FakeClient.play` gets the request text and may call tools before it answers.
export class FakeClient extends EventEmitter {
  static connected = true; static images = false; static calls = []; static open = 0;
  static play = async () => 'Fixture answer';
  constructor() { super(); FakeClient.open++; this.waiting = new Map(); this.sequence = 0; }
  async initialize() {}
  async request(method, params) {
    if (method === 'account/read') return { account: FakeClient.connected ? { type: 'chatgpt' } : null };
    if (method === 'model/list') return { data: [{ model: 'fixture', displayName: 'Fixture model', isDefault: true, defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['low', 'medium', 'high'].map(reasoningEffort => ({ reasoningEffort })) }] };
    if (method === 'modelProvider/capabilities/read') return { imageGeneration: FakeClient.images, webSearch: true };
    if (method === 'thread/start') { this.thread = params; return { thread: { id: 'thread' } }; }
    if (method === 'turn/start') { const call = { thread: this.thread, turn: params, input: params.input[0].text }; FakeClient.calls.push(call); setTimeout(() => void this.answer(call), 0); return { turn: { id: 'turn' } }; }
    return {};
  }
  async answer(call) {
    const tool = (name, args) => new Promise(resolve => { const id = `call-${++this.sequence}`; this.waiting.set(id, resolve); this.emit('request', { id, method: 'item/tool/call', params: { threadId: 'thread', callId: id, tool: name, arguments: args } }); });
    const say = text => this.emit('notification', { method: 'item/agentMessage/delta', params: { threadId: 'thread', itemId: 'answer', delta: text } });
    const image = item => this.emit('notification', { method: 'item/completed', params: { threadId: 'thread', item: { id: 'image', type: 'imageGeneration', ...item } } });
    try {
      const text = await FakeClient.play({ ...call, tool, say, image });
      this.emit('notification', { method: 'item/completed', params: { threadId: 'thread', item: { id: 'answer', type: 'agentMessage', text } } });
      this.emit('notification', { method: 'turn/completed', params: { threadId: 'thread', turn: { status: 'completed' } } });
    } catch (error) { this.emit('notification', { method: 'turn/completed', params: { threadId: 'thread', turn: { status: 'failed', error: { message: error.message } } } }); }
  }
  respond(id, result) { const text = result.contentItems?.[0]?.text ?? ''; let value; try { value = JSON.parse(text); } catch { value = text; } this.waiting.get(id)?.({ ok: result.success, value }); }
  reject(id, message) { this.waiting.get(id)?.({ ok: false, value: message }); }
  close() { if (!this.closed) { this.closed = true; FakeClient.open--; } }
}
