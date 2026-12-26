import { noteSchema } from './note-schema';
import { DatabaseEmbed } from './DatabaseEmbed';
import { SyncedBlock } from './SyncedBlock';

export const noteExtensions = (openNote?: (id:string)=>void) => noteSchema([SyncedBlock.configure({openNote}), DatabaseEmbed.configure({openNote})]);
