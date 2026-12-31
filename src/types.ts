import type { NotesIndex, NoteNode, MarkdownNote, Projects, ProjectFolder } from './lib/workspace';
import type { NiwaSettings, NiwaSnapshot, NiwaEvent, NiwaMemory, NiwaModel } from './lib/niwa';
import type { ClaudeEntry, ClaudeStatus, ClaudeTask } from './lib/claude';
export type InputAccess = Partial<Record<'post' | 'listen' | 'mouse', 'ready' | 'refused' | 'blocked' | 'unknown' | 'offline'>>;
export type CleanupLevel = "none" | "light" | "medium" | "high";
export type TranscriptionLanguage = "sr" | "en" | "sr-en" | "auto";

export type PolishOptions = {
  cleanup: boolean;
  cleanupLevel: CleanupLevel;
  removeFillers: boolean;
  punctuation: boolean;
  logicalCorrection: boolean;
};

export type TranscriptResult = {
  rawText: string;
  polishedText: string;
  language?: string;
  duration?: number;
  segments?: Array<{
    start: number;
    end: number;
    text: string;
  }>;
};

export type WorkerProgress = {
  id?: string;
  action?: string;
  type: string;
  stage?: string;
  message?: string;
  speechRuntime?: { model: string; device: string; computeType: string };
  data?: Partial<TranscriptResult>;
  config?: {
    whisperModel: string;
    whisperDownloadRoot?: string;
    runtimeDataRoot?: string;
    language: TranscriptionLanguage;
    outputLanguage?: string;
    cleanupEngine: string;
    cleanupModel: string;
  };
};

export type RecordingOverlayState = {
  selected?: 'agent' | 'microphone' | 'transcribe';
  recordingTarget?: 'agent' | 'microphone';
  audioOnly?: boolean;
  agentListening?: boolean;
  recording: boolean;
  starting?: boolean;
  elapsedSeconds: number;
};

export type ShortcutAction = 'dictation' | 'voice-prompt' | 'paste-audio' | 'import-audio' | 'reset-session' | 'niwa-agent' | 'select-copy' | 'quick-note' | 'command-search' | 'join-call';

export type ShortcutBinding = {
  keys: number[];
  label: string;
};

export type ShortcutConfig = Partial<Record<ShortcutAction, ShortcutBinding | null>>;

export type AppearanceTheme = "dark" | "light" | "static-black" | "static-white";
/** A theme, or "system": the dark or light glass of the system's choice. */
export type AppearanceChoice = AppearanceTheme | "system";

export type VoiceOutputModel = "xtts" | "xvasynth" | "piper" | "omnivoice";

export type VoiceOutputConfig = {
  model: VoiceOutputModel;
  voiceRoot: string;
  options: Array<{
    id: VoiceOutputModel;
    label: string;
    description: string;
    available: boolean;
    detail: string;
  }>;
};

export type CleanupAuthStatus = {
  connected: boolean;
  mode: "codex" | "api-key" | null;
  busy: boolean;
  stage: "idle" | "device-code" | "api-key" | "connected" | "error";
  message: string;
  deviceCode: string | null;
  deviceUrl: string | null;
};

export type Spring = { response: number; damping: number };

