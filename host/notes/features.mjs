// Every notes feature module, in load order. See the context in ../notes-store.mjs.
//   export const createExample = context => ({ methods: { exampleRead(value) {…}, exampleSave(value) {…} }, reads: ['exampleRead'] });
// The interface calls them with window.localflow.notesCall('exampleRead', value).
import { createDatabaseFeatures } from './database-features.mjs';
import { createImports } from './import/import-store.mjs';
import { createContentIndex } from './workspace/content-index.mjs';
import { createReminders } from './workspace/reminders.mjs';
import { createWorkspace } from './workspace/workspace.mjs';
import { createComments } from './comments.mjs';
import { createPageVersions } from './page-versions.mjs';
import { createPageBlocks } from './page-blocks.mjs';

export const features = [
  createImports, createContentIndex, createReminders, createWorkspace, createDatabaseFeatures,
  createComments, createPageVersions, createPageBlocks,
];
