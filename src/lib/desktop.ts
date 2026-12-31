import { invoke } from '@tauri-apps/api/core';
import { flushEdits } from './pending-edits';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { RecordingOverlayState } from '../types';
import { uploadAssets } from './asset-upload';

const native = (method: string, ...args: unknown[]) => invoke('native_call', { method, args });
// Every write, and every change the host reports, starts a new generation of the page tree (see notesList below).
let treeGeneration = 0;
const quiet = new Set(['notes-list', 'notes-read', 'meeting-call']), reading = /^(?:\w*(?:Read|List|State|Take|Stats|Log|Status)|search|backlinks)$/;
const host = (method: string, ...args: unknown[]) => { const call = invoke('host_call', { method, args }); return quiet.has(method) || method === 'notes-call' && reading.test(String(args[0])) ? call : call.finally(() => { treeGeneration++; }); };
void listen('niwa-event', () => { treeGeneration++; });
// With many pages the tree is large, and after a change several parts of Notes ask for it at the same moment: those that ask
// while a request of the same generation runs share its answer.
let sharedTree: { promise: Promise<unknown>; generation: number } | null = null;
const notesList = () => {
  if (sharedTree?.generation === treeGeneration) return sharedTree.promise;
  const promise = invoke('host_call', { method: 'notes-list', args: [] }).finally(() => { if (sharedTree?.promise === promise) sharedTree = null; });
  sharedTree = { promise, generation: treeGeneration }; return promise;
};
function subscribe<T>(event: string, callback: (value: T) => void) {
  let active = true;
  const listener = listen<T>(event, event => { if (active) callback(event.payload); });
  return () => { active = false; void listener.then(stop => stop()); };
}
const hostMethods = {
  meetingCall:'meeting-call', accountCall:'account-call', linkCall:'link-call', gardenCall:'garden-call',
  transcribeFile:'transcribe-file', cancelTranscription:'cancel-transcription', setWhisperModel:'set-whisper-model', setWhisperLanguage:'set-whisper-language',getTranscriptionConfig:'get-transcription-config',
  getCleanupAuthStatus:'cleanup-auth-status',getCleanupModels:'get-cleanup-models',setCleanupModel:'set-cleanup-model',connectCleanupWithCodex:'cleanup-auth-connect-codex',connectCleanupWithApiKey:'cleanup-auth-connect-api-key',disconnectCleanup:'cleanup-auth-disconnect',cancelCleanupConnection:'cleanup-auth-cancel',openCleanupAuthBrowser:'cleanup-auth-open-browser',
  getVoiceOutputConfig:'get-voice-output-config',setVoiceOutputModel:'set-voice-output-model',exportText:'export-text',getInputAccess:'input-access',getShortcuts:'get-shortcuts',setShortcutCapture:'set-shortcut-capture',setShortcut:'set-shortcut',pasteText:'paste-text',pasteAudio:'paste-audio',
  historyCall:'history-call',appInfo:'app-info',niwaToggleConnector:'niwa-toggle-connector',niwaRemoveConnector:'niwa-remove-connector',
  notesCall:'notes-call',notesList:'notes-list',notesRead:'notes-read',notesCreate:'notes-create',notesSave:'notes-save',notesRemove:'notes-remove',notesImport:'notes-importLegacy',notesRename:'notes-rename',notesMove:'notes-move',notesDatabaseRead:'notes-databaseRead',notesDatabasePage:'notes-databasePage',notesDatabaseRow:'notes-databaseRow',notesDatabasePatch:'notes-databasePatch',notesDatabasePageAction:'notes-databasePageAction',notesDatabaseOptions:'notes-databaseOptions',notesDatabaseExport:'notes-databaseExport',notesDatabaseSave:'notes-databaseSave',notesDatabaseRunButton:'notes-databaseRunButton',notesDatabaseAddRow:'notes-databaseAddRow',notesDatabaseMoveRow:'notes-databaseMoveRow',notesDuplicate:'notes-duplicate',notesTrash:'notes-trash',notesRestore:'notes-restore',notesHistory:'notes-history',notesRestoreVersion:'notes-restoreVersion',notesOpenAsset:'notes-open-asset',notesPickAssets:'notes-pick-assets',notesExportPdf:'notes-export-pdf',notesSkill:'notes-skill',
  niwaProjects:'niwa-projects',niwaAddProject:'niwa-add-project',niwaManageProject:'niwa-manage-project',niwaOpenFolder:'niwa-open-folder',niwaNewChat:'niwa-new-chat',niwaSelectChat:'niwa-select-chat',niwaRenameChat:'niwa-rename-chat',niwaSelectFiles:'niwa-select-files',niwaUndoChanges:'niwa-undo-changes',niwaSnapshot:'niwa-snapshot',niwaModels:'niwa-models',niwaConnect:'niwa-connect',niwaConnectBrowser:'niwa-connect-browser',niwaDisconnectBrowser:'niwa-disconnect-browser',niwaSend:'niwa-send',niwaStartVoice:'niwa-start-voice',niwaStopVoice:'niwa-stop-voice',niwaInterrupt:'niwa-interrupt',niwaConfigure:'niwa-configure',niwaSaveConnector:'niwa-save-connector',niwaForget:'niwa-forget',niwaRespond:'niwa-respond',claudeTasks:'niwa-claude-tasks',claudeTask:'niwa-claude-task',claudeStart:'niwa-claude-start',claudeMessage:'niwa-claude-message',claudeStop:'niwa-claude-stop',claudeRespond:'niwa-claude-respond',claudeRemove:'niwa-claude-remove',claudeRefresh:'niwa-claude-refresh',
};
const nativeMethods = { openInputSettings:'input-settings',spellCheck:'spell-check',spellLearn:'spell-learn',locationCurrent:'location-current',getAppearance:'get-appearance',setAppearance:'set-appearance',selectAudioFile:'select-audio-file',copyText:'copy-text',openPath:'open-path',getEdgeSettings:'get-edge-settings',setEdgeSettings:'set-edge-settings',openUrl:'open-url',setZoom:'window-zoom',openedFiles:'notes-files' };
window.localflow = {
  ...(navigator.platform.startsWith('Mac') ? { backgroundDictation: (...args: unknown[]) => native('background-dictation', ...args) } : {}),
  ...Object.fromEntries(Object.entries(hostMethods).map(([name, method]) => [name, (...args: unknown[]) => host(method, ...args)])),
  ...Object.fromEntries(Object.entries(nativeMethods).map(([name, method]) => [name, (...args: unknown[]) => native(method, ...args)])),
  saveAudioBuffer: ({ buffer, extension = '.webm', microphone }: Parameters<Window['localflow']['saveAudioBuffer']>[0]) =>
    invoke<string>('save_audio_buffer', buffer, { headers: { 'x-audio-extension': extension, 'x-audio-source': microphone ? 'microphone' : 'import' } }),
  notesUploadAssets: uploadAssets,
  notesList,
  setRecordingOverlayState: (value: RecordingOverlayState) => { void native('overlay-state', value).catch(console.error); if (value.starting) void host('recording-start', value.audioOnly).catch(console.error); },
  ...Object.fromEntries(Object.entries({ onHistoryChanged:'history-changed',onNotesAi:'notes-ai',onNotesConnections:'notes-connections' }).map(([name, event]) => [name, (callback: (value: unknown) => void) => subscribe(event, callback)])),
  ...Object.fromEntries(Object.entries({ onMeetingEvent:'meeting-event',onMeetingLevel:'meeting-level',onAccountState:'account-state',onLinkState:'link-state',onGardenState:'garden-state',onInputAccess:'input-access',onShortcutCaptured:'shortcut-captured',onEdgeAction:'edge-action',onOpenNote:'open-note',onNiwaEvent:'niwa-event',onNotesEffects:'notes-effects',onNotesEvent:'notes-event',onNotesInbox:'notes-inbox',onWindowVisibility:'window-visibility',onRecordingOverlayStop:'recording-overlay-stop',onDictationHotkey:'dictation-hotkey',onWorkerProgress:'worker-progress',onCleanupAuthEvent:'cleanup-auth-event' }).map(([name, event]) => [name, (callback: (value: unknown) => void) => subscribe(event, callback)])),
} as Window['localflow'];

