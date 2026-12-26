import type { LinkState, SyncState } from '@/core';

const changes = (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} waiting`;
/** Where the computer is, in one line. */
export function linkWords(link: LinkState, sync: SyncState): string {
  const name = link.computer ?? 'your computer', waiting = sync.unsent ? `, ${changes(sync.unsent)}` : '';
  if (link.phase === 'unpaired') return 'No computer connected';
  if (link.phase === 'connecting') return `Looking for ${name}`;
  if (link.phase === 'offline') return `Offline${waiting}`;
  if (sync.phase === 'syncing' && sync.total > 0) return `Fetching pages, ${sync.done} of ${sync.total}`;
  return `${link.computer ?? 'Connected'}, ${link.via === 'away' ? 'away from home' : 'home network'}`;
}
