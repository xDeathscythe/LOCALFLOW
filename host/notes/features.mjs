// Every notes feature module, in load order. See the context in ../notes-store.mjs.
//   export const createExample = context => ({ methods: { exampleRead(value) {…}, exampleSave(value) {…} }, reads: ['exampleRead'] });
// The interface calls them with window.localflow.notesCall('exampleRead', value).
import { createExportStore } from './export/export-store.mjs';
import { createImports } from './import/import-store.mjs';
import { createContentIndex } from './workspace/content-index.mjs';
import { createReminders } from './workspace/reminders.mjs';
import { createWorkspace } from './workspace/workspace.mjs';
import { createComments } from './comments.mjs';
import { createPageVersions } from './page-versions.mjs';
import { createPageBlocks } from './page-blocks.mjs';
import { createDatabaseFeatures } from './database-features.mjs';
import { createDatabaseLook } from './database-look.mjs';
import { createDatabaseArchive } from './database-archive.mjs';
import { createDatabaseComments } from './database-comments.mjs';
import { createEmojiLibrary } from './emoji-library.mjs';
import { createPageAnalytics } from './page-analytics.mjs';
import { createSearchPeople } from './search-people.mjs';
import { createPeople } from './people.mjs';
import { createTransfer } from './workspace/transfer.mjs';
import { createActivity } from './workspace/activity.mjs';
import { createReplica } from '../sync/replica.mjs';
import { createConnectSync } from './connect/synced-store.mjs';
export const features = [
<<<<<<< HEAD
  createImports, createContentIndex, createReminders, createWorkspace, createExportStore, createDatabaseFeatures, createDatabaseLook, createDatabaseArchive, createEmojiLibrary, createPageAnalytics, createSearchPeople, createTransfer, createActivity,
=======
  createImports, createContentIndex, createReminders, createWorkspace, createExportStore, createDatabaseFeatures, createDatabaseLook, createDatabaseArchive, createEmojiLibrary, createPageAnalytics, createSearchPeople, createTransfer, createConnectSync,
>>>>>>> t3/own-key-connections
  // Last: page versions wrap the final save, and the sync watches the tables of all the others.
  createComments, createDatabaseComments, createPageVersions, createPageBlocks, createPeople, createReplica,
];
