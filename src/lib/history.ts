import type { TranscriptResult } from '../types';

export type HistoryItem = { id: string; name: string; kind: 'recording' | 'dictation' | 'import' | 'notes' | 'niwa'; createdAt: number; duration: number; language?: string; model?: string; path: string; /** the audio was recorded by LocalFlow and is kept in its folder */ recording: boolean; available: boolean; size: number; text: string };
export type HistoryStorage = { folder: string; recordings: number; bytes: number; leftovers: number; leftoverBytes: number };
/** audioDays: 0 keeps no recording, -1 keeps all */
export type HistorySettings = { enabled: boolean; audioDays: 0 | 7 | 30 | 90 | -1 };
export interface HistoryCalls {
  settings: () => HistorySettings;
  configure: (patch: Partial<HistorySettings>) => HistorySettings;
  list: (value?: { search?: string; limit?: number; before?: number; audioOnly?: boolean }) => { items: HistoryItem[]; more: boolean; total: number };
  read: (value: { id: string }) => HistoryItem & { result: TranscriptResult };
  rename: (value: { id: string; name: string }) => HistoryItem;
  remove: (value: { id: string }) => true;
  removeAudio: (value: { id: string }) => HistoryItem;
  clear: () => true;
  audio: (value: { id: string }) => { mime: string; data: string };
  reveal: (value: { id: string }) => void;
  openFolder: () => void;
  storage: () => HistoryStorage;
  removeLeftovers: () => HistoryStorage;
}
export const formatSize = (bytes: number) => bytes < 1_000_000 ? `${Math.max(bytes ? 1 : 0, Math.round(bytes / 1000))} KB` : bytes < 1_000_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${(bytes / 1_000_000_000).toFixed(2)} GB`;
export const formatDuration = (seconds: number) => { const value = Math.max(0, Math.round(seconds)); return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`; };
export const fileManager = navigator.platform.startsWith('Mac') ? 'Finder' : 'File Explorer';
