import { useEffect, useSyncExternalStore } from 'react';
import type { CommentThread, PageComment } from '../../../lib/features-editor';
import { localUser } from './pages';

// Threads of the open pages, shared by the page header, the comments panel, the text marks and row pages.
type Entry = { threads: CommentThread[]; loaded: boolean; users: number };
const pages = new Map<string, Entry>(), listeners = new Set<() => void>(), none: CommentThread[] = [];
let stop: (() => void) | null = null;
const tell = () => { for (const listener of [...listeners]) listener(); };
export async function refreshComments(pageId: string) {
  const { threads } = await window.localflow.notesCall('commentsList', { pageId }), entry = pages.get(pageId);
  if (entry && (!entry.loaded || JSON.stringify(entry.threads) !== JSON.stringify(threads))) { pages.set(pageId, { ...entry, threads, loaded: true }); tell(); }
}
export function useComments(pageId?: string) {
  useEffect(() => {
    if (!pageId) return;
    const entry = pages.get(pageId); pages.set(pageId, { threads: entry?.threads || none, loaded: entry?.loaded || false, users: (entry?.users || 0) + 1 });
    stop ||= window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed') for (const id of pages.keys()) if (!event.ids?.length || event.ids.includes(id)) void refreshComments(id).catch(console.error); });
    void refreshComments(pageId).catch(console.error);
    return () => { const current = pages.get(pageId); if (current && current.users <= 1) pages.delete(pageId); else if (current) pages.set(pageId, { ...current, users: current.users - 1 }); if (!pages.size) { stop?.(); stop = null; } };
  }, [pageId]);
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => pageId ? pages.get(pageId)?.threads || none : none);
}
export const commentThreads = (pageId?: string) => pageId ? pages.get(pageId)?.threads || none : none;
export const newComment = (value: Pick<PageComment, 'text' | 'document' | 'files'>): PageComment => ({ id: crypto.randomUUID(), by: localUser().name, createdAt: new Date().toISOString(), ...value });
export async function saveThread(pageId: string, thread: Partial<CommentThread> & Pick<CommentThread, 'id' | 'kind' | 'comments'>) {
  const saved = await window.localflow.notesCall('commentsSave', { pageId, thread: { resolved: false, ...thread } });
  await refreshComments(pageId); return saved;
}
export async function removeComment(pageId: string, threadId: string, commentId?: string) { await window.localflow.notesCall('commentsRemove', { pageId, threadId, commentId }); await refreshComments(pageId); }
export const toggleReaction = (comment: PageComment, emoji: string): PageComment => {
  const me = localUser().name, people = comment.reactions?.[emoji] || [], next = people.includes(me) ? people.filter(name => name !== me) : [...people, me];
  const reactions = { ...comment.reactions, [emoji]: next }; if (!next.length) delete reactions[emoji]; return { ...comment, reactions };
};
/** A reaction to words of the page is a discussion that starts with the emoji. */
export const reactTo = (pageId: string, id: string, quote: string, emoji: string) => saveThread(pageId, { id, kind: 'text', quote, comments: [newComment({ text: emoji })] });
