// Types of the notes feature methods (host/notes/features.mjs and host/notes/host-features.cjs) behind notesCall.
// One interface per area, each in the file of that area, joined here.
import type { AiFeatures } from './features-ai';
import type { DatabaseFeatures } from './features-database';
import type { DraftFeatures } from './features-drafts';
import type { EditorFeatures } from './features-editor';
import type { SyncFeatures } from './features-sync';
import type { WorkspaceFeatures } from './features-workspace';
import type { TabsFeatures } from './features-tabs';
import type { ConnectFeatures } from './features-connect';
export interface NotesFeatures extends AiFeatures, DatabaseFeatures, DraftFeatures, EditorFeatures, SyncFeatures, WorkspaceFeatures, TabsFeatures, ConnectFeatures {
}
