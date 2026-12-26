// The contract between the app's core (link, storage, sync, voice) and its screens.
// Screens import hooks and functions from `@/core`; nothing in the core imports a screen.

export type NodeKind = 'folder' | 'note' | 'database';
/** Mirrors PagePresentation in the desktop's src/lib/workspace.ts. */
export type Presentation = {
  font?: 'default' | 'serif' | 'mono'; small?: boolean; locked?: boolean; archived?: string; template?: string; wiki?: boolean; wide?: boolean;
  cover?: string; icon?: string; iconText?: string; coverPosition?: number;
};
export type NoteNode = {
  id: string; kind: NodeKind; label: string; updatedAt?: string; icon?: string; sourceUrl?: string;
  presentation?: Presentation; parentId?: string; children: NoteNode[];
};
export type EditorSchema = { nodes: Record<string, string[]>; marks: Record<string, string[]> };
export type Page = Omit<NoteNode, 'children'> & {
  content: string;            // Markdown
  document?: unknown;         // Tiptap JSON; absent for pages that only exist as Markdown
  html?: string;
  revision: string;           // '' until the computer has accepted the page
  unsent: boolean;            // edited here and not on the computer yet
  conflict?: { label: string; content: string; document?: unknown; html?: string; revision: string; updatedAt?: string };
};

export type LinkState = {
  phase: 'unpaired' | 'connecting' | 'online' | 'offline';
  computer?: string;          // its name
  via?: 'home' | 'away';      // home network or tunnel
  model?: string;             // speech model in use there
  ai?: boolean;               // Niwa's model connection is available there
  error?: string;             // a sentence the user can act on
};
export type SyncState = { phase: 'idle' | 'syncing' | 'waiting'; done: number; total: number; unsent: number; conflicts: number; lastSync?: number };

export type Cleanup = 'none' | 'light' | 'medium' | 'high';
export type Settings = {
  theme: 'system' | 'night' | 'day';
  backdrop: string;           // the picture behind the menus, a name from src/ui/backdrops.ts; '' for none
  language: string;           // '' uses the computer's setting; otherwise 'auto', 'sr-en' or a language code
  cleanup: Cleanup;
  haptics: boolean;
  favorites: string[];        // page ids
};

export type Phrase = { id: string; text?: string; state: 'sending' | 'done' | 'waiting' | 'failed' };
export type VoiceState = {
  phase: 'idle' | 'starting' | 'listening' | 'finishing';
  seconds: number;
  phrases: Phrase[];          // one per pause, in spoken order, filled in while you talk
  text: string;               // the finished phrases joined
  error?: string;
};
export type Meeting = {
  id: string; startedAt: number; seconds: number; title: string; pageId?: string; noteId?: string; error?: string;
  state: 'starting' | 'recording' | 'paused' | 'interrupted' | 'saving' | 'waiting' | 'sending' | 'transcribing' | 'ready' | 'failed';
};
export type Recording = {
  id: string; createdAt: number; seconds: number; text: string; title?: string;
  source: 'voice' | 'shared'; state: 'transcribing' | 'waiting' | 'done' | 'failed'; error?: string;
  audio?: string;             // file URI, kept until the text is safe, or longer when the user keeps it
};

/** Same shapes as src/lib/database.ts on the desktop. */
export type DatabaseProperty = { id: string; name: string; type: string; options?: { id?: string; name: string; color?: string }[]; [key: string]: unknown };
export type DatabaseView = { map?: { property?: string }; group?: { property: string }; dashboard?: { widgets: { viewId: string; title?: string }[] }; form?: { title?: string; description?: string; questions?: { title?: string; property: string; required?: boolean }[] }; defaultTemplate?: string; hidden?: boolean; id: string; name: string; type: string; [key: string]: unknown };
export type DatabaseRow = { children?: number; errors?: Record<string, string>; page?: { preview?: string }; id: string; pageId?: string; values: Record<string, unknown> };
export type DatabaseConflict = { rowId: string; label: string; mine: Record<string, unknown>; theirs: Record<string, unknown> };
export type DatabaseResult = {
  pending?: import('./layouts').Pending[];
  groups?: import('../../../src/lib/database').GroupSummary[];
  conflicts?: DatabaseConflict[]; dismissConflict?(entry: DatabaseConflict): void;
  dependencies?: string[];
  chart?: { total: number | null; points: { label: string; value: number | null; series?: { label: string; value: number }[] }[] };
  database: { id: string; revision: string; locked?: boolean; container?: { id: string; revision: string; locked?: boolean }; properties: DatabaseProperty[]; views: DatabaseView[]; templates?: { id: string; name: string }[]; defaultTemplate?: string; subitems?: { parent: string; children: string } };
  rows: DatabaseRow[]; total: number; viewId?: string; loading: boolean; error?: string; cachedAt?: number;
};

