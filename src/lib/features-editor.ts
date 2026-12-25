import type { JSONContent } from '@tiptap/core';

export type NoteAsset = { name: string; url: string; mime: string; size: number };
export type PageComment = { id: string; /** Markdown */ text: string; document?: JSONContent; by: string; createdAt: string; editedAt?: string; /** emoji -> names */ reactions?: Record<string, string[]>; files?: NoteAsset[] };
export type CommentThread = { id: string; pageId: string; kind: 'page' | 'block' | 'text' | 'property'; blockId?: string; property?: string; /** the commented text */ quote?: string; /** talk about a suggested edit */ suggestion?: string; resolved: boolean; createdAt: string; updatedAt: string; comments: PageComment[]; page?: string };
export type PageVersion = { revision: string; label: string; updatedAt?: string; name?: string; characters: number; preview: string };
export type LinkPreview = { url: string; title: string; description?: string; site?: string; image?: string; icon?: string };

export interface EditorFeatures {
  commentsList(value: { pageId: string }): { threads: CommentThread[] };
  commentsCount(value: { pageIds: string[] }): Record<string, number>;
  commentsAll(value: { resolved?: boolean; limit?: number }): { threads: CommentThread[] };
  commentsSave(value: { pageId: string; thread: Omit<CommentThread, 'updatedAt' | 'pageId' | 'createdAt'> & { createdAt?: string } }): CommentThread;
  commentsRemove(value: { pageId: string; threadId: string; commentId?: string }): { threads: CommentThread[] };
  versionList(value: { id: string }): PageVersion[];
  versionRead(value: { id: string; revision: string }): { revision: string; label: string; content: string; document?: JSONContent; html?: string; updatedAt?: string; name?: string };
  versionName(value: { id: string; revision: string; name: string }): PageVersion[];
  /** databases: also takes the inline databases back to that time */
  versionRestore(value: { id: string; revision: string; databases?: boolean }): import('./workspace').MarkdownNote;
  versionDatabases(value: { id: string; revision: string }): { id: string; label: string; changed: boolean; kept: boolean }[];
  tableToDatabase(value: { parentId?: string; label?: string; header?: boolean; rows: string[][] }): { id: string; label: string };
  syncedPlaces(value: { sourceId: string }): { id: string; label: string }[];
  linkPreview(value: { url: string }): LinkPreview;
  assetSaveAs(value: { url: string; name?: string }): string | null;
  assetInfo(value: { url: string }): { size: number };
}
