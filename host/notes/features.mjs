// Every notes feature module, in load order. See the context in ../notes-store.mjs.
//   export const createExample = context => ({ methods: { exampleRead(value) {…}, exampleSave(value) {…} }, reads: ['exampleRead'] });
// The interface calls them with window.localflow.notesCall('exampleRead', value).
import { createDatabaseFeatures } from './database-features.mjs';
export const features = [
  createDatabaseFeatures,
];