export type SearchHit = { id: string; kind: NodeKind; label: string; quote: string; path: string; updatedAt?: string };

export interface CoreHooks {
  useLink(): LinkState;
  useSync(): SyncState;
  useSettings(): Settings;
  /** The page tree. Works offline. */
  useTree(): { items: NoteNode[]; ready: boolean; byId: ReadonlyMap<string, NoteNode> };
  useNode(id: string): NoteNode | undefined;
  /** The page and its text. Loads from the computer when it is not on the phone yet. */
  usePage(id: string): { page?: Page; loading: boolean; error?: string };
  useRecent(limit?: number): NoteNode[];
  /** Instant and offline; asks the computer as well when it is reachable. */
  useSearch(query: string): { hits: SearchHit[]; searching: boolean };
  useVoice(): VoiceState;
  useMeetings(): Meeting[];
  useRecordings(): Recording[];
  useDatabase(id: string, options?: { viewId?: string; search?: string; month?: string; archived?: boolean; parentRow?: string; pageId?: string }): DatabaseResult & { more(): void; refresh(): void };
  useTrash(): { id: string; label: string; kind: NodeKind; deletedAt: string }[];
}

export interface CoreActions {
  activity: import('./activity').Activity;
  start(): Promise<void>;     // open storage, restore the pairing, connect; called once by the root layout
  pair(code: string): Promise<{ computer: string }>;   // the QR text
  unpair(): Promise<void>;    // keeps the pages on the phone
  reconnect(): void;
  setSettings(patch: Partial<Settings>): void;

  createPage(value: { label?: string; parentId?: string; content?: string; kind?: NodeKind }): Promise<string>;
  /** `revision` is the `page.revision` these words were written on; with it, a newer version from the computer is never overwritten. */
  savePage(value: { schema?: EditorSchema; id: string; label: string; content: string; document?: unknown; html?: string; presentation?: Presentation; revision?: string }): Promise<void>;
  appendToPage(id: string, markdown: string): Promise<void>;
  renameNode(id: string, label: string): Promise<void>;
  moveNode(id: string, parentId?: string, beforeId?: string): Promise<void>;
  removeNode(id: string): Promise<void>;
  restoreNode(id: string): Promise<void>;
  resolveConflict(id: string, keep: 'mine' | 'theirs' | 'both'): Promise<void>;
  /** A local file URI for an image or attachment in a page; downloads it once. */
  assetFile(noteId: string, url: string): Promise<string>;
  uploadAsset(file: { defer?: boolean; uri: string; name: string; mime: string }): Promise<{ name: string; url: string; mime: string; size: number; discard?(): void }>;

  /** Resolves when the microphone is open. */
  startMeeting(pageId?: string): Promise<void>;
  pauseMeeting(): void;
  resumeMeeting(): void;
  stopMeeting(): Promise<void>;
  retryMeeting(id: string): void;
  startVoice(options?: { keepAudio?: boolean }): Promise<void>;
  /** Resolves with the finished recording. Offline it resolves at once with state 'waiting'. */
  stopVoice(): Promise<Recording>;
  cancelVoice(): Promise<void>;
  /** 0–1 loudness about 30 times a second while listening; for the sand and the meter. */
  onLevel(listener: (level: number) => void): () => void;
  importAudio(file: { uri: string; mime?: string; name?: string }): Promise<Recording>;
  retryRecording(id: string): Promise<void>;
  removeRecording(id: string): Promise<void>;

  editLayout(edit: import('./layouts').LayoutEdit): Promise<void>;
  resolveLayout(id: string, discard: boolean): void;
  convertProperty(value: import('./layouts').Conversion): Promise<{ lost: number }>;
  patchRow(databaseId: string, rowId: string, values: Record<string, unknown>, before?: Record<string, unknown>, field?: { propertyId: string; type: string }): Promise<void>;
  addRow(databaseId: string, label?: string, values?: Record<string, unknown>, templateId?: string): Promise<string>;

  /** docs/garden.md. Opening and editing work offline; Niwa's actions need the computer. */
  garden<T = unknown>(action: string, value?: unknown): Promise<T>;
  onGarden(listener: (change: { id: string; origin?: string; garden: unknown }) => void): () => void;
}
