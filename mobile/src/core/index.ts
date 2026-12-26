import { createHooks } from './hooks';
import type { Store } from './state';
import type { CoreActions } from './types';

export type * from './types';

// Both values are replaced at build time, so a phone build contains no sample data.
const { store, actions }: { store: Store; actions: CoreActions } = process.env.EXPO_PUBLIC_FAKE === '1' || process.env.EXPO_OS === 'web'
  ? (require('./fake') as typeof import('./fake')).createFake()
  : (require('./real') as typeof import('./real')).createReal();

export const { useLink, useSync, useSettings, useTree, useNode, usePage, useRecent, useSearch, useVoice, useMeetings, useRecordings, useDatabase, useTrash } = createHooks(store);
export const {
  activity, start, pair, unpair, reconnect, setSettings,
  createPage, savePage, appendToPage, renameNode, moveNode, removeNode, restoreNode, resolveConflict, assetFile, uploadAsset,
  startMeeting, pauseMeeting, resumeMeeting, stopMeeting, retryMeeting,
  startVoice, stopVoice, cancelVoice, onLevel, importAudio, retryRecording, removeRecording,
  editLayout, resolveLayout, convertProperty, patchRow, addRow, garden, onGarden,
} = actions;
