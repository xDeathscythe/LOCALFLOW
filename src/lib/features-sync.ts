// The sync between the owner's computers. Its settings go through accountCall('syncSet' | 'syncNow' | 'syncBrowse' | 'syncOpen' | 'syncDatabase'),
// its state is AccountState.sync; the lists below are read from the notes store (host/sync/replica.mjs).
export type SyncDevice = { id: string; name: string; online: boolean; status: 'connecting' | 'syncing' | 'online' | 'offline' | 'other-off' | 'error' | 'off'; error: string; keepsNotes: boolean | null; lastSync: number | null; /** changes here that it does not have yet */ waiting: number | null; /** entries received so far in a long transfer */ progress: number; way: 'home' | 'tunnel' | null };
export type SyncState = { on: boolean; /** this computer stores the notes of the others */ here: boolean; paused: '' | 'user' | 'restored'; /** direct connections in the home network */ lan: boolean; devices: SyncDevice[]; conflicts: number; /** files that are still missing here */ files: number; error: string; connection: string; connectionError: string };
/** Two versions of the same thing. A copy is a page of its own; for a field `value` is the version that is not in use. */
export type SyncConflict = { id: string; kind: 'copy' | 'page' | 'row' | 'db' | 'comment'; pageId?: string; title: string; field: string; at: number; by: string; copyId?: string; value?: unknown; current?: unknown };
export interface SyncFeatures {
  syncConflicts(): SyncConflict[];
  /** 'other' puts the version that is not in use in place; 'keep' only takes the entries off the list. */
  syncConflictResolve(value: { id?: string; ids?: string[]; use?: 'keep' | 'other' }): SyncConflict[];
}