const requests = listen<{ id: number; method: string; args: unknown }>('desktop-request', async ({ payload }) => {
  try {
    if (payload.method !== 'flush') throw new Error('Unknown desktop request.');
    await flushEdits();
    await new Promise<void>((resolve, reject) => {
      const event = new CustomEvent('localflow-save-before-quit', { cancelable: true, detail: { resolve, reject } });
      if (window.dispatchEvent(event)) resolve();
    });
    await invoke('frontend_reply', { id:payload.id, value:true, error:null });
  } catch (error) { await invoke('frontend_reply', { id:payload.id, value:null, error:String(error) }); }
});
void listen<string>('host-error', ({ payload }) => { console.error(payload); window.dispatchEvent(new CustomEvent('localflow-host-error', { detail:payload })); });
document.addEventListener('click', event => {
  const link = (event.target as HTMLElement).closest('a');
  if (link?.href && /^(https?:|mailto:)/.test(link.getAttribute('href') || '')) { event.preventDefault(); void native('open-url', link.href).catch(console.error); }
});
export async function desktopReady() { await requests; await invoke('desktop_ready'); }
export function windowControl(action: 'minimize' | 'maximize' | 'hide') { return native('window-'+action); }
export function startWindowDrag(event: React.PointerEvent) {
  if (event.button === 0 && !(event.target as HTMLElement).closest('button,input,a')) void getCurrentWindow().startDragging();
}
