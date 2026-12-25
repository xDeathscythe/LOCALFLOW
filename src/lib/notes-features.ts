// Types of the notes feature methods (host/notes/features.mjs and host/notes/host-features.cjs) behind notesCall.
// One interface per area, each in the file of that area, joined here.
import type { DatabaseFeatures } from './features-database';
import type { EditorFeatures } from './features-editor';
import type { SyncFeatures } from './features-sync';
import type { WorkspaceFeatures } from './features-workspace';
export interface NotesFeatures extends DatabaseFeatures, EditorFeatures, SyncFeatures, WorkspaceFeatures {
}
