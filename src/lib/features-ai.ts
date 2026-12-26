// AI for notes, agents and local connections behind notesCall. Host side: host/notes/ai/service.mjs and host/notes/local-api.mjs.
import type { ChartData, ChartSettings, Condition, Property, Repeat } from './database';

export type AiTask = 'improve' | 'proofread' | 'shorter' | 'longer' | 'tone' | 'simplify' | 'explain' | 'summarise' | 'translate' | 'action_items' | 'continue' | 'reformat' | 'suggest' | 'title' | 'ask'
  | 'draft' | 'outline' | 'brainstorm' | 'pros_cons' | 'email' | 'agenda' | 'blog' | 'social' | 'story' | 'poem' | 'table' | 'diagram' | 'flowchart';
export type BoardWorker = 'claude' | 'codex' | 'cursor';
export type ModelSpeed = { model: string; count: number; first: number; rate: number };
export type AiModel = { model: string; label: string; description?: string; isDefault: boolean; efforts: string[]; defaultEffort?: string; images: boolean };
export type AiStatus = { enabled: boolean; /** the Claude add-on is set up: aiHandOver starts one of its background tasks */ claude?: boolean; connected: boolean; models: AiModel[]; /** the account makes pictures */ images?: boolean; /** MCP connectors from Settings → Connections */ connectors?: { id: string; enabled: boolean; transport: string }[]; error?: string };
export type AiSettings = { enabled: boolean; name: string; icon: string; model: string; effort: string; pinnedModels: string[]; approval: 'ask' | 'auto'; web: boolean; memory: boolean; instructions: string; instructionPages: string[]; style: string; stylePages: string[] };
export type AiPrompt = { id: string; name: string; prompt: string; pageId?: string; icon?: string; favorite?: boolean; updatedAt: number };
export type AiStep = { id: string; name: string; title: string; status: 'running' | 'completed' | 'failed'; error?: string };
export type AiChange = { id: string; label: string; pageId: string };
export type AiApproval = { id: string; tool: string; title: string; page?: { id: string; title: string }; before?: string; after?: string; lines: string[]; /** a site or connector tool: label of the button that remembers the answer */ always?: string; key?: string };
/** A chart of an answer: values and settings as they were then. */
export type AiChart = { id: string; databaseId: string; viewId: string; title: string; settings: ChartSettings; filter?: Condition; properties: Property[]; data: ChartData };
export type AiSource = { id: string; title: string };
export type ChatMode = 'ask' | 'plan' | 'research';
export type AiMessage = { id: string; role: 'user' | 'assistant'; text: string; at: number; endedAt?: number; status?: 'running' | 'done' | 'failed' | 'stopped'; error?: string; mode?: ChatMode; context?: { id?: string; title: string; kind: 'open' | 'page' | 'selection' | 'file' | 'person' | 'date' }[]; steps?: AiStep[]; sources?: AiSource[]; charts?: AiChart[]; changes?: AiChange[]; undone?: boolean; rating?: 1 | -1 };
export type AiChat = { id: string; title: string; icon?: string; pinned?: boolean; unread?: boolean; allowAll?: boolean; createdAt: number; updatedAt: number; count: number; running: boolean };
export type AiChatRequest = { chatId?: string; text: string; skillId?: string; mode?: ChatMode; pageId?: string; pageIds?: string[]; people?: string[]; dates?: { from: string; to?: string; label?: string }[]; /** ids of connectors this question may use; every tool asks first */ connectors?: string[]; /** a separate browser; every site asks first */ browser?: boolean; selection?: string; files?: string[]; web?: boolean; write?: boolean; approval?: 'ask' | 'auto'; model?: string; effort?: string };

export type AgentTrigger = { type: 'manual' } | { type: 'schedule'; repeat: Repeat } | { type: 'page_added' | 'page_removed' | 'page_changed' | 'comment_added'; targetId: string } | { type: 'property_changed'; targetId: string; property: string; /** only when it becomes this value */ value?: string }
  /** a row whose property gets this value is a task; `working` and `done` are set at the start and the end */ | { type: 'task'; targetId: string; property: string; value: string; statusProperty?: string; working?: string; done?: string; failed?: string } | { type: 'meeting_finished' };
