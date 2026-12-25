// Every notes feature module, in load order. See the context in ../notes-store.mjs.
//   export const createExample = context => ({ methods: { exampleRead(value) {…}, exampleSave(value) {…} }, reads: ['exampleRead'] });
// The interface calls them with window.localflow.notesCall('exampleRead', value).
import { createComments } from './comments.mjs';
import { createPageVersions } from './page-versions.mjs';
import { createPageBlocks } from './page-blocks.mjs';
import { createDatabaseFeatures } from './database-features.mjs';
import { createDatabaseLook } from './database-look.mjs';

export const features = [
  createComments, createPageVersions, createPageBlocks,
  createDatabaseFeatures, createDatabaseLook,
];