declare global {
  interface Window {
    webkitAudioContext: typeof AudioContext;
  }

  interface Window {
    // public/spring.js
    LocalFlowSpring: {
      springs: Record<'grow' | 'shrink' | 'select' | 'reveal', Spring>;
      Motion: new <T extends string>(values: Record<T, number>, paint: (values: Record<T, number>) => void) => {
        to: (name: T, target: number, spring: Spring | null) => void;
        show: (name: T, visible: boolean) => void;
        reduced: () => boolean;
        values: () => Record<T, number>;
      };
    };
  }

  interface Window {
    localflow: {
      getTranscriptionConfig: () => Promise<NonNullable<WorkerProgress["config"]> | null>;
      getAppearance: () => Promise<AppearanceTheme>;
      setAppearance: (theme: AppearanceChoice) => Promise<AppearanceTheme>;
      selectAudioFile: () => Promise<string | null>;
      saveAudioBuffer: (payload: { buffer: ArrayBuffer; extension?: string; microphone?: boolean }) => Promise<string>;
      backgroundDictation?: (id?: number, discard?: boolean) => Promise<number | string | null>;
      transcribeFile: (payload: { path: string; options: PolishOptions; requestId?: string; name?: string; kind?: import('./lib/history').HistoryItem['kind']; /** Delete the temporary recording once it is written down. */ discard?: boolean }) => Promise<TranscriptResult & { path?: string; historyId?: string | null }>;
      historyCall: <K extends keyof import('./lib/history').HistoryCalls>(method: K, ...value: Parameters<import('./lib/history').HistoryCalls[K]>) => Promise<ReturnType<import('./lib/history').HistoryCalls[K]>>;
      onHistoryChanged: (callback: (value: { id?: string }) => void) => () => void;
      onNotesConnections: (callback: (state: import('./lib/features-ai').ConnectionsState) => void) => () => void;
      onNotesAi: (callback: (event: import('./lib/features-ai').AiEvent) => void) => () => void;
      cancelTranscription: (requestId?: string) => Promise<void>;
      meetingCall: <T = import('./lib/meetings').MeetingState>(method: string, value?: unknown) => Promise<T>;
      onMeetingEvent: (callback: (event: import('./lib/meetings').MeetingEvent) => void) => () => void;
      onMeetingLevel: (callback: (level: { microphone: number; remote: number }) => void) => () => void;
      accountCall: <T = unknown>(method: string, value?: unknown) => Promise<T>;
      onAccountState: <T = unknown>(callback: (value: T) => void) => () => void;
      linkCall: <T = import('./lib/phone').PhoneState>(action: import('./lib/phone').PhoneAction, value?: unknown) => Promise<T>;
      onLinkState: (callback: (state: import('./lib/phone').PhoneState) => void) => () => void;
      gardenCall: <T = unknown>(action: string, value?: unknown) => Promise<T>;
      onGardenState: (callback: (change: import('./garden/types').GardenChange) => void) => () => void;
      setWhisperModel: (model: "base" | "small" | "large-v3-turbo" | "large-v3" | "nemo-parakeet-tdt-0.6b-v3" | "nemo-canary-1b-v2") => Promise<{ whisperModel: string; whisperDownloadRoot?: string } | null>;
      setWhisperLanguage: (language: TranscriptionLanguage) => Promise<{ language: TranscriptionLanguage; outputLanguage: string }>;
      getCleanupAuthStatus: () => Promise<CleanupAuthStatus>;
      getCleanupModels: () => Promise<{ selected: string; models: { id: string; label: string }[]; error: string }>;
      setCleanupModel: (model: string) => Promise<string>;
      connectCleanupWithCodex: () => Promise<CleanupAuthStatus>;
      connectCleanupWithApiKey: (apiKey: string) => Promise<CleanupAuthStatus>;
      disconnectCleanup: () => Promise<CleanupAuthStatus>;
      cancelCleanupConnection: () => Promise<CleanupAuthStatus>;
      openCleanupAuthBrowser: () => Promise<CleanupAuthStatus>;
      getVoiceOutputConfig: () => Promise<VoiceOutputConfig>;
      setVoiceOutputModel: (model: VoiceOutputModel) => Promise<VoiceOutputConfig>;
      exportText: (payload: { text: string; defaultName?: string }) => Promise<string | null>;
      copyText: (text: string) => Promise<boolean>;
      /** The system's spell checker (src-tauri/src/spelling.rs); null in a browser without the shell. */
      spellCheck: (value: { word: string; language?: string }) => Promise<{ misspelled: boolean; suggestions: string[] } | null>;
      spellLearn: (value: { word: string; language?: string }) => Promise<null>;
      /** macOS: the position from CoreLocation (errors 'denied', 'off', 'timeout'); null where the web view's geolocation is used (Windows). */
      locationCurrent: () => Promise<{ lat: number; lon: number; accuracy?: number } | null>;
      getInputAccess: () => Promise<InputAccess>;
      onInputAccess: (callback: (access: InputAccess) => void) => () => void;
      openInputSettings: (name: 'listen' | 'post') => Promise<void>;
      getShortcuts: () => Promise<ShortcutConfig>;
      setShortcutCapture: (active: boolean) => Promise<void>;
      onShortcutCaptured: (callback: (binding: ShortcutBinding) => void) => () => void;
      setShortcut: (payload: { action: ShortcutAction; binding: ShortcutBinding | null }) => Promise<ShortcutConfig>;
      openPath: (filePath: string) => Promise<string>;
      openUrl: (url: string) => Promise<void>;
      appInfo: () => Promise<{ data: string; models: string; system: string }>;
      pasteText: (text: string) => Promise<boolean>;
      pasteAudio: (path: string) => Promise<boolean>;
      getEdgeSettings: () => Promise<{ enabled: boolean; autoHide: boolean }>;
      setEdgeSettings: (value: { enabled: boolean; autoHide: boolean }) => Promise<{ enabled: boolean; autoHide: boolean }>;
      onOpenNote: (callback: (id: string) => void) => () => void;
      onEdgeAction: (callback: (action: 'agent' | 'microphone' | 'transcribe') => void) => () => void;
      /** Feature methods; their types are in src/lib/notes-features.ts. */
      notesCall: <K extends keyof import('./lib/notes-features').NotesFeatures>(method: K, ...value: Parameters<import('./lib/notes-features').NotesFeatures[K]>) => Promise<Awaited<ReturnType<import('./lib/notes-features').NotesFeatures[K]>>>;
      notesList: () => Promise<NotesIndex>;
      notesTrash: () => Promise<{id:string;label:string;kind:string;deletedAt:string}[]>;
      notesRestore: (id:string) => Promise<NotesIndex>;
      notesHistory: (id:string) => Promise<{revision:string;label:string;updatedAt?:string;preview:string}[]>;
      notesRestoreVersion: (value:{id:string;revision:string}) => Promise<MarkdownNote>;
      notesSkill: (value: { skill: string; text: string; prompt?: string }) => Promise<string>;
      notesOpenAsset: (url: string) => Promise<void>;
      notesPickAssets: () => Promise<{name:string;url:string;mime:string;size:number}[]>;
      notesUploadAssets: (files:{name:string;data:Uint8Array}[]) => Promise<{name:string;url:string;mime:string;size:number}[]>;
      notesExportPdf: (value:{title:string;html:string;landscape?:boolean}) => Promise<string|null>;
      notesDuplicate: (value:{id:string;parentId?:string}) => Promise<NoteNode>;
      notesDatabaseMoveRow: (value:{id:string;rowId:string;targetId:string;revision:string}) => Promise<import('./lib/database').NotesDatabase>;
      notesRead: (id: string) => Promise<MarkdownNote>;
      notesImport: (items: unknown[]) => Promise<NotesIndex>;
      notesCreate: (value: { kind?: 'folder' | 'note' | 'database'; label: string; parentId?: string; content?: string; document?: import('@tiptap/core').JSONContent; html?: string }) => Promise<MarkdownNote | NoteNode>;
      notesSave: (value: Pick<MarkdownNote,'id'|'label'|'content'|'revision'|'document'|'html'|'presentation'>) => Promise<MarkdownNote>;
      notesRemove: (id: string) => Promise<NotesIndex>;
      notesRename: (value: { id: string; label: string }) => Promise<NotesIndex>;
      notesMove: (value: { id: string; parentId?: string; beforeId?:string }) => Promise<NotesIndex>;
      notesDatabaseRead: (id: string) => Promise<import('./lib/database').NotesDatabase>;
      notesDatabasePage: (value: import('./lib/database').DatabasePageRequest) => Promise<import('./lib/database').DatabasePageResult>;
      notesDatabaseRow: (value: {id:string;rowId?:string;pageId?:string}) => Promise<import('./lib/database').DatabasePageResult>;
      notesDatabasePatch: (value: import('./lib/database').DatabasePatch) => Promise<{revision:string;undo?:import('./lib/database').DatabaseChange}>;
      notesDatabasePageAction: (value: import('./lib/database').DatabasePageAction) => Promise<import('./lib/database').DatabasePageActionResult>;
      notesDatabaseOptions: (id: string) => Promise<{value:string;label:string}[]>;
      notesDatabaseExport: (value: import('./lib/database').DatabasePageRequest) => Promise<string>;
      notesDatabaseSave: (value: import('./lib/database').NotesDatabase) => Promise<import('./lib/database').NotesDatabase>;
      notesDatabaseRunButton: (value: {id:string;rowId:string;propertyId:string;revision:string}) => Promise<import('./lib/database').NotesDatabase>;
      notesDatabaseAddRow: (value: { id: string; label?: string; values?: Record<string, unknown>; templateId?:string }) => Promise<import('./lib/database').NotesDatabase>;
      niwaProjects: () => Promise<Projects>;
      niwaAddProject: () => Promise<ProjectFolder | null>;
      niwaManageProject: (value: { kind: 'project' | 'chat'; id: string; action: 'archive' | 'restore' | 'delete' }) => Promise<Projects>;
      niwaOpenFolder: (id: string) => Promise<Projects>;
      niwaNewChat: (folderId: string) => Promise<Projects>;
      niwaSelectChat: (id: string) => Promise<Projects>;
      niwaRenameChat: (value: { id: string; label: string }) => Promise<Projects>;
      niwaSelectFiles: () => Promise<string[]>;
      niwaUndoChanges: (diff: string) => Promise<void>;
      niwaSnapshot: (page?: { before?: number; limit?: number; conversationId?: string }) => Promise<NiwaSnapshot>;
      niwaModels: () => Promise<Pick<NiwaSnapshot, 'conversationId' | 'models' | 'settings'>>;
      niwaConnect: () => Promise<{ models: NiwaModel[]; settings: NiwaSettings }>;
      niwaConnectBrowser: () => Promise<{ mode: 'chrome' | 'bundled'; connected: boolean }>;
      niwaDisconnectBrowser: () => Promise<{ mode: 'chrome' | 'bundled'; connected: boolean }>;
      niwaSend: (text: string, notes?: { id: string; title: string }[]) => Promise<void>;
      niwaStartVoice: (sdp: string) => Promise<void>;
      niwaStopVoice: () => Promise<void>;
      niwaInterrupt: () => Promise<void>;
      niwaConfigure: (patch: Partial<NiwaSettings>) => Promise<NiwaSettings>;
      niwaSaveConnector: (config: unknown) => Promise<NiwaSnapshot['connectors']>;
      niwaToggleConnector: (id: string, enabled: boolean) => Promise<NiwaSnapshot['connectors']>;
      niwaRemoveConnector: (id: string) => Promise<NiwaSnapshot['connectors']>;
      niwaForget: (id: string) => Promise<NiwaMemory>;
      niwaRespond: (id: string, answer: unknown) => Promise<void>;
      claudeTasks: () => Promise<ClaudeTask[]>;
      claudeTask: (id: string) => Promise<ClaudeTask & { entries: ClaudeEntry[] }>;
      claudeStart: (text: string) => Promise<ClaudeTask>;
      claudeMessage: (id: string, text: string) => Promise<ClaudeTask>;
      claudeStop: (id: string) => Promise<ClaudeTask>;
      claudeRespond: (id: string, approvalId: string, answer: unknown) => Promise<void>;
      claudeRemove: (id: string) => Promise<void>;
      claudeRefresh: () => Promise<ClaudeStatus>;
      /** Size of everything in this window, 0.5 to 2. */
      setZoom: (factor: number) => Promise<void>;
      /** Markdown files opened with LocalFlow from the system, given out once. */
      openedFiles: () => Promise<{ name: string; path: string; text: string }[]>;
      /** Progress of imports, exports and backups, clipped pages, links opened from outside. */
      onNotesEvent: (callback: (event: import('./lib/features-workspace').NotesEvent) => void) => () => void;
      onNotesInbox: (callback: (event: import('./lib/features-workspace').InboxEvent) => void) => () => void;
      onNotesEffects: (callback: (value: import('./lib/database').NotesEffects) => void) => () => void;
      onNiwaEvent: (callback: (event: NiwaEvent) => void) => () => void;
      setRecordingOverlayState: (state: RecordingOverlayState) => void;
      onWindowVisibility: (callback: (visible: boolean) => void) => () => void;
      onRecordingOverlayStop: (callback: () => void) => () => void;
      onDictationHotkey: (callback: (payload: {
        type: "hotkey";
        event: "pressed" | "released";
        action?: ShortcutAction;
        hotkey?: string;
      }) => void) => () => void;
      onWorkerProgress: (callback: (payload: WorkerProgress) => void) => () => void;
      onCleanupAuthEvent: (callback: (status: CleanupAuthStatus) => void) => () => void;
    };
  }
}