export type AgentInput = { id?: string; name: string; icon?: string; instructions: string; pages: 'all' | string[]; write: boolean; /** review: AI checks each change and asks about doubtful ones */ approval: 'ask' | 'auto' | 'review'; web: boolean; model?: string; effort?: string; trigger: AgentTrigger; paused?: boolean; /** answers in a comment when its name is mentioned with @ */ mention?: boolean; /** claude: runs as a background task of the Claude add-on */ engine?: 'claude'; worker?: BoardWorker; folder?: string; /** agents it may hand work to */ helpers?: string[]; connectors?: string[]; browser?: boolean; /** sites and connector tools that no longer ask */ allowed?: string[] };
export type Agent = AgentInput & { id: string; createdAt: number; nextAt?: number; lastRunAt?: number; error?: string; running: boolean; /** the computer it runs on, when that is not this one */ elsewhere?: string };
export type AgentRun = { id: string; agentId: string; reason: string; startedAt: number; endedAt?: number; status: 'running' | 'waiting' | 'done' | 'failed' | 'stopped'; text: string; /** the agent or chat that handed the work over */ from?: string; steps: AiStep[]; sources?: AiSource[]; charts?: AiChart[]; changes?: AiChange[]; undone?: boolean; error?: string; approvals: AiApproval[] };

export type BuiltDatabase = { title: string; description: string; properties: { name: string; type: string; options: string[]; formula: string | null; numberFormat: string | null }[]; views: { name: string; type: string; groupBy: string | null; dateProperty: string | null; sorts: { property: string; direction: 'asc' | 'desc' }[] }[]; rows: { title: string; values: { property: string; value: string }[] }[] };
export type BuiltFormula = { name: string; expression: string; explanation: string; check?: { error?: string; display?: string } };
export type BuiltForm = { title: string; description: string; submitLabel: string; doneTitle: string; doneText: string; questions: { property: string; title: string; description: string; required: boolean; long: boolean }[] };
export type AiBuild = { kind: 'database'; value: BuiltDatabase } | { kind: 'formula'; value: BuiltFormula } | { kind: 'form'; value: BuiltForm };

/** Events of window.localflow.onNotesAi. */
export type AiEvent = { type: 'run'; requestId: string; text: string } | { type: 'chat'; chat: AiChat } | { type: 'chat-removed'; chatId: string } | { type: 'reload'; chatId: string } | { type: 'message'; chatId: string; message: AiMessage } | { type: 'delta'; chatId: string; messageId: string; text: string } | { type: 'step'; chatId: string; messageId: string; step: AiStep }
  | { type: 'approval'; chatId: string; approval: AiApproval } | { type: 'approval-resolved'; chatId: string; id: string } | { type: 'agent'; agent: Agent } | { type: 'agent-removed'; id: string } | { type: 'agent-run'; run: AgentRun } | { type: 'agent-attention'; agentId: string; runId: string; name: string; title: string }
  | { type: 'settings'; settings: AiSettings } | { type: 'prompts' } | { type: 'autofill'; requestId: string; databaseId: string; property: string; done: number; failed: number; total: number } | { type: 'autofill-error'; databaseId?: string; property?: string; message: string };

export type Connection = { id: string; name: string; write: boolean; pages: 'all' | string[]; hint: string; createdAt: number; lastUsedAt?: number };
export type Webhook = { id: string; name: string; url: string; events: string[]; pages: 'all' | string[]; enabled: boolean; createdAt: number; lastAt?: number; lastError?: string };
export type ConnectionsState = { enabled: boolean; running: boolean; port: number; url: string; error: string; tokens: Connection[]; webhooks: Webhook[]; log: { at: number; token: string; action: string; write?: boolean; ok: boolean; error?: string }[] };

