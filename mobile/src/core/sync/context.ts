import type { Cell } from '../cell';
import type { Link } from '../link/client';
import type { Platform } from '../platform/types';
import type { Documents } from '../store/documents';
import type { Outbox } from '../store/outbox';
import type { Values } from '../store/schema';
import type { Database } from '../platform/types';
import type { Tree } from '../tree';
import type { Settings, SyncState } from '../types';
import type { ServerTree } from './server-tree';

/** The parts of the core that the sync modules share. */
export type Context = {
  platform: Platform; db: Database; values: Values; outbox: Outbox; documents: Documents; server: ServerTree; link: Link;
  tree: Cell<Tree>; sync: Cell<SyncState>; settings: Cell<Settings>;
  /** Ids that a page had before the computer gave it another one. */
  aliases: Map<string, string>;
  resolve(id: string): string;
  newId(kind: string): string;
};
