import type { Cell, Readable } from './cell';
import type { DatabaseResult, LinkState, Meeting, NodeKind, Page, Recording, SearchHit, Settings, SyncState, VoiceState } from './types';
import type { Tree } from './tree';

export type PageState = { page?: Page; loading: boolean; error?: string };
export type TrashItem = { id: string; label: string; kind: NodeKind; deletedAt: string };
export type DatabaseOptions = { viewId?: string; search?: string; month?: string; archived?: boolean; parentRow?: string; pageId?: string };
export type DatabaseState = DatabaseResult & { more(): void; refresh(): void };

/** What the hooks read. The real core and the sample data both provide one. */
export type Store = {
  link: Cell<LinkState>; sync: Cell<SyncState>; settings: Cell<Settings>; tree: Cell<Tree>;
  voice: Cell<VoiceState>; meetings: Cell<Meeting[]>; recordings: Cell<Recording[]>; trash: Cell<TrashItem[]>;
  page(id: string): Readable<PageState>;
  search(query: string): Readable<{ hits: SearchHit[]; searching: boolean }>;
  database(id: string, options: DatabaseOptions): Readable<DatabaseState>;
  /** The id the computer gave to a page that was made offline. */
  resolve(id: string): string;
};

export const defaultSettings: Settings = { theme: 'night', backdrop: 'flower', language: '', cleanup: 'none', haptics: true, favorites: [] };
export const idleVoice: VoiceState = { phase: 'idle', seconds: 0, phrases: [], text: '' };