export interface AiFeatures {
  aiBoardWorkers(): { id: BoardWorker; label: string; error?: string }[];
  aiModelSpeeds(): ModelSpeed[];
  aiStatus(value?: { refresh?: boolean }): AiStatus;
  aiSettings(): AiSettings;
  aiSettingsSave(patch: Partial<AiSettings>): AiSettings;
  /** One writing request. Text arrives in parts as 'run' events with this requestId; with a schema the result is data and needs a cast. */
  aiRun(value: { task?: AiTask; text?: string; pageIds?: string[]; prompt?: string; schema?: object; skillId?: string; requestId?: string; model?: string; effort?: string; web?: boolean }): string;
  aiCancel(value: { requestId: string }): boolean;
  /** A proposal to show first; aiBuildApply makes it real. */
  aiBuild<K extends AiBuild['kind']>(value: { kind: K; prompt: string; databaseId?: string; current?: unknown; requestId?: string }): Extract<AiBuild, { kind: K }>['value'];
  aiBuildApply(value: AiBuild & { parentId?: string; databaseId?: string; propertyId?: string }): { id: string; undoId?: string };
  aiUndo(value: { id: string }): true;
  aiInsert(value: { pageId: string; markdown: string; position?: 'start' | 'end' }): { id: string; revision: string; undoId?: string };
  /** Fills a property with `autofill` for these rows. Progress comes as 'autofill' events. */
  autofillRun(value: { id: string; rowIds: string[]; property: string; requestId?: string }): { requestId: string; done: number; failed: { rowId: string; error: string }[]; revision: string; undoId?: string };
  aiPrompts(): AiPrompt[];
  aiPromptSave(value: { id?: string; name: string; prompt?: string; pageId?: string; icon?: string; favorite?: boolean }): AiPrompt;
  aiPromptRemove(value: { id: string }): true;
  aiPromptText(value: { id: string }): string;
  aiPickFiles(): string[];
  aiExport(value: { title: string; markdown: string; format: 'md' | 'docx' | 'xlsx' | 'csv' | 'pdf' | 'pptx' }): string | null;
  aiHandOver(value: { text: string; pageIds?: string[] }): import('./claude').ClaudeTask;
  aiChatList(value?: { search?: string }): AiChat[];
  aiChatRead(value: { id: string }): AiChat & { messages: AiMessage[]; approvals: AiApproval[] };
  aiChatSend(value: AiChatRequest): { chatId: string };
  aiChatRetry(value: { chatId: string; messageId: string; text?: string }): { chatId: string };
  aiChatStop(value: { chatId: string }): boolean;
  aiChatApprove(value: { chatId: string; id: string; allow: boolean | 'all' }): true;
  aiChatUndo(value: { chatId: string; messageId: string }): true;
  aiChatFeedback(value: { chatId: string; messageId: string; rating: 1 | -1 | 0 }): true;
  aiChatChange(value: { id: string; title?: string; pinned?: boolean; icon?: string; unread?: boolean; allowAll?: boolean }): AiChat;
  aiChatRemove(value: { id: string }): true;
  /** Saves the whole talk as a page. */
  aiChatPage(value: { id: string; parentId?: string }): { id: string; title: string; url: string };
  /** Keeps a chart of an answer as a view of its database. */
  aiChartSave(value: { chart: AiChart }): { databaseId: string; viewId: string };
  /** People named in person properties, comments and mentions; the first is the user. */
  peopleList(): { people: { id?: string; name: string; email?: string; color?: string }[] };
  agentList(): Agent[];
  agentSave(value: AgentInput): Agent;
  agentPause(value: { id: string; paused: boolean }): Agent;
  agentDuplicate(value: { id: string }): Agent;
  agentRemove(value: { id: string }): true;
  agentRun(value: { id: string; text?: string; pageIds?: string[] }): true;
  agentRuns(value: { id: string }): AgentRun[];
  agentStop(value: { id: string }): boolean;
  agentApprove(value: { runId: string; id: string; allow: boolean | 'all' }): true;
  agentUndo(value: { runId: string }): true;
  /** Shows the folder dialog of the system. */
  pickFolder(value: { title?: string }): string | null;
  connectionsState(): ConnectionsState;
  connectionsConfigure(value: { enabled?: boolean; port?: number }): ConnectionsState;
  connectionsTokenCreate(value: { name: string; write?: boolean; pages?: 'all' | string[] }): { token: string; state: ConnectionsState };
  connectionsTokenChange(value: { id: string; name?: string; write?: boolean; pages?: 'all' | string[] }): ConnectionsState;
  connectionsTokenRemove(value: { id: string }): ConnectionsState;
  webhookSave(value: { id?: string; name: string; url: string; events?: string[]; pages?: 'all' | string[]; enabled?: boolean }): ConnectionsState & { secret?: string };
  webhookRemove(value: { id: string }): ConnectionsState;
  webhookTest(value: { id: string }): ConnectionsState;
  connectionsStdio(): { command: string; args: string[]; cli?: string; platform?: string };
}
